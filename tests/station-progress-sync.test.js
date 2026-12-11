const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {tmsOperationProgress,tmsOperationStage}=require('../public/js/modules/booking/operation-status');
const read=name=>fs.readFileSync('public/js/modules/booking/'+name+'.js','utf8');

test('recorded arrival, work and completion finish their preceding substeps without inventing dates or completing another station',()=>{
    for(const mode of ['EXPORT','IMPORT']){
        const base={mode,leg1_completed:true,leg2_activity:'travelling',leg3_plate:'PLANNED'};
        assert.equal(tmsOperationProgress(base,2).movement,'active');
        const arrived={...base,leg2_activity:'arrived'};
        assert.equal(tmsOperationProgress(arrived,2).movement,'done');assert.equal(tmsOperationProgress(arrived,2).arrived,'active');
        const working={...base,leg2_activity:'working'};
        assert.equal(tmsOperationProgress(working,2).arrived,'done');assert.equal(tmsOperationProgress(working,2).working,'active');
        const complete={...working,leg2_completed:true};
        assert.equal(tmsOperationProgress(complete,2).working,'done');assert.equal(tmsOperationProgress(complete,3).movement,'pending');
        assert.equal(tmsOperationStage(complete).key,'return');assert.equal(complete.actual_drop_date,undefined);assert.equal(complete.actual_load_date,undefined);
        assert.equal(tmsOperationProgress({...base,actual_load_date:'2026-12-11T10:30'},2).working,'done');
        for(const activity of ['waiting_unload','arrived','working']){
            const returning={...complete,leg3_activity:activity};
            assert.equal(tmsOperationProgress(returning,3).movement,'done');assert.equal(tmsOperationProgress(returning,3).waiting_unload,'active');
            assert.equal(tmsOperationProgress({...returning,leg3_completed:true},3).waiting_unload,'done');
        }
    }
});

async function browser(rows){
    const {Window}=await import('happy-dom'),window=new Window({url:'http://tms.local',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.Option=function(label,value){const option=window.document.createElement('option');option.textContent=label;option.value=value;return option;};
    window.document.body.innerHTML='<table><tbody><tr><td id="cell"></td></tr></tbody></table>';
    window.applyFilters=()=>{};window.workspaceFleetSuggestions=()=>[];window.workspaceFormatDateTime=()=>'';window.updateSaveStatusBadge=()=>{};
    const grid={getSourceData:()=>structuredClone(rows),getSourceDataAtRow:i=>structuredClone(rows[i]),toPhysicalRow:i=>rows.length-1-i,toVisualRow:i=>rows.length-1-i,
        getActiveEditor:()=>null,setSourceDataAtCell:changes=>changes.forEach(([i,field,value])=>rows[i][field]=value),render(){}};
    window.hotGridInstance=grid;
    window.eval(['operation-status','workspace-stations','workspace-process','workspace-activity','workspace-pending','workspace-grid'].map(read).join('\n;\n'));
    const td=window.document.getElementById('cell');
    const button=(prop)=>{window.workspaceProcessActivityRenderer(grid,td,0,0,prop);return td.querySelector('button');};
    const movement=leg=>{window.workspaceMovementRenderer(grid,td,0,0,leg===2?'_movement_delivery':'_movement_returns');return td.querySelector('select');};
    const done=leg=>{const row=rows.at(-1),key=`leg${leg}_completed`;row[key]=true;window.workspaceTrackChanges(grid,[[0,key,false,true]],'edit');};
    return {window,grid,button,movement,done,close:()=>window.happyDOM.abort(),flush:()=>new Promise(r=>setTimeout(r,0))};
}
test('Dispatch immediately synchronizes sorted Order substeps, colours pending completion and reopens saved progress consistently',async()=>{
    const rows=[{order_id:'A',mode:'EXPORT'},{order_id:'B',mode:'EXPORT',leg1_completed:true,leg2_activity:'travelling'}],env=await browser(rows);
    let reopened;
    try{
        env.button('_arrival_delivery').click();await env.flush();
        assert.equal(rows[1].leg2_activity,'arrived');assert.equal(rows[0].leg2_activity,undefined);
        assert.match(env.movement(2).selectedOptions[0].textContent,/✓ เดินทางถึงโรงงานแล้ว/);
        assert.equal(env.button('_arrival_delivery').dataset.progress,'active');
        env.button('_working_delivery').click();await env.flush();
        assert.equal(env.button('_arrival_delivery').dataset.progress,'done');assert.match(env.button('_arrival_delivery').textContent,/✓ ถึงโรงงานแล้ว/);
        assert.equal(env.button('_working_delivery').dataset.progress,'active');
        // Undo returns to arrival, then travel, without marking the Order complete.
        env.button('_working_delivery').click();await env.flush();assert.equal(rows[1].leg2_activity,'arrived');
        env.button('_arrival_delivery').click();await env.flush();assert.equal(rows[1].leg2_activity,'travelling');
        env.button('_working_delivery').click();await env.flush();env.done(2);
        assert.equal(env.button('_working_delivery').dataset.progress,'done');assert.equal(env.button('_working_delivery').disabled,true);
        assert.equal(env.movement(2).dataset.state,'done');assert.equal(env.movement(2).disabled,true);assert.equal(rows[1]._stage,'บรรจุเสร็จ · รอส่งตู้หนักเข้าท่า');
        assert.ok(rows[1].actual_load_date);assert.equal(rows[1].actual_drop_date,undefined);
        assert.equal(env.window.workspaceFieldPending('B','_arrival_delivery'),true);
        reopened=await browser(structuredClone(rows));assert.equal(reopened.button('_working_delivery').dataset.progress,'done');assert.equal(reopened.movement(2).dataset.state,'done');
        env.button('_waiting_returns').click();await env.flush();assert.equal(env.movement(3).dataset.state,'done');
        assert.equal(env.button('_waiting_returns').dataset.progress,'active');env.done(3);
        assert.equal(env.button('_waiting_returns').dataset.progress,'done');assert.equal(rows[1]._stage,'ปิดงาน');
    }finally{if(reopened)await reopened.close();await env.close();}
});

test('the modal displays completion instead of stale working status and clearing its actual time restores editable activity',async()=>{
    const env=await browser([{order_id:'B',mode:'IMPORT'}]),{window}=env,d=window.document;
    try{
        d.body.innerHTML=[1,2,3].map(n=>`<section><div><select id="modal-leg${n}-driver"></select></div><input type="datetime-local" id="modal-leg${n}-actual"></section>`).join('');
        d.getElementById('modal-leg2-actual').value='2026-12-11T10:30';
        window.workspaceLoadActivityFields({mode:'IMPORT',leg2_completed:true,actual_load_date:'2026-12-11T10:30',leg2_activity:'working'});
        const select=d.getElementById('modal-leg2-activity');assert.equal(select.disabled,true);assert.match(select.selectedOptions[0].textContent,/ลงสินค้าเสร็จแล้ว/);
        assert.equal(window.workspaceReadActivityFields().leg2_activity,'working'); // persisted activity remains a real event, never a synthetic display value
        const actual=d.getElementById('modal-leg2-actual');actual.value='';actual.dispatchEvent(new window.Event('input'));
        assert.equal(select.disabled,false);assert.equal(select.value,'working');
        actual.value='2026-12-11T11:00';actual.dispatchEvent(new window.Event('input'));
        assert.equal(select.disabled,true);assert.match(select.selectedOptions[0].textContent,/ลงสินค้าเสร็จแล้ว/);
    }finally{await env.close();}
});

test('a completion-only patch marks all affected substep cells as unsaved by Order ID',()=>{
    const ctx=vm.createContext({workspaceDirty:new Map([['B',{order_id:'B',leg2_completed:true,actual_load_date:'2026-12-11T11:00'}]])});vm.runInContext(read('workspace-pending'),ctx);
    for(const field of ['_movement_delivery','_arrival_delivery','_working_delivery'])assert.equal(ctx.workspaceFieldPending('B',field),true);
    assert.equal(ctx.workspaceFieldPending('A','_arrival_delivery'),false);assert.equal(ctx.workspaceFieldPending('B','_waiting_returns'),false);
});
