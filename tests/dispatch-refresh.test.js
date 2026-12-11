const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync('public/js/modules/booking/'+file,'utf8');
const loader=read('manage.js').split('let dispatchLoadSequence=0;')[1].split('function updateDropdownOptions()')[0];
const defer=()=>{let resolve;return {promise:new Promise(done=>resolve=done),resolve};};
const response=data=>({ok:true,json:async()=>({success:true,data})});
function fixture(fetch){
    const fields={'filter-month':{value:'2026-12'},'filter-booking-no':{value:''},'filter-customer':{value:''},'filter-run-date':{value:''},
        'loading-overlay':{classList:{add(){},remove(){}}}};
    const displayed=[],alerts=[],restored=[],position={top:540,left:720};
    const ctx=vm.createContext({fetch,URLSearchParams,window:{location:{search:''}},document:{getElementById:id=>fields[id]},
        rawShipmentList:[{order_id:'OLD',container_1_no:'OLD'}],loadedDispatchMonth:'',DISPATCH_STEPS:['leg1','leg2','leg3'],editedRowIndices:new Set(),
        formatDateOnly:value=>value,formatShortDate:value=>value,workspaceCaptureScroll:()=>position,workspaceRestoreScroll:value=>restored.push(value),
        updateDropdownOptions(){},applyFilters(){displayed.push(structuredClone(ctx.rawShipmentList));},alert:message=>alerts.push(message)});
    vm.runInContext('let dispatchLoadSequence=0;'+loader,ctx);
    return {ctx,fields,displayed,alerts,restored,position};
}
test('reload after a container/finance save displays fresh rows without browser refresh and restores position',async()=>{
    const requests=[],f=fixture(async(url,options)=>{requests.push({url,options});return response([{order_id:'ORD-A',container_1_no:'NEW',container_2_no:'SECOND',trans_fee:1250}]);});
    assert.equal(await f.ctx.loadContainerGridData(),true);
    assert.equal(f.displayed[0][0].container_2_no,'SECOND');assert.equal(f.displayed[0][0].trans_fee,1250);
    assert.equal(requests[0].options.cache,'no-store');assert.equal(f.restored[0],f.position);assert.equal(f.alerts.length,0);
});
test('failed latest-data request preserves the displayed rows and reports the actual error',async()=>{
    const f=fixture(async()=>({ok:false,json:async()=>({success:false,message:'database unavailable'})}));
    f.ctx.editedRowIndices.add(0);
    assert.equal(await f.ctx.loadContainerGridData(),false);
    assert.equal(f.ctx.rawShipmentList[0].order_id,'OLD');assert.equal(f.displayed.length,0);
    assert.ok(f.ctx.editedRowIndices.has(0));assert.match(f.alerts[0],/database unavailable/);
});
test('an older request cannot overwrite newer rows after waiting for handoff details',async()=>{
    const handoff=defer();let calls=0;
    const f=fixture(async()=>response([{order_id:++calls===1?'OLDER':'NEWER'}]));
    f.ctx.workspaceLoadHandoffs=async(rows,options)=>{assert.equal(options.syncGrid,false);if(rows[0].order_id==='OLDER')await handoff.promise;};
    const first=f.ctx.loadContainerGridData();await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.ctx.rawShipmentList[0].order_id,'OLD');
    assert.equal(await f.ctx.loadContainerGridData(),true);handoff.resolve();assert.equal(await first,false);
    assert.equal(f.ctx.rawShipmentList[0].order_id,'NEWER');assert.equal(f.displayed.length,1);assert.equal(f.restored.length,1);
});
test('dispatch modal waits for refreshed data before reporting completion and enabling save',async()=>{
    const refresh=defer(),alerts=[],button={innerHTML:'SAVE',disabled:false};
    const modal={classList:{add(){}}};
    const ctx=vm.createContext({window:{},currentDispatchOrder:{order_id:'ORD-A'},dispatchModalBaseline:{},
        readDispatchModalFields:()=>({order_id:'ORD-A',container_1_no:'NEW'}),
        document:{querySelectorAll:()=>[],getElementById:()=>modal},fetch:async()=>response([]),
        loadContainerGridData:()=>refresh.promise,alert:message=>alerts.push(message)});
    const source=read('manage-modal.js');
    vm.runInContext(source.slice(source.indexOf('window.saveDispatchModal ='),source.indexOf('window.saveGridChanges =')),ctx);
    const saving=ctx.window.saveDispatchModal(button);await new Promise(resolve=>setImmediate(resolve));
    assert.equal(button.disabled,true);assert.equal(alerts.length,0);
    refresh.resolve(true);await saving;assert.equal(button.disabled,false);assert.match(alerts[0],/อัปเดตตารางสำเร็จ/);
});
