const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {tmsOperationStage,tmsBookingSummary}=require('../public/js/modules/booking/operation-status');
const {activityPatch,saveDispatchActivity}=require('../lib/dispatch-activity');
const read=file=>fs.readFileSync(file,'utf8');
const order=extra=>({order_id:'ORD-A',mode:'EXPORT',leg1_plate:'A',leg2_plate:'B',leg3_plate:'Planned C',factory:'โรงงาน A',destination:'ท่า B',...extra});
const yard=extra=>({stop_id:'Y-1',segment:'after_pickup',position:0,location:'ลาน A',plate:'A',driver:'คนรับตู้',completed:true,released_at:null,...extra});

test('a known container number and a planned future crew never imply actual arrival',()=>{
    for(const mode of ['EXPORT','IMPORT']){
        assert.equal(tmsOperationStage(order({mode,container_1_no:'KNOWN'})).key,'pickup');
        const received=order({mode,leg1_completed:true});
        assert.equal(tmsOperationStage(received).key,'ready');
        assert.equal(tmsOperationStage({...received,container_1_no:'KNOWN'}).key,'ready');
        assert.match(tmsOperationStage(received).containerLabel,/ยังไม่ได้เบอร์/);
        assert.match(tmsOperationStage({...received,container_1_no:'KNOWN'}).containerLabel,/ได้เบอร์ตู้แล้ว/);
    }
});

test('EXPORT and IMPORT distinguish waiting, travel, parking, factory work and actual Return',()=>{
    for(const mode of ['EXPORT','IMPORT']){
        const r=order({mode,leg1_completed:true});
        assert.equal(tmsOperationStage({...r,leg2_activity:'travelling'}).key,'transit');
        assert.equal(tmsOperationStage({...r,leg2_activity:'parked'}).key,'parked');
        const working=tmsOperationStage({...r,leg2_activity:'working'});
        assert.equal(working.key,'delivery');assert.match(working.label,mode==='IMPORT'?/ลงสินค้า/:/บรรจุ/);
        const finished={...r,leg2_completed:true,leg2_activity:'working'};
        assert.equal(tmsOperationStage(finished).key,'return');
        assert.match(tmsOperationStage(finished).label,/รอ/);
        assert.equal(tmsOperationStage({...finished,leg3_activity:'travelling'}).key,'transit');
        assert.equal(tmsOperationStage({...finished,leg3_completed:true}).key,'completed');
        assert.equal(tmsOperationStage({...r,is_drop_only:true}).key,'ready');
    }
});

test('deposit is independent from parking, ignores future stops, and shows loaded/empty correctly by mode',()=>{
    for(const mode of ['EXPORT','IMPORT']){
        const r=order({mode,leg1_completed:true,confirmed_stops:[yard(),yard({stop_id:'FUTURE',position:9,completed:false})]});
        const stage=tmsOperationStage(r);assert.equal(stage.key,'yard');assert.match(stage.label,/ลาน A/);
        assert.match(stage.label,mode==='IMPORT'?/ตู้หนัก/:/ตู้เปล่า/);
        const afterFactory={...r,leg2_completed:true,confirmed_stops:[yard({segment:'after_delivery'})]};
        assert.match(tmsOperationStage(afterFactory).label,mode==='IMPORT'?/ตู้เปล่า/:/ตู้หนัก/);
        const departed={...r,confirmed_stops:[yard({released_at:'2026-12-08T12:00:00'})],leg2_activity:'travelling'};
        assert.equal(tmsOperationStage(departed).key,'transit');
        assert.equal(tmsOperationStage({...afterFactory,leg3_completed:true}).key,'completed');
    }
});

test('Monitor counts each trip once while container count and missing numbers stay separate',()=>{
    const rows=[order({order_id:'P'}),order({order_id:'R',leg1_completed:true}),order({order_id:'T',leg1_completed:true,leg2_activity:'travelling'}),
        order({order_id:'S',leg1_completed:true,leg2_activity:'parked'}),order({order_id:'Y',leg1_completed:true,confirmed_stops:[yard()]}),
        order({order_id:'D',leg1_completed:true,leg2_activity:'working'}),order({order_id:'F',leg2_completed:true}),
        order({order_id:'C',leg3_completed:true,container_1_no:'ONE',container_2_no:'TWO'})];
    const result=tmsBookingSummary([...rows,rows[7]]);
    const buckets=['pickup','ready','transit','parked','yard','delivery','return','completed'];
    assert.equal(result.total,8);assert.equal(result.containers,9);
    assert.equal(buckets.reduce((sum,key)=>sum+result.counts[key],0),8);
    for(const key of buckets)assert.equal(result.counts[key],1,key);
});

test('activity omission, clearing and invalid values have separate meanings',async()=>{
    assert.deepEqual(activityPatch({leg2_driver:'B'}),{});
    assert.deepEqual(activityPatch({leg2_activity:null}),{leg2_activity:null});
    assert.throws(()=>activityPatch({leg2_activity:'ปิดงาน'}),/ไม่ถูกต้อง/);
    const calls=[];const client={query:async(sql,args)=>{calls.push([sql,args]);return {rows:[]};}};
    await saveDispatchActivity(client,'ORD',{});assert.equal(calls.length,0);
    await saveDispatchActivity(client,'ORD',{leg2_activity:'parked'},{leg2_plate:'SAVED',leg2_driver:'SAVED DRIVER',leg2_appointment:'2026-12-08T10:00',leg2_completed:false});
    assert.deepEqual(calls[0][1],['ORD',3,'parked','SAVED','SAVED DRIVER','2026-12-08T10:00',false]);
    assert.match(calls[1][0],/released_at/);assert.deepEqual(calls[1][1],['ORD',['after_pickup']]);
});

function dispatchApi(failure){
    let state={order:order({leg1_completed:true,leg2_driver:'B DRIVER'}),legs:{},stops:[yard()],finance:{trip_fee:123,trans_fee:456}};
    let snapshot,released=false;const calls=[],routes={},router={};
    for(const method of ['get','post','put','delete'])router[method]=(path,handler)=>routes[method+' '+path]=handler;
    const query=async(sql,args=[])=>{
        calls.push([sql,args]);
        if(sql==='BEGIN')snapshot=structuredClone(state);
        if(sql==='ROLLBACK')state=snapshot;
        if(sql.includes('FOR UPDATE OF s'))return {rows:[{...state.order}]};
        if(sql.startsWith('UPDATE shipment_operations'))for(const match of sql.matchAll(/\b(\w+) = \$(\d+)/g)){
            if(match[1]!=='order_id')state.order[match[1]]=args[Number(match[2])-1];
        }
        if(sql.startsWith('INSERT INTO shipment_legs')&&sql.includes('activity_status')){
            if(failure==='migration')throw Object.assign(Error('missing activity'),{code:'42703'});
            state.legs[args[1]]={activity_status:args[2]};
        }
        if(sql.startsWith('UPDATE shipment_stops'))for(const stop of state.stops)stop.released_at='2026-12-08T12:00:00';
        if(sql.startsWith('INSERT INTO shipment_handoffs')&&failure==='handoff')throw Error('history failure');
        return {rows:[]};
    };
    const pool={connect:async()=>{if(failure==='connect')throw Error('connection failed');return {query,release(){released=true;}};},query};
    vm.runInNewContext(read('routes/bookings.js'),{console:{error(){}},module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?pool:name==='../lib/session'?{readSession:()=>null}:require('../'+name.slice(3))});
    return {routes,calls,state:()=>state,released:()=>released};
}
const response=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}});

test('saving actual movement releases the yard and preserves omitted crew and financial amounts',async()=>{
    const api=dispatchApi(),res=response();
    await api.routes['post /shipments']({body:{dispatch_patch:true,data:[{order_id:'ORD-A',leg2_activity:'travelling'}]},headers:{}},res);
    assert.equal(res.code,200);assert.equal(res.body.success,true);
    assert.equal(api.state().order.leg2_driver,'B DRIVER');assert.deepEqual(api.state().finance,{trip_fee:123,trans_fee:456});
    assert.equal(api.state().legs[3].activity_status,'travelling');assert.ok(api.state().stops[0].released_at);
    const parent=api.calls.find(([sql])=>sql.startsWith('UPDATE shipment_operations'))[0];assert.doesNotMatch(parent,/leg2_activity/);
    assert.equal(api.calls.at(-1)[0],'COMMIT');assert.equal(api.released(),true);
});

test('new check-in, yard travel and port waiting states persist with their crew in one transaction',async()=>{
    for(const [leg,value] of [[2,'arrived'],[2,'to_yard'],[3,'waiting_unload']]){
        const api=dispatchApi(),res=response();
        await api.routes['post /shipments']({body:{dispatch_patch:true,data:[{order_id:'ORD-A',[`leg${leg}_activity`]:value}]},headers:{}},res);
        assert.equal(res.code,200);assert.equal(res.body.success,true);
        assert.equal(api.state().legs[leg*2-1].activity_status,value);
        assert.ok(api.calls.some(([sql,args])=>sql.startsWith('INSERT INTO shipment_handoffs')&&args[1]===leg));
        assert.notEqual(api.state().order.overall_status,'รอวางบิล');
        assert.equal(api.calls.at(-1)[0],'COMMIT');assert.equal(api.released(),true);
    }
});

test('modal completion timestamps and reopening update the matching completion flag in the same transaction',async()=>{
    for(const [leg,field]of [[1,'actual_drop_date'],[2,'actual_load_date'],[3,'actual_return_date']]){
        const api=dispatchApi(),saved=response(),time='2026-12-11T12:30:00';
        await api.routes['post /shipments']({body:{dispatch_patch:true,data:[{order_id:'ORD-A',[field]:time}]},headers:{}},saved);
        assert.equal(saved.body.success,true);assert.equal(api.state().order[`leg${leg}_completed`],true);assert.equal(api.state().order[field],time);
        const reopened=response();await api.routes['post /shipments']({body:{dispatch_patch:true,data:[{order_id:'ORD-A',[field]:null}]},headers:{}},reopened);
        assert.equal(reopened.body.success,true);assert.equal(api.state().order[`leg${leg}_completed`],false);assert.equal(api.state().order[field],null);
        assert.equal(api.calls.at(-1)[0],'COMMIT');assert.equal(api.released(),true);
    }
});

test('a missing migration or late history failure rolls back activity, yard release and parent fields',async()=>{
    for(const failure of ['migration','handoff']){
        const api=dispatchApi(failure),before=structuredClone(api.state()),res=response();
        await api.routes['post /shipments']({body:{dispatch_patch:true,data:[{order_id:'ORD-A',leg2_activity:'travelling',leg2_driver:'CHANGED'}]},headers:{}},res);
        assert.equal(res.body.success,false);assert.deepEqual(api.state(),before);assert.equal(api.released(),true);
        assert.equal(api.calls.at(-1)[0],'ROLLBACK');assert.ok(!api.calls.some(([sql])=>sql==='COMMIT'));
        if(failure==='migration'){assert.equal(res.code,503);assert.match(res.body.message,/012-dispatch-activity/);}
    }
});

test('connection and invalid activity failures return failure without a success message',async()=>{
    for(const failure of ['connect','invalid']){
        const api=dispatchApi(failure),res=response();
        await api.routes['post /shipments']({body:{dispatch_patch:true,data:[{order_id:'ORD-A',leg2_activity:failure==='invalid'?'WRONG':'parked'}]},headers:{}},res);
        assert.equal(res.body.success,false);assert.ok(!api.calls.some(([sql])=>sql.startsWith('UPDATE')));
    }
});

test('driver changes keep an existing plate; selecting a driver on an empty row may suggest its plate',()=>{
    const ctx=vm.createContext({window:{},fleetAssignments:{A:'DRIVER A'},driverAssignments:{'DRIVER B':'B'}});
    vm.runInContext(read('public/js/modules/booking/fleet-options.js'),ctx);
    assert.equal(ctx.workspaceFleetSuggestions([[0,'leg2_driver','DRIVER A','DRIVER B']],{getDataAtRowProp:()=> 'A'},'edit').length,0);
    assert.deepEqual(Array.from(ctx.workspaceFleetSuggestions([[0,'leg2_driver',null,'DRIVER B']],{getDataAtRowProp:()=>null},'edit')[0]),[0,'leg2_plate','B']);
});

test('arrow/Tab commit a container cell and continue to the next container field after sorting',()=>{
    let focused,committed=false,stopped=false;
    const grid={getSelectedLast:()=>[2,3],colToProp:()=> 'seal_1_no',getActiveEditor:()=>({isOpened:()=>true,finishEditing:(a,b,callback)=>{committed=true;callback(true);}}),
        countRows:()=>5,propToCol:field=>({tare_1:4,max_gross_1:5})[field],selectCell:(row,col)=>focused=[row,col]};
    const ctx=vm.createContext({hotGridInstance:grid});vm.runInContext(read('public/js/modules/booking/workspace-activity.js'),ctx);
    ctx.workspaceGridKeyDown({key:'Tab',target:{},preventDefault(){stopped=true;},stopImmediatePropagation(){}});
    assert.equal(committed,true);assert.equal(stopped,true);assert.deepEqual(focused,[2,4]);
    committed=false;ctx.workspaceGridKeyDown({key:'ArrowRight',target:{selectionEnd:1,value:'SEAL'},preventDefault(){},stopImmediatePropagation(){}});assert.equal(committed,false);
});

test('saving stops immediately updates all copies of the filtered/sorted Order without touching another Order',()=>{
    const raw=[order(),order({order_id:'OTHER'})],visible=[{...raw[0]}],source=[{...raw[1]},{...raw[0],leg2_plate:'UNSAVED'}];
    let rendered=0;const origins=[];
    const ctx=vm.createContext({window:{addEventListener(){}},rawShipmentList:raw,filteredList:visible,hotGridInstance:{
        getSourceData:()=>structuredClone(source),toPhysicalRow:()=>0,
        setSourceDataAtCell(writes,origin){origins.push(origin);for(const [physical,key,value]of writes)source[physical][key]=value;},
        render(){rendered++;}},structuredClone,
        workspaceRefreshRowStatus:row=>{row._stage='updated';row._summary_delivery='ลาน A';}});
    vm.runInContext(read('public/js/modules/booking/workspace-stops.js'),ctx);
    ctx.workspaceApplySavedStops(raw[0],{data:[yard()],activities:{leg2_activity:null}});
    for(const row of [raw[0],visible[0],source[1]]){assert.equal(row.confirmed_stops[0].location,'ลาน A');assert.equal(row.leg2_activity,null);assert.equal(row._stage,'updated');assert.equal(row.stop_count,1);}
    assert.equal(source[1]._summary_delivery,'ลาน A');assert.equal(source[1].leg2_plate,'UNSAVED');
    assert.equal(source[0].confirmed_stops,undefined);assert.equal(raw[1].confirmed_stops,undefined);
    assert.deepEqual(origins,['loadData']);assert.equal(rendered,1);
    ctx.workspaceApplySavedStops(raw[0],{data:[],activities:{}});
    assert.equal(source[1].stop_count,0);assert.deepEqual(source[1].confirmed_stops,[]);
});
