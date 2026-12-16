const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync('public/js/modules/booking/'+name+'.js','utf8');
const {monitorStationSummary,monitorProgressText}=require('../public/js/modules/booking/monitor-stations');

test('Monitor reports actual completed work as 8/10 without counting a second container or planned crews',()=>{
    const orders=Array.from({length:10},(_,i)=>({order_id:String(i),mode:'EXPORT',leg1_completed:i<8,
        actual_load_date:i<5?'2026-12-10T09:00':null,leg3_plate:'PLANNED',container_2_no:i===0?'SECOND':null}));
    const summary=monitorStationSummary([...orders,orders[0]]);
    assert.equal(monitorProgressText(summary.progress.pickup),'8/10');
    assert.equal(monitorProgressText(summary.progress.delivery),'5/10');
    assert.equal(monitorProgressText(summary.progress.return),'0/10');
    assert.equal(monitorProgressText(summary.progress.completed),'0/10');
    orders[0].leg1_completed=false;
    assert.equal(monitorProgressText(monitorStationSummary(orders).progress.pickup),'7/10');
    const transfer=monitorStationSummary([{order_id:'T',mode:'TRANSFER',leg2_completed:true}]);
    assert.equal(monitorProgressText(transfer.progress.return),'—');
    assert.equal(monitorProgressText(transfer.progress.completed),'1/1');
});

async function environment(html) {
    const {Window}=await import('happy-dom');
    const window=new Window({url:'http://tms.local',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.document.write(html);window.document.close();await new Promise(resolve=>setTimeout(resolve,10));
    window.requestAnimationFrame=callback=>{callback();return 1;};
    return window;
}

test('unsaved cells follow the sorted Order, include zero/null and clear after successful save',async()=>{
    const window=await environment('<table><tbody><tr><td id="cell"></td></tr></tbody></table>');
    try{
        const patches=new Map([['B',{order_id:'B',leg1_plate:null,trans_fee:0,leg2_activity:'parked',container_2_no:''}]]);
        const ctx=vm.createContext({workspaceDirty:patches});vm.runInContext(read('workspace-pending'),ctx);
        const rows=[{order_id:'A'},{order_id:'B'}],grid={toPhysicalRow:visual=>1-visual,getSourceDataAtRow:physical=>rows[physical]};
        const td=window.document.getElementById('cell');
        for(const field of ['leg1_plate','trans_fee','_movement_delivery','_container2','order_id']){
            ctx.workspaceMarkPendingCell(grid,td,0,field);assert.equal(td.classList.contains('workspace-unsaved-cell'),true,field);
        }
        ctx.workspaceMarkPendingCell(grid,td,1,'leg1_plate');assert.equal(td.classList.contains('workspace-unsaved-cell'),false);
        assert.equal(ctx.workspaceFieldPending('B','leg3_plate'),false);
        ctx.workspaceMarkPendingCell(grid,td,0,'leg1_plate');patches.clear();ctx.workspaceMarkPendingCell(grid,td,0,'leg1_plate');
        assert.equal(td.classList.contains('workspace-unsaved-cell'),false);assert.equal(td.hasAttribute('aria-description'),false);
    }finally{await window.happyDOM.abort();}
});

test('folding Dispatch details always leaves filters, counters, the selected tab and Save accessible',async()=>{
    const html=fs.readFileSync('public/booking-manage.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');
    const window=await environment(html),d=window.document;
    try{
        window.workspaceUser={id:7};window.hotGridInstance={refreshDimensions(){}};
        d.getElementById('filter-customer').value='BFFS';
        window.eval(read('workspace-toolbar'));window.dispatchEvent(new window.Event('DOMContentLoaded'));
        const fold=d.getElementById('dispatch-fold-panel'),panel=d.getElementById('dispatch-filter-panel');
        fold.click();assert.equal(panel.hidden,true);assert.equal(fold.getAttribute('aria-expanded'),'false');
        assert.match(fold.textContent,/กางรายละเอียด/);
        for(const id of ['filter-month','filter-run-date','filter-customer','filter-booking-no','global-search','dispatch-progress-summary']){
            assert.equal(d.getElementById(id).closest('[hidden]'),null,id);
            assert.equal(panel.contains(d.getElementById(id)),false,id);
        }
        assert.equal(d.getElementById('filter-customer').value,'BFFS');
        assert.equal(d.getElementById('dispatch-primary-views').closest('[hidden]'),null);
        assert.equal(d.getElementById('btn-save-grid').closest('[hidden]'),null);
        assert.equal(d.getElementById('btn-save-grid').parentElement.id,'dispatch-save-actions');
        assert.equal(d.querySelector('.dispatch-compact-actions').lastElementChild.id,'dispatch-save-actions');
        assert.equal(d.getElementById('dispatch-save-actions').lastElementChild.id,'btn-save-grid');
        assert.equal(window.localStorage.getItem('dispatch-panel-folded-7'),'true');
        d.getElementById('dispatch-toggle-tools').click();assert.equal(panel.hidden,false);
        assert.equal(d.getElementById('dispatch-extra-tools').hidden,false);
    }finally{await window.happyDOM.abort();}
});

test('horizontal buttons and range stay synchronized with native scrolling and disable when all columns fit',async()=>{
    const window=await environment('<div><div id="container-grid-container"><div class="ht_master"><div class="wtHolder"></div></div></div></div>'),d=window.document;
    try{
        window.ResizeObserver=undefined;
        const holder=d.querySelector('.wtHolder');let width=1000;
        Object.defineProperty(holder,'scrollWidth',{get:()=>width});Object.defineProperty(holder,'clientWidth',{get:()=>400});
        window.eval(read('workspace-scroll'));window.dispatchEvent(new window.Event('DOMContentLoaded'));
        const slider=d.getElementById('dispatch-horizontal-range'),left=d.getElementById('dispatch-scroll-left'),right=d.getElementById('dispatch-scroll-right');
        assert.equal(slider.max,'600');assert.equal(left.disabled,true);assert.equal(right.disabled,false);
        right.click();assert.equal(holder.scrollLeft,240);assert.equal(slider.value,'240');
        slider.value='500';slider.dispatchEvent(new window.Event('input'));assert.equal(holder.scrollLeft,500);
        holder.scrollLeft=120;holder.dispatchEvent(new window.Event('scroll'));assert.equal(slider.value,'120');
        width=400;holder.scrollLeft=0;window.workspaceSyncHorizontal();
        assert.equal(slider.disabled,true);assert.equal(left.disabled,true);assert.equal(right.disabled,true);
        assert.equal(d.getElementById('dispatch-scroll-caption').textContent,'แสดงครบทุกคอลัมน์');
    }finally{await window.happyDOM.abort();}
});
test('saved folded details do not hide filters and opening tools reveals them in one click even when tools were previously expanded',async()=>{
    const html=fs.readFileSync('public/booking-manage.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''),window=await environment(html),d=window.document;
    try{
        window.workspaceUser={id:7};window.hotGridInstance={refreshDimensions(){}};
        window.localStorage.setItem('dispatch-panel-folded-7','true');window.localStorage.setItem('dispatch-tools-expanded','true');
        window.eval(read('workspace-toolbar'));window.dispatchEvent(new window.Event('DOMContentLoaded'));
        const toggle=d.getElementById('dispatch-toggle-tools');assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(d.getElementById('filter-month').closest('[hidden]'),null);
        toggle.click();assert.equal(d.getElementById('dispatch-filter-panel').hidden,false);assert.equal(d.getElementById('dispatch-extra-tools').hidden,false);assert.equal(toggle.getAttribute('aria-expanded'),'true');
    }finally{await window.happyDOM.abort();}
});
