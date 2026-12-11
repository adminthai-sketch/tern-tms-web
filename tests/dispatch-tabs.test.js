const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync('public/js/modules/booking/'+name+'.js','utf8');
function setup(extra={}) {
    const alerts=[],renders=[],rows=[{order_id:'B',booking_no:'BK',container_1_no:'SAVED'},{order_id:'A',booking_no:'BK'}];
    const ctx=vm.createContext({localStorage:{getItem:key=>key==='tms_user'?'{}':'{"pickup":true,"delivery":true}'},
        window:{addEventListener(){}},alert:value=>alerts.push(value),applyFilters:()=>{throw Error('Tab must not reload filters');},
        workspaceCaptureScroll:()=>({left:900,top:120,anchors:[{field:'old'}],sorting:[{field:'order_id',sortOrder:'desc'}]}),
        workspaceRestoreScroll:value=>renders.push(value),hotGridInstance:{getSourceData:()=>rows},...extra});
    vm.runInContext(read('workspace-grid')+'\n'+read('workspace-persistence')+'\n'+read('workspace-tabs'),ctx);
    ctx.initContainerHandsontable=data=>{assert.equal(data,rows);renders.push('grid');};
    return {ctx,alerts,renders,rows,fields:()=>Array.from(ctx.workspaceBuildColumns().fields,item=>item[0])};
}
test('Dispatch opens every group while detail tabs remain optional shortcuts',async()=>{
    const env=setup(),{ctx}=env;
    assert.ok(env.fields().includes('customer_name'));assert.ok(env.fields().includes('leg1_driver'));
    assert.ok(env.fields().includes('leg2_driver'));assert.ok(env.fields().includes('trans_fee'));assert.ok(env.fields().includes('trip_fee'));
    assert.ok(!env.fields().some(field=>field.startsWith('_summary_')));
    await ctx.workspaceSelectTab('pickup');assert.ok(env.fields().includes('leg1_driver'));assert.ok(!env.fields().includes('leg2_driver'));
    await ctx.workspaceSelectTab('container');assert.ok(env.fields().includes('container_1_no'));assert.ok(!env.fields().includes('_container2'));assert.ok(!env.fields().includes('order_return_cutoff'));
    await ctx.workspaceSelectTab('factory','travel_to_factory');assert.ok(env.fields().includes('_stop_pickup'));assert.ok(!env.fields().includes('_stop_delivery'));
    await ctx.workspaceSelectTab('factory','crew_delivery');assert.ok(env.fields().includes('leg2_driver'));
    await ctx.workspaceSelectTab('return','travel_to_return');assert.ok(env.fields().includes('_stop_delivery'));
    await ctx.workspaceSelectTab('return','returns');assert.ok(env.fields().includes('_waiting_returns'));assert.ok(!env.fields().includes('leg3_driver'));
    await ctx.workspaceSelectTab('finance','expense');assert.ok(env.fields().includes('trip_fee'));assert.ok(!env.fields().includes('trans_fee'));
    await ctx.workspaceSelectTab('pickup');await ctx.workspaceSelectTab('finance');assert.ok(env.fields().includes('trip_fee'));
});

test('manual group folds retain the visible scroll anchor, hidden draft and previous overview choices',async()=>{
    const env=setup(),{ctx,rows}=env;
    rows[0].leg1_driver='DRAFT';vm.runInContext("workspaceDirty.set('B',{order_id:'B',leg1_driver:'DRAFT'});",ctx);
    await ctx.workspaceToggleGroup('pickup');
    assert.ok(!env.fields().includes('leg1_driver'));assert.ok(env.fields().includes('_summary_pickup'));assert.ok(env.fields().includes('leg2_driver'));
    assert.equal(env.renders.at(-1).left,900);assert.equal(env.renders.at(-1).top,120);assert.equal(env.renders.at(-1).anchors[0].field,'old');
    await ctx.workspaceSelectTab('finance');await ctx.workspaceSelectTab('overview');
    assert.ok(env.fields().includes('_summary_pickup'));
    await ctx.workspaceToggleGroup('pickup',true);assert.ok(env.fields().includes('leg1_driver'));
    assert.equal(rows[0].leg1_driver,'DRAFT');assert.equal(vm.runInContext('workspaceDirty.size',ctx),1);
});
test('switching tabs finishes editing and retains dirty patches, selected Orders, filtered source rows and vertical position',async()=>{
    const env=setup(),{ctx,rows}=env;let finished=false;
    vm.runInContext("workspaceSelected.add('B');workspaceDirty.set('B',{order_id:'B',container_1_no:'DRAFT'});",ctx);
    rows[0].container_1_no='DRAFT';
    ctx.hotGridInstance.getActiveEditor=()=>({isOpened:()=>true,finishEditing(a,b,callback){finished=true;rows[1].leg1_driver='TYPED';callback(true);}});
    await ctx.workspaceSelectTab('pickup');await ctx.workspaceSelectTab('container');
    assert.equal(finished,true);assert.equal(rows[0].container_1_no,'DRAFT');assert.equal(rows[1].leg1_driver,'TYPED');
    assert.equal(vm.runInContext('workspaceDirty.size',ctx),1);assert.equal(vm.runInContext("workspaceSelected.has('B')",ctx),true);
    const restored=env.renders.at(-1);assert.equal(restored.top,120);assert.equal(restored.left,0);assert.equal(restored.sorting[0].field,'order_id');
});
test('invalid open editor blocks a tab switch without destroying the grid or losing edits',async()=>{
    const env=setup(),{ctx}=env;
    ctx.hotGridInstance.getActiveEditor=()=>({isOpened:()=>true,finishEditing(a,b,callback){callback(false);}});
    await ctx.workspaceSelectTab('pickup');assert.equal(env.renders.length,0);assert.equal(env.alerts.length,1);
    assert.ok(env.fields().includes('customer_name'));
});
test('saving after a tab switch sends the hidden draft to its Order and clears the pending badge',async()=>{
    let badges=0,loaded=0;const calls=[];
    const env=setup({document:{getElementById:()=>({disabled:false}),querySelectorAll:()=>[],querySelector:()=>null},
        editedRowIndices:new Set(['B']),updateSaveStatusBadge:()=>badges++,loadContainerGridData:async()=>loaded++});
    const {ctx}=env;
    ctx.workspaceRequest=async(url,body)=>calls.push({url,body});
    vm.runInContext("workspaceDirty.set('B',{order_id:'B',leg1_plate:'DRAFT-PLATE'});",ctx);
    await ctx.workspaceSelectTab('container');assert.equal(await ctx.saveGridChanges(),true);
    assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/shipments');
    assert.equal(calls[0].body.data[0].order_id,'B');assert.equal(calls[0].body.data[0].leg1_plate,'DRAFT-PLATE');
    assert.equal(vm.runInContext('workspaceDirty.size',ctx),0);assert.equal(badges,1);assert.equal(loaded,1);
});
