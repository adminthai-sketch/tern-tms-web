const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync('public/js/modules/booking/'+file+'.js','utf8');
function context(extra={}){
    const ctx=vm.createContext({localStorage:{getItem:()=>null},...extra});
    for(const name of ['operation-status','workspace-stations','workspace-process','workspace-activity'])vm.runInContext(read(name),ctx);
    return ctx;
}
const derive=(ctx,grid,changes,source)=>changes.push(...ctx.workspaceProcessExtraChanges(grid,changes,source));

test('full column schema preserves the physical process order while individual tabs select a section',()=>{
    const ctx=context(),grid=read('workspace-grid');vm.runInContext(grid.slice(0,grid.indexOf('initContainerHandsontable =')),ctx);
    const fields=ctx.workspaceBuildColumns(true).fields.map(([field])=>field);
    const ordered=['leg1_completed','container_1_no','_container2','_movement_delivery','_stop_pickup','_copy_delivery','leg2_plate','leg2_appointment','_arrival_delivery','_working_delivery','leg2_completed','_movement_returns','_stop_delivery','_copy_returns','leg3_plate','order_return_cutoff','_waiting_returns','leg3_completed'];
    for(let i=0;i<ordered.length;i++){assert.ok(fields.includes(ordered[i]),ordered[i]);if(i)assert.ok(fields.indexOf(ordered[i])>fields.indexOf(ordered[i-1]),ordered[i]);}
    assert.equal(new Set(fields).size,fields.length);
    assert.deepEqual(Array.from(vm.runInContext('workspaceGroups.returns.fields.map(item=>item[0])',ctx)),['actual_return_date','order_return_cutoff','order_detention_date','_waiting_returns','leg3_completed']);
    assert.match(ctx.workspaceGroupLabel('returns'),/รอลงตู้ → ลงตู้เสร็จ/);
    vm.runInContext("workspaceMode='IMPORT'",ctx);assert.match(ctx.workspaceGroupLabel('returns'),/รอคืนตู้ → คืนตู้เสร็จ/);
});

test('factory check-in and port waiting are actual stages and never close an Order',()=>{
    const ctx=context();
    for(const mode of ['EXPORT','IMPORT']){
        const row={mode,leg1_completed:true};
        assert.equal(ctx.tmsOperationStage({...row,leg2_activity:'arrived'}).key,'delivery');
        assert.match(ctx.tmsOperationStage({...row,leg2_activity:'arrived'}).label,mode==='IMPORT'?/รอลงสินค้า/:/รอบรรจุ/);
        const port={...row,leg2_completed:true,leg3_activity:'waiting_unload'};
        assert.equal(ctx.tmsOperationStage(port).key,'return');
        assert.match(ctx.tmsOperationStage(port).label,mode==='IMPORT'?/รอคืนตู้/:/รอลงตู้/);
        assert.equal(ctx.tmsOperationStage({...port,leg3_completed:true}).key,'completed');
        assert.match(ctx.tmsOperationStage({...port,leg3_activity:'working'}).label,mode==='IMPORT'?/รอคืนตู้/:/รอลงตู้/);
    }
});

test('yard travel targets the pending yard and parking remains distinct from deposited containers',()=>{
    const ctx=context();const row={mode:'EXPORT',leg1_completed:true,leg2_activity:'to_yard',confirmed_stops:[
        {segment:'after_pickup',position:0,location:'ลาน A',completed:true,released_at:'2026-12-10T09:00'},
        {segment:'after_pickup',position:1,location:'ลาน B',completed:false}]};
    assert.match(ctx.tmsOperationStage(row).label,/กำลังเดินทางไปลานฝาก · ลาน B/);
    assert.equal(ctx.tmsOperationStage({...row,leg2_activity:'parked'}).key,'parked');
    assert.equal(ctx.tmsOperationStage({...row,confirmed_stops:[{...row.confirmed_stops[1],completed:true}]}).key,'yard');
    assert.match(ctx.workspaceStopLabel(row,'after_pickup'),/ลาน A → ลาน B/);
    assert.equal(ctx.workspaceStopLabel(row,'after_delivery'),'＋ เพิ่มจุดฝาก');
});

test('completion after sorting stamps Thai time on the correct Order and reopening a completion clears its actual time',()=>{
    const ctx=context(),rows=[{order_id:'A',leg3_completed:false},{order_id:'B',leg3_completed:false}];
    const grid={toPhysicalRow:visual=>1-visual,getSourceDataAtRow:physical=>rows[physical]};
    const changes=[[0,'leg3_completed',false,true]];derive(ctx,grid,changes,'edit');
    const actual=changes.find(item=>item[1]==='actual_return_date');assert.ok(actual);assert.equal(actual[0],0);
    const thaiDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    assert.ok(actual[3].startsWith(thaiDate+'T'));assert.match(actual[3],/T\d{2}:\d{2}:\d{2}$/);
    for(const [visual,field,,value]of changes)rows[grid.toPhysicalRow(visual)][field]=value;
    assert.equal(rows[0].actual_return_date,undefined);assert.equal(ctx.tmsOperationStage({...rows[1],mode:'EXPORT'}).key,'completed');
    const undo=[[0,'leg3_completed',true,false]];derive(ctx,grid,undo,'edit');
    assert.equal(undo.find(item=>item[1]==='actual_return_date')[3],null);
    const explicit=[[0,'leg3_completed',false,true],[0,'actual_return_date',null,'2026-12-09T14:00:00']];
    derive(ctx,grid,explicit,'edit');assert.equal(explicit.filter(item=>item[1]==='actual_return_date').length,1);
});

test('starting a leg defaults only an empty crew from the last actual crew and preserves planned replacements and explicit clears',()=>{
    const ctx=context(),base={order_id:'B',leg1_plate:'PICKUP',leg1_driver:'A',_handoffs:{leg_no:1,plate:'ACTUAL',driver:'B'}};
    for(const value of ['travelling','to_yard','parked','arrived','working']){
        const grid={toPhysicalRow:()=>0,getSourceDataAtRow:()=>base},changes=[[0,'leg2_activity',null,value]];
        derive(ctx,grid,changes,'process');
        assert.equal(changes.find(item=>item[1]==='leg2_plate')[3],'ACTUAL');assert.equal(changes.find(item=>item[1]==='leg2_driver')[3],'B');
    }
    for(const extra of [{leg2_plate:'PLANNED',leg2_driver:'C'},{leg2_driver:'MANUAL'}]){
        const changes=[[0,'leg2_activity',null,'arrived']];derive(ctx,{toPhysicalRow:()=>0,getSourceDataAtRow:()=>({...base,...extra})},changes,'process');
        assert.equal(changes.length,1);
    }
    const clearing=[[0,'leg2_activity',null,'arrived'],[0,'leg2_plate','OLD',null],[0,'leg2_driver','OLD',null]];
    derive(ctx,{toPhysicalRow:()=>0,getSourceDataAtRow:()=>base},clearing,'process');assert.equal(clearing.length,3);
});

test('after factory work, the factory crew takes precedence over an older pickup handoff and a later deposit can take over again',()=>{
    const ctx=context(),row={leg2_completed:true,leg2_plate:'FACTORY',leg2_driver:'B',_handoffs:{leg_no:1,plate:'PICKUP',driver:'A'}};
    assert.equal(ctx.workspaceProcessCrew(row,3).driver,'B');
    const yard={stop_id:'Y',segment:'after_delivery',completed:true,driver:'C',plate:'YARD'};
    assert.equal(ctx.workspaceProcessCrew({...row,confirmed_stops:[yard],_handoffs:{stop_id:'Y',plate:'YARD',driver:'C'}},3).driver,'C');
    assert.equal(ctx.workspaceMovementLabel({...row,leg2_activity:'travelling'},2),'เดินทางถึงโรงงานแล้ว');
});

test('changing a process control waits for editing and resolves the current visual row by Order ID',async()=>{
    let resolveEditor,call;const rows=[{order_id:'A'},{order_id:'B'}];
    const grid={getSourceData:()=>rows,getActiveEditor:()=>({isOpened:()=>true,finishEditing:(a,b,callback)=>resolveEditor=callback}),toVisualRow:physical=>1-physical,
        getSourceDataAtRow:physical=>rows[physical],setDataAtRowProp:()=>assert.fail('hidden fields must not go through HOT column lookup')};
    const ctx=context({hotGridInstance:grid,workspaceTrackChanges:(instance,changes,source)=>call=[changes[0][0],changes[0][1],changes[0][3],source]});const pending=ctx.workspaceSetProcessActivity(grid,'B',3,'waiting_unload');
    assert.equal(call,undefined);resolveEditor(true);await pending;
    assert.deepEqual(call,[0,'leg3_activity','waiting_unload','process']);
    call=undefined;const invalid=ctx.workspaceSetProcessActivity(grid,'B',3,'waiting_unload');resolveEditor(false);
    assert.equal(await invalid,false);assert.equal(call,undefined);
});

test('hidden activity, copied crew and completion time enter the same pending Order patch without a hidden-column write',async()=>{
    const rows=[{order_id:'A'},{order_id:'B',mode:'EXPORT',leg1_completed:true,leg1_plate:'P',leg1_driver:'A'}];
    const grid={getSourceData:()=>structuredClone(rows),getSourceDataAtRow:physical=>structuredClone(rows[physical]),toPhysicalRow:visual=>1-visual,toVisualRow:physical=>1-physical,
        setSourceDataAtCell:changes=>changes.forEach(([physical,field,value])=>rows[physical][field]=value),
        getActiveEditor:()=>({isOpened:()=>false}),render(){},setDataAtRowProp:()=>assert.fail('no hidden-column write')};
    const ctx=context({hotGridInstance:grid,applyFilters(){},window:{addEventListener(){}},workspaceFleetSuggestions:()=>[],queueMicrotask:fn=>fn(),updateSaveStatusBadge(){}});
    vm.runInContext(read('workspace-grid'),ctx);
    await ctx.workspaceSetProcessActivity(grid,'B',2,'arrived');
    assert.equal(rows[1].leg2_activity,'arrived');assert.equal(rows[1].leg2_driver,'A');assert.equal(rows[0].leg2_activity,undefined);
    rows[1].leg3_completed=true;ctx.workspaceTrackChanges(grid,[[0,'leg3_completed',false,true]],'edit');
    const patch=vm.runInContext("workspaceDirty.get('B')",ctx);
    assert.equal(patch.leg2_activity,'arrived');assert.equal(patch.leg2_plate,'P');assert.ok(patch.actual_return_date);
    assert.equal(rows[1].actual_return_date,patch.actual_return_date);assert.equal(rows[1]._stage,'ปิดงาน');
});

test('the port control and popup expose waiting then completion without new check-in or unloading-in-progress steps',async()=>{
    const {Window}=await import('happy-dom'),window=new Window({settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
    try{
        window.Option=function(label,value){const option=window.document.createElement('option');option.textContent=label;option.value=value;return option;};
        window.workspaceDirty=new Map();window.workspaceGroups={};window.workspaceSummary=()=>'';
        window.workspaceResolvePreviousCrew=()=>({});window.hotGridInstance={};
        for(const name of ['operation-status','workspace-process','workspace-activity'])window.eval(read(name));
        window.document.body.innerHTML=[1,2,3].map(leg=>`<section><div><select id="modal-leg${leg}-driver"></select></div></section>`).join('');
        window.workspaceLoadActivityFields({mode:'EXPORT',leg3_activity:'working'});
        const options=[...window.document.getElementById('modal-leg3-activity').options].map(option=>option.textContent);
        assert.ok(options.includes('รอลงตู้'));assert.ok(!options.some(label=>/ถึงท่า|กำลังลงตู้|กำลังส่งตู้/.test(label)));
        const row={order_id:'B',mode:'EXPORT',leg2_completed:true},grid={toPhysicalRow:()=>0,getSourceDataAtRow:()=>row};
        const td=window.document.createElement('td');window.workspaceProcessActivityRenderer(grid,td,0,0,'_waiting_returns');
        assert.match(td.textContent,/รอลงตู้/);assert.equal(td.querySelectorAll('button').length,1);
    }finally{await window.happyDOM.abort();}
});
