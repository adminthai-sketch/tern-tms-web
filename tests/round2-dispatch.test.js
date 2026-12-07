const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
test('initial child row inherits untouched plan time while explicit clearing stays explicit',async()=>{
    const {saveShipmentLegPatch}=require('../lib/shipment-leg-writes');let args;
    const client={query:async(sql,values)=>{args=values;return {rows:[]};}};
    await saveShipmentLegPatch(client,'ORD',{leg2_driver:'New driver'},{leg2_plate:'SAVED',leg2_appointment:'2026-11-30 10:00',leg2_completed:false});
    assert.deepEqual(args.slice(0,6),['ORD',3,'SAVED','New driver',false,'2026-11-30 10:00']);
    await saveShipmentLegPatch(client,'ORD',{leg2_driver:null},{leg2_driver:'Old driver'});
    assert.equal(args[3],null);assert.equal(args[7],true);
});
test('home menu follows the requested workflow without changing links',()=>{
    const html=read('public/index.html');
    const paths=['dashboard','booking','booking-manage','booking-monitor','billing'];
    const positions=paths.map(path=>html.indexOf('href="/'+path+'.html"'));
    assert.ok(positions.every(index=>index>=0));assert.deepEqual([...positions].sort((a,b)=>a-b),positions);
});
function bookingApi(trigger,failChild=false){
    let parent={order_id:'ORD',mode:'EXPORT',leg1_plate:'STALE',leg1_driver:'Old parent',leg2_plate:'B',leg2_driver:'B driver'};
    let legs={1:{plate:'PICKUP',driver:'Pickup driver',completed:false},3:{plate:'B',driver:'B driver',completed:false}};
    const routes={};let snapshot,released=false;
    const query=async(sql,args=[])=>{
        if(sql==='BEGIN'){snapshot=structuredClone({parent,legs});return {rows:[]};}
        if(sql==='ROLLBACK'){({parent,legs}=snapshot);return {rows:[]};}
        if(sql==='COMMIT')return {rows:[]};
        if(sql.includes('FOR UPDATE OF s')){
            const before={...parent,_legacy_values:structuredClone(parent)};
            for(const [prefix,step]of [['leg1',1],['leg2',3]])for(const key of ['plate','driver','completed'])before[prefix+'_'+key]=legs[step][key];
            return {rows:[before]};
        }
        if(sql.startsWith('UPDATE shipment_operations')){
            const names=sql.slice(sql.indexOf(' SET ')+5,sql.indexOf(', updated_at')).split(', ').map(part=>part.split(' = ')[0]);
            names.forEach((key,i)=>parent[key]=args[i]);
            if(trigger)for(const [prefix,step]of [['leg1',1],['leg2',3]])for(const key of ['plate','driver','completed'])legs[step][key]=parent[prefix+'_'+key]??null;
            return {rows:[]};
        }
        if(sql.startsWith('INSERT INTO shipment_legs')){
            if(failChild)throw Error('child write failure');
            const [,step,...values]=args;legs[step]??={};
            const extra=step===2||step===4?'location':'appointment';
            ['plate','driver','completed',extra].forEach((key,i)=>{if(values[i+4])legs[step][key]=values[i];});return {rows:[]};
        }
        return {rows:[]};
    };
    const router=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,handler)=>routes[method+' '+path]=handler]));
    vm.runInNewContext(read('routes/bookings.js'),{module:{exports:{}},console:{error(){}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?{connect:async()=>({query,release(){released=true;}})}:
        name==='../lib/session'?{readSession:()=>null}:require('../'+name.replace('../',''))});
    return {handler:routes['post /shipments'],state:()=>({parent,legs}),released:()=>released};
}
test('planning persists in the child read model with or without the legacy trigger; untouched crew survives',async()=>{
    for(const trigger of [false,true]){
        const api=bookingApi(trigger),response={status(code){this.code=code;return this;},json(body){this.body=body;}};
        await api.handler({headers:{},body:{dispatch_patch:true,data:[{order_id:'ORD',leg2_plate:'PLANNED',leg2_driver:'Planned driver'}]}},response);
        assert.equal(response.body.success,true);assert.equal(api.state().legs[3].plate,'PLANNED');
        assert.equal(api.state().legs[3].driver,'Planned driver');assert.equal(api.state().legs[1].plate,'PICKUP');
        assert.equal(api.state().legs[1].driver,'Pickup driver');assert.equal(api.released(),true);
    }
});
test('failed child save rolls back both parent and planned crew',async()=>{
    const api=bookingApi(true,true),before=structuredClone(api.state());
    const response={status(code){this.code=code;return this;},json(body){this.body=body;}};
    await api.handler({headers:{},body:{dispatch_patch:true,data:[{order_id:'ORD',leg2_plate:'NEW'}]}},response);
    assert.equal(response.body.success,false);assert.deepEqual(api.state(),before);assert.equal(api.released(),true);
});
test('copy skips empty future stops, keeps a real crew pair together and falls back across earlier legs',()=>{
    const ctx=vm.createContext({});vm.runInContext(read('public/js/modules/booking/workspace-stations.js'),ctx);
    const row={leg1_plate:'PICKUP',leg1_driver:'Pickup driver'};
    let crew=ctx.workspaceResolvePreviousCrew(row,2,[{segment:'after_pickup',position:0,plate:'YARD',driver:'Yard driver'},{segment:'after_pickup',position:1}]);
    assert.equal(crew.plate,'YARD');assert.equal(crew.driver,'Yard driver');
    crew=ctx.workspaceResolvePreviousCrew(row,2,[{segment:'after_pickup',position:0}]);assert.equal(crew.plate,'PICKUP');
    crew=ctx.workspaceResolvePreviousCrew(row,3,[]);assert.equal(crew.plate,'PICKUP');
    crew=ctx.workspaceResolvePreviousCrew(row,2,[{segment:'after_pickup',position:0,plate:'OTHER',driver:null}]);
    assert.equal(crew.plate,'OTHER');assert.equal(crew.driver,null);
});
test('Popup copy adds a saved crew missing from active dropdown options before selecting it',async()=>{
    function select(){return {options:[],_value:'',replaceChildren(...options){this.options=options;},add(option){this.options.push(option);},get value(){return this._value;},set value(value){this._value=this.options.some(option=>option.value===value)?value:'';}};}
    const fields={'dispatch-copy-source':{}};
    for(const leg of [1,2,3])for(const field of ['plate','driver'])fields[`modal-leg${leg}-${field}`]=select();
    const ctx=vm.createContext({window:{},document:{getElementById:id=>fields[id]},Option:function(text,value){this.text=text;this.value=value;},globalTruckList:['ACTIVE'],globalDriverList:['Active driver'],
        workspacePreviousCrew:async()=>({plate:'SAVED',driver:'Saved inactive driver',label:'PICK UP'}),alert:message=>{throw Error(message);}});
    vm.runInContext(read('public/js/modules/booking/fleet-options.js'),ctx);
    vm.runInContext(read('public/js/modules/booking/manage-modal.js'),ctx);vm.runInContext("currentDispatchOrder={order_id:'ORD'}",ctx);
    await ctx.window.copyTruck('leg1',2);
    assert.equal(fields['modal-leg2-plate'].value,'SAVED');assert.equal(fields['modal-leg2-driver'].value,'Saved inactive driver');
});
test('save waits for the open autocomplete editor to commit and reports validation failure',async()=>{
    let finish;
    const ctx=vm.createContext({hotGridInstance:{getActiveEditor:()=>({isOpened:()=>true,finishEditing:(restore,ctrl,done)=>finish=done})}});
    vm.runInContext(read('public/js/modules/booking/workspace-persistence.js'),ctx);
    const result=ctx.workspaceFinishEditing();finish(false);assert.equal(await result,false);
    const success=ctx.workspaceFinishEditing();finish(true);assert.equal(await success,true);
});
