const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {normalizeStops,stopSignature}=require('../lib/stop-data');
const read=file=>fs.readFileSync(file,'utf8');
const stop=(extra={})=>({stop_id:'yard-1',segment:'after_pickup',position:1,location:'ลาน A',completed:false,...extra});
const response=()=>({status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
function stopRoutes(query){
    const routes={},calls=[],router={get:(path,fn)=>routes['GET '+path]=fn,put:(path,fn)=>routes['PUT '+path]=fn};
    let released=false;
    const client={query:async(sql,args)=>{calls.push([sql,args]);return query(sql,args);},release(){released=true;}};
    const pool={connect:async()=>client,query:client.query};
    vm.runInNewContext(read('routes/dispatch-stops.js'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name.includes('stop-data')?require('../lib/stop-data'):name.includes('handoffs')?{acceptCompletedStops:async()=>{}}:name.includes('session')?{readSession:()=>null}:pool});
    return {routes,calls,released:()=>released};
}
test('yard round trip retains both crews, time values and legacy appointment',async()=>{
    const original=stop({plate:'OLD',driver:'เดิม',appointment:'2026-12-02T09:00:00'});
    let stored=[original];
    const setup=stopRoutes(async(sql,args)=>{
        if(sql.startsWith('SELECT order_id'))return {rows:[{order_id:'ORD-X'}]};
        if(sql.startsWith('SELECT *'))return {rows:stored};
        if(sql.startsWith('INSERT INTO'))stored=[{...normalizeStops([stop({drop_plate:args[10],drop_driver:args[11],drop_time:args[12],pickup_plate:args[13],pickup_driver:args[14],pickup_time:args[15],appointment:args[7]})])[0],order_id:args[0]}];
        return {rows:[]};
    });
    const res=response();
    await setup.routes['PUT /dispatch/stops/:orderId']({params:{orderId:'ORD-X'},headers:{},body:{base:[original],stops:[stop({drop_plate:'A',drop_driver:'คนฝาก',drop_time:'2026-12-02T10:30',pickup_plate:'B',pickup_driver:'คนรับ',pickup_time:'2026-12-02T13:45',appointment:original.appointment})]}},res);
    assert.equal(res.body.success,true);assert.equal(setup.calls.at(-1)[0],'COMMIT');assert.ok(setup.released());
    const loaded=response();await setup.routes['GET /dispatch/stops/:orderId']({params:{orderId:'ORD-X'}},loaded);
    const row=loaded.body.data[0];assert.equal(row.drop_plate,'A');assert.equal(row.pickup_plate,'B');
    assert.equal(row.drop_time,'2026-12-02T10:30:00');assert.equal(row.pickup_time,'2026-12-02T13:45:00');assert.equal(row.appointment,original.appointment);
});
test('concurrent yard edit rejects before any insert or deletion',async()=>{
    const setup=stopRoutes(async sql=>({rows:sql.startsWith('SELECT order_id')?[{order_id:'ORD-X'}]:sql.startsWith('SELECT *')?[stop({location:'แก้จากอีกหน้าต่าง'})]:[]}));
    const res=response();await setup.routes['PUT /dispatch/stops/:orderId']({params:{orderId:'ORD-X'},body:{base:[stop()],stops:[stop()]}},res);
    assert.equal(res.code,409);assert.ok(setup.calls.some(([sql])=>sql==='ROLLBACK'));assert.ok(!setup.calls.some(([sql])=>/^(INSERT|DELETE)/.test(sql)));assert.ok(setup.released());
});
test('failed yard insert rolls back and gives a specific missing migration error',async()=>{
    const setup=stopRoutes(async sql=>{
        if(sql.startsWith('SELECT order_id'))return {rows:[{order_id:'ORD-X'}]};
        if(sql.startsWith('INSERT'))throw Object.assign(Error('missing column'),{code:'42703'});
        return {rows:[]};
    });
    const res=response();await setup.routes['PUT /dispatch/stops/:orderId']({params:{orderId:'ORD-X'},body:{base:[],stops:[stop()]}},res);
    assert.equal(res.code,503);assert.match(res.body.message,/011-yard-stop-crews/);assert.equal(setup.calls.at(-1)[0],'ROLLBACK');assert.ok(setup.released());
});
test('stop snapshots normalize timestamps and legacy crews consistently; explicit clears survive',()=>{
    assert.equal(stopSignature([stop({plate:'A',driver:'D',appointment:'2026-12-02 09:00:00'})]),stopSignature([stop({plate:'A',driver:'D',pickup_plate:'A',pickup_driver:'D',appointment:'2026-12-02T09:00'})]));
    const cleared=normalizeStops([stop({plate:'',pickup_plate:'',drop_plate:'',drop_time:null})])[0];assert.equal(cleared.plate,null);assert.equal(cleared.drop_time,null);
    assert.throws(()=>normalizeStops([stop(),stop()]),/รหัส/);
});
test('grid save uses PUT with the original snapshot and retains dirty changes on failure',async()=>{
    const row={order_id:'ORD-X',confirmed_stops:[stop({plate:'A',driver:'D',appointment:'2026-12-02T09:00:00'})]};
    const calls=[];let failing=false;
    const ctx=vm.createContext({window:{},rawShipmentList:[row],fleetAssignments:{},driverAssignments:{},document:{getElementById:()=>null},fetch:async(url,opts)=>{
        calls.push([url,opts]);return {ok:!failing,json:async()=>failing?{success:false,message:'save failed'}:{success:true,data:JSON.parse(opts.body).stops}};
    }});
    vm.runInContext(read('public/js/modules/booking/workspace-stops.js'),ctx);
    ctx.handleGridStopCellEdit(row,'_pstop_1_pickup_driver','ใหม่');
    await ctx.flushDirtyWorkspaceStops();
    assert.equal(calls[0][1].method,'PUT');const body=JSON.parse(calls[0][1].body);
    assert.equal(body.base[0].driver,'D');assert.equal(body.stops[0].pickup_driver,'ใหม่');assert.equal(body.stops[0].appointment,'2026-12-02T09:00:00');
    failing=true;ctx.handleGridStopCellEdit(row,'_pstop_1_location','ลานใหม่');
    await assert.rejects(ctx.flushDirtyWorkspaceStops(),/save failed/);
    assert.equal(vm.runInContext('workspaceStopsDirty.size',ctx),1);
});
test('Monitor shows travelling and only counts stations actually confirmed complete',()=>{
    const ctx=vm.createContext({});vm.runInContext(read('public/js/modules/booking/operation-status.js')+'\n'+read('public/js/modules/booking/monitor-progress.js'),ctx);
    const order={order_id:'ORD-X',mode:'EXPORT',factory:'โรงงาน A',destination:'ท่า B',container_1_no:'CONT',leg1_plate:'A',leg2_plate:'B',leg3_plate:'C'};
    let summary=ctx.tmsMonitorSummary([order]);assert.equal(summary.counts.pickup,0);assert.equal(summary.counts.delivery,0);
    order.leg1_completed=true;assert.equal(ctx.tmsMonitorStage(order).label,'อยู่ระหว่างไป โรงงาน A');
    summary=ctx.tmsMonitorSummary([order]);assert.equal(summary.counts.pickup,1);assert.equal(summary.counts.delivery,0);
    order.leg2_completed=true;assert.equal(ctx.tmsMonitorStage(order).label,'อยู่ระหว่างไป ท่า B');
    summary=ctx.tmsMonitorSummary([order]);assert.equal(summary.counts.delivery,1);assert.equal(summary.counts.return,0);
    order.leg3_completed=true;assert.equal(ctx.tmsMonitorStage(order).key,'completed');assert.equal(ctx.tmsMonitorSummary([order]).counts.return,1);
    order.leg3_completed=false;assert.equal(ctx.tmsMonitorSummary([order]).counts.return,0);
});
test('Monitor respects intermediate yards and IMPORT actual completion',()=>{
    const ctx=vm.createContext({});vm.runInContext(read('public/js/modules/booking/operation-status.js')+'\n'+read('public/js/modules/booking/monitor-progress.js'),ctx);
    const order={order_id:'I',mode:'IMPORT',actual_drop_date:'2026-12-02T10:00',factory:'โรงงานลงของ',confirmed_stops:[stop({location:'ลานพัก'})]};
    assert.equal(ctx.tmsMonitorStage(order).label,'อยู่ระหว่างไป ลานพัก');
    order.confirmed_stops[0].completed=true;assert.equal(ctx.tmsMonitorStage(order).label,'อยู่ระหว่างไป โรงงานลงของ');assert.equal(ctx.tmsMonitorSummary([order]).counts.pickup,1);
});
test('admin search hides rows without replacing source or losing unsaved edits',()=>{
    const ctx=vm.createContext({});vm.runInContext(read('public/js/admin-master-search.js'),ctx);
    const rows=[[1,'A'],[2,'B edited']],hidden=new Set();
    const grid={getPlugin:()=>({getHiddenRows:()=>[...hidden],showRows:ids=>ids.forEach(id=>hidden.delete(id)),hideRows:ids=>ids.forEach(id=>hidden.add(id))}),getSourceData:()=>rows,toVisualRow:i=>i,render(){}};
    ctx.filterMasterRows(grid,'A');assert.deepEqual([...hidden],[1]);assert.equal(rows[1][1],'B edited');
    ctx.filterMasterRows(grid,'');assert.equal(hidden.size,0);assert.equal(grid.getSourceData().length,2);
});
test('yard columns follow container details and before Delivery',()=>{
    const grid=read('public/js/modules/booking/workspace-grid.js');
    assert.ok(grid.indexOf("    container: { label:")<grid.indexOf("    pickup_stops: { label:"));assert.ok(grid.indexOf("    pickup_stops: { label:")<grid.indexOf("    delivery: { label:"));
});
test('admin connection failure returns an error rather than reporting save success',async()=>{
    const routes={},router={};for(const method of ['get','post','put','delete'])router[method]=(path,fn)=>routes[method+' '+path]=fn;
    vm.runInNewContext(read('routes/admin.js'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='crypto'?require('crypto'):name.includes('session')?{}:{connect:async()=>{throw Error('connection unavailable');},query:async()=>{throw Error('connection unavailable');}}});
    for(const type of ['trucks','driver_info','truck_assignments','customers','users','roles','rates']){
        const res=response();await routes['post /'+type]({body:{data:[]}},res);assert.equal(res.code,500);assert.equal(res.body.success,false);
    }
    for(const type of ['trucks','driver_info','customers']){
        const res=response();await routes['get /'+type]({},res);assert.equal(res.code,503);assert.equal(res.body.success,false);
    }
});
test('failed master write rolls back and never reports success',async()=>{
    const routes={},calls=[],router={};let released=false;
    for(const method of ['get','post','put','delete'])router[method]=(path,fn)=>routes[method+' '+path]=fn;
    const client={query:async(sql)=>{calls.push(sql);if(sql.startsWith('INSERT'))throw Error('simulated write failure');return {rows:[]};},release(){released=true;}};
    vm.runInNewContext(read('routes/admin.js'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='crypto'?require('crypto'):name.includes('session')?{}:{connect:async()=>client}});
    const res=response();await routes['post /trucks']({body:{data:[[null,'TEST-A','6W','ACTIVE','Brand','Model']]}},res);
    assert.equal(res.body.success,false);assert.ok(calls.includes('ROLLBACK'));assert.ok(!calls.includes('COMMIT'));assert.ok(released);
});
