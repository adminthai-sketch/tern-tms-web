const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const dates=require('../public/js/import-dates'),schedule=require('../lib/import-schedule');
const read=file=>fs.readFileSync(file,'utf8');
test('IMPORT calendar defaults cross month/year/leap boundaries and keep manual dates and blank overrides',()=>{
    for(const [value,expected]of [['2026-12-18T10:30','2026-12-21'],['2026-12-30 23:59:00','2027-01-02'],['2028-02-27T00:01','2028-03-01'],['2026-02-27','2026-03-02']])assert.equal(dates.plusThree(value),expected);
    assert.equal(dates.date('2026-02-30'),null);assert.equal(dates.plusThree(null),null);
    const row={unload_date:'2026-12-18T10:00',leg2_appointment:'2026-12-20T11:00'};
    assert.equal(dates.detention(row),'2026-12-23');
    assert.equal(dates.detention({...row,detention_manual:true,detention_date:'2026-12-26'}),'2026-12-26');
    assert.equal(dates.detention({...row,order_detention_manual:true,order_detention_date:'2026-12-27'}),'2026-12-27');
    assert.equal(dates.detention({...row,order_detention_manual:true,order_detention_date:null}),null);
});
test('IMPORT patches distinguish omission, null, manual reset, invalid dates and EXPORT fields',()=>{
    assert.deepEqual(schedule.orderPatch({leg2_driver:'B'},{mode:'IMPORT'}),{});
    assert.deepEqual(schedule.orderPatch({order_detention_date:null},{mode:'IMPORT'}),{order_detention_date:null,order_detention_manual:true});
    assert.deepEqual(schedule.orderPatch({order_detention_manual:false},{mode:'IMPORT'}),{order_detention_manual:false,order_detention_date:null});
    assert.throws(()=>schedule.orderPatch({order_rent_date:'2026-02-30'},{mode:'IMPORT'}));
    assert.throws(()=>schedule.orderPatch({order_demurrage:'2026-12-20T25:61'},{mode:'IMPORT'}));
    assert.throws(()=>schedule.orderPatch({order_detention_date:'2026-12-21'},{mode:'EXPORT'}));
    assert.match(schedule.migrationError({code:'42703',message:'column detention_date does not exist'}).message,/017-import-detention/);
});
function context(){
    const ctx=vm.createContext({localStorage:{getItem:()=>null},window:{addEventListener(){}},TmsImportDates:dates});
    const grid=read('public/js/modules/booking/workspace-grid.js');vm.runInContext(grid.slice(0,grid.indexOf('initContainerHandsontable =')),ctx);
    vm.runInContext(read('public/js/modules/booking/workspace-import.js'),ctx);return ctx;
}
test('EX/IM column groups keep different deadlines and explicit mixed-mode labels in process order',()=>{
    const ctx=context(),keys=()=>Array.from(ctx.workspaceBuildColumns().fields,item=>item[0]);
    vm.runInContext("workspaceMode='IMPORT'",ctx);
    const imported=keys();for(const field of ['order_rent_date','order_demurrage','actual_return_date','order_detention_date'])assert.ok(imported.includes(field));
    assert.ok(!imported.includes('order_vgm_cutoff'));assert.ok(!imported.includes('order_return_cutoff'));
    assert.ok(imported.indexOf('order_demurrage')<imported.indexOf('leg1_completed'));
    assert.match(ctx.workspaceBuildColumns().fields.find(([field])=>field==='leg2_appointment')[1],/IM.*UNLOAD/);
    vm.runInContext("workspaceMode='EXPORT'",ctx);const exported=keys();assert.ok(exported.includes('order_vgm_cutoff'));assert.ok(exported.includes('order_return_cutoff'));assert.ok(!exported.includes('order_detention_date'));
    vm.runInContext("workspaceMode='MIXED'",ctx);assert.ok(keys().includes('order_detention_date'));assert.ok(keys().includes('order_return_cutoff'));
    assert.match(ctx.workspaceGroupLabel('returns'),/EX.*IM/);assert.equal(ctx.workspaceFieldApplies({mode:'EXPORT'},'order_detention_date'),false);
    const row={mode:'IMPORT',unload_date:'2026-12-18T12:00',return_date:'2026-12-21T09:00',rent_cutoff:'2026-12-17T15:00'};
    ctx.workspacePrepareImport(row);assert.equal(row.order_detention_date,'2026-12-21');assert.equal(row.order_rent_date,'2026-12-17');assert.equal(row.actual_return_date,undefined);assert.equal(row.leg3_completed,undefined);
});
test('editing a detention date after sorting creates a manual override on only the matching Order',()=>{
    const rows=[{order_id:'A',mode:'IMPORT'},{order_id:'B',mode:'IMPORT'}],writes=[];
    const ctx=vm.createContext({localStorage:{getItem:()=>null},window:{addEventListener(){}},queueMicrotask:fn=>fn(),
        workspaceFleetSuggestions:()=>[],workspaceProcessExtraChanges:()=>[],workspaceRefreshRowStatus:()=>{},updateSaveStatusBadge:()=>{},applyFilters:()=>{},
        editedRowIndices:new Set(),workspaceMarkPendingCell:()=>{}});
    vm.runInContext(read('public/js/modules/booking/workspace-grid.js'),ctx);
    const grid={toPhysicalRow:()=>1,getSourceDataAtRow:i=>rows[i],setSourceDataAtCell:changes=>{for(const [r,key,value]of changes){rows[r][key]=value;writes.push(key);}},render(){}};
    ctx.hotGridInstance=grid;ctx.workspaceTrackChanges(grid,[[0,'order_detention_date',null,'2026-12-25']],'edit');
    assert.equal(rows[1].order_detention_manual,true);assert.equal(rows[0].order_detention_manual,undefined);
    assert.equal(vm.runInContext("workspaceDirty.get('B').order_detention_manual",ctx),true);assert.equal(vm.runInContext("workspaceDirty.has('A')",ctx),false);
});
async function dom(html){const {Window}=await import('happy-dom');const w=new Window({url:'http://tms.local',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});w.document.write(html);w.document.close();await new Promise(resolve=>setTimeout(resolve,10));return w;}
test('Booking date UI recalculates automatic dates and retains a manual override after reload',async()=>{
    const w=await dom('<input type="datetime-local" id="pUnloadImp"><input type="datetime-local" id="pReturnImp"><input type="date" id="pDetentionImp"><small id="detention-date-hint"></small><button id="detention-use-auto"></button>');
    try{
        w.eval(read('public/js/import-dates.js')+'\n'+read('public/js/booking-import.js'));w.dispatchEvent(new w.Event('DOMContentLoaded'));
        const d=w.document,unload=d.getElementById('pUnloadImp'),detention=d.getElementById('pDetentionImp');
        unload.value='2026-12-30T08:00';unload.dispatchEvent(new w.Event('input'));assert.equal(detention.value,'2027-01-02');
        detention.value='2027-01-05';detention.dispatchEvent(new w.Event('input'));unload.value='2027-01-01T08:00';unload.dispatchEvent(new w.Event('input'));assert.equal(detention.value,'2027-01-05');
        const payload={mode:'IMPORT',return_date:'2026-12-30T10:00'};w.bookingImportPayload(payload);assert.equal(payload.detention_manual,true);assert.equal(payload.detention_date,'2027-01-05');assert.equal(payload.return_date,undefined);assert.equal(payload.import_return_actual_at,null);
        w.bookingImportLoad({...payload,unload_date:unload.value});assert.equal(detention.value,'2027-01-05');
        d.getElementById('detention-use-auto').click();assert.equal(detention.value,'2027-01-04');w.bookingImportPayload(payload);assert.equal(payload.detention_manual,false);
    }finally{await w.happyDOM.abort();}
});
test('Monitor route is compact, escapes stop names and tracks facts instead of future assignments or container entry',()=>{
    const {monitorRouteModel:model,monitorRouteHtml:html}=require('../public/js/modules/booking/monitor-route');
    const planned={mode:'IMPORT',leg1_plate:'A',leg3_plate:'FUTURE',container_1_no:'HAVE-NUMBER'};
    assert.deepEqual(model(planned).nodes.map(node=>node.state),['current','pending','pending']);assert.match(model(planned).nodes[2].label,/คืนตู้เปล่า/);
    const working={...planned,leg1_completed:true,leg2_activity:'working'};assert.deepEqual(model(working).nodes.map(node=>node.state),['done','current','pending']);assert.match(model(working).status,/ลงสินค้า/);
    assert.deepEqual(model({...working,leg3_completed:true}).nodes.map(node=>node.state),['done','pending','done']);
    const escaped=html({...planned,leg1_completed:true,confirmed_stops:[{segment:'after_pickup',completed:true,location:'<img src=x onerror=alert(1)>'}]});
    assert.ok(!escaped.includes('<img'));assert.ok(escaped.includes('&lt;img'));assert.match(escaped,/<details/);
    assert.match(model({mode:'EXPORT'}).nodes[2].label,/ส่งตู้เข้าท่า/);
});
test('recording or clearing a real Return time updates its completion checkbox before saving',()=>{
    const ctx=vm.createContext({}),row={order_id:'A',leg3_completed:false};vm.runInContext(read('public/js/modules/booking/workspace-process.js'),ctx);
    const grid={toPhysicalRow:()=>0,getSourceDataAtRow:()=>row};
    let extra=ctx.workspaceProcessExtraChanges(grid,[[0,'actual_return_date',null,'2026-12-21T14:00']],'edit');
    assert.equal(extra[0][1],'leg3_completed');assert.equal(extra[0][3],true);
    row.leg3_completed=true;extra=ctx.workspaceProcessExtraChanges(grid,[[0,'actual_return_date','2026-12-21T14:00',null]],'edit');assert.equal(extra[0][3],false);
});
