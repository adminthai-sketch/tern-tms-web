const fs=require('fs'),vm=require('vm'),test=require('node:test'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync(file,'utf8');
function statusContext(){const ctx=vm.createContext({});vm.runInContext(read('public/js/modules/booking/operation-status.js'),ctx);return ctx;}
test('Dispatch and Monitor use the same stage for actual times, checkboxes and future planning',()=>{
    const ctx=statusContext();
    const dispatch=read('public/js/modules/booking/manage.js').match(/function getDispatchStage\(row\) \{[\s\S]*?\n\}/)[0];
    const monitor=read('public/booking-monitor.html').match(/function getOrderStage\(o\) \{[^}]*\}/)[0];
    vm.runInContext(dispatch+'\n'+monitor,ctx);
    const cases=[[{mode:'EXPORT'},'waiting'],[{mode:'EXPORT',leg1_plate:'A',leg3_plate:'Future C'},'pickup'],
        [{mode:'EXPORT',leg1_completed:true},'ready'],[{mode:'EXPORT',leg1_completed:true,container_1_no:'CONT'},'ready'],
        [{mode:'EXPORT',leg1_completed:true,leg2_activity:'working'},'delivery'],
        [{mode:'EXPORT',leg1_completed:true,leg2_completed:true,leg3_plate:'Future C'},'return'],
        [{mode:'IMPORT',leg3_completed:true},'completed'],[{mode:'TRANSFER',leg2_completed:true},'completed'],
        [{job_type:'DOMESTIC',actual_load_date:'2026-11-30 08:00'},'completed']];
    const map={waiting:'pickup',pickup:'pickup',ready:'factory',delivery:'factory',return:'return',completed:'done'};
    for(const [row,key]of cases){assert.equal(ctx.getOrderStage(row).key,key);assert.equal(ctx.getDispatchStage(row),map[key]);}
});
test('Booking totals count unique Orders and separate the second container from trip counts',()=>{
    const ctx=statusContext();
    const rows=[{order_id:'A',leg1_plate:'P',container_2_no:'SECOND'},{order_id:'B',leg3_completed:true},{order_id:'B',leg3_completed:true}];
    const summary=ctx.tmsBookingSummary(rows);assert.equal(summary.total,2);assert.equal(summary.containers,3);
    assert.equal(summary.counts.pickup+summary.counts.delivery+summary.counts.return+summary.counts.completed,summary.total);
    assert.equal(summary.counts.completed,1);
});
test('Monitor retains the full Booking total when the active view hides older completed Orders',()=>{
    const nodes={};const ctx=vm.createContext({window:{addEventListener(){}},document:{getElementById:id=>nodes[id]??=( {value:'',classList:{},innerText:''})}});
    vm.runInContext(read('public/js/modules/booking/operation-status.js'),ctx);
    vm.runInContext(read('public/js/modules/booking/monitor-stations.js'),ctx);
    Object.assign(ctx,ctx.window);
    const html=read('public/booking-monitor.html'),script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('let rawShipments'));
    vm.runInContext(script,ctx);vm.runInContext("renderTable=()=>{};rawShipments=[{order_id:'A',booking_no:'BK',run_date:'2020-01-01',leg1_plate:'A'},{order_id:'B',booking_no:'BK',run_date:'2020-01-01',leg3_completed:true}];processAndGroupData();",ctx);
    const result=vm.runInContext('groupedBookings[0]',ctx);assert.equal(result.container_count,2);assert.equal(result.orders.length,1);assert.equal(result.stageCount.completed,1);
    assert.match(html,/colspan="11"/);assert.ok(!html.includes('สถานีงาน / เที่ยววิ่ง'));
});
test('deposit UI follows each travel segment and displays yard names rather than an empty count',()=>{
    const ctx=vm.createContext({localStorage:{getItem:()=>null}}),grid=read('public/js/modules/booking/workspace-grid.js');
    vm.runInContext(read('public/js/modules/booking/workspace-stations.js'),ctx);
    vm.runInContext(grid.slice(0,grid.indexOf('initContainerHandsontable =')),ctx);
    const fields=ctx.workspaceBuildColumns(true).fields.map(([field])=>field);
    assert.equal(fields.indexOf('_stop_pickup'),fields.indexOf('_movement_delivery')+1);
    assert.equal(fields.indexOf('_stop_delivery'),fields.indexOf('_movement_returns')+1);
    assert.ok(fields.indexOf('_stop_pickup')<fields.indexOf('leg2_appointment'));
    assert.ok(fields.indexOf('_stop_delivery')>fields.indexOf('leg2_completed'));
    assert.equal(ctx.workspaceStopLabel({confirmed_stops:[{segment:'after_pickup',position:0,location:'JTC 1'}]}),'ฝาก: JTC 1 · แก้ไข');
    assert.equal(ctx.workspaceStopLabel({}),'＋ เพิ่มจุดฝาก');
    assert.ok(grid.includes("['container_1_no','เบอร์ตู้']"));
});
test('admin vehicle types are free text; truck and driver options are bound to master lookup lists',()=>{
    const html=read('public/admin.html'),script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const masterConfigs'));
    const ctx=vm.createContext({window:{addEventListener(){}},document:{getElementById:()=>({addEventListener(){}})}});
    vm.runInContext(script,ctx);
    assert.equal(vm.runInContext('masterConfigs.trucks.columns[2].type',ctx),'text');
    vm.runInContext("globalTruckList=['TRUCK-A'];globalDriverList=['DRIVER-A']",ctx);
    let trucks,drivers;vm.runInContext('masterConfigs.truck_assignments.columns[1].source',ctx)('',data=>trucks=data);
    vm.runInContext('masterConfigs.truck_assignments.columns[3].source',ctx)('',data=>drivers=data);
    assert.deepEqual(Array.from(trucks),['TRUCK-A']);assert.deepEqual(Array.from(drivers),['DRIVER-A']);
});
test('invalid assignment is rejected before deleting any existing pair and transaction rolls back',async()=>{
    const routes={},calls=[],router={};for(const method of ['get','post','put','delete'])router[method]=(path,handler)=>routes[method+' '+path]=handler;
    const query=async sql=>{calls.push(sql);return {rows:[]};};let released=false;
    vm.runInNewContext(read('routes/admin.js'),{module:{exports:{}},console:{error(){}},require:name=>name==='express'?{Router:()=>router}:name==='crypto'?require('crypto'):name.includes('session')?{}:name.includes('admin-master-writers')?require('../lib/admin-master-writers'):{connect:async()=>({query,release(){released=true;}})}});
    const response={status(code){this.code=code;return this;},json(body){this.body=body;}};
    await routes['post /truck_assignments']({body:{data:[[null,'UNKNOWN',null,'DRIVER-A']]}},response);
    assert.equal(response.body.success,false);assert.ok(calls.includes('ROLLBACK'));assert.ok(!calls.some(sql=>sql.startsWith('DELETE')));assert.equal(released,true);
});
test('saving a valid pair resolves master IDs and updates only that pair without clearing the table',async()=>{
    const routes={},calls=[],router={};for(const method of ['get','post','put','delete'])router[method]=(path,handler)=>routes[method+' '+path]=handler;
    const query=async(sql,args)=>{
        calls.push([sql,args]);if(sql.startsWith('SELECT id FROM trucks'))return {rows:[{id:11}]};
        if(sql.startsWith('SELECT id FROM drivers'))return {rows:[{id:22}]};
        if(sql.startsWith('UPDATE truck_assignments'))return {rows:[{id:33}]};return {rows:[]};
    };
    vm.runInNewContext(read('routes/admin.js'),{module:{exports:{}},console:{error(){}},require:name=>name==='express'?{Router:()=>router}:name==='crypto'?require('crypto'):name.includes('session')?{}:name.includes('admin-master-writers')?require('../lib/admin-master-writers'):{connect:async()=>({query,release(){}})}});
    const response={status(code){this.code=code;return this;},json(body){this.body=body;}};
    await routes['post /truck_assignments']({body:{data:[[33,'TRUCK-A','Custom vehicle type','DRIVER-A']]}},response);
    assert.equal(response.body.success,true);assert.ok(!calls.some(([sql])=>sql.startsWith('DELETE')));
    assert.deepEqual(Array.from(calls.find(([sql])=>sql.startsWith('UPDATE truck_assignments'))[1]),[11,22,33]);
});
