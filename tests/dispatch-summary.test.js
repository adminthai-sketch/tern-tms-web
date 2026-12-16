const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const summary=require('../public/js/modules/booking/dispatch-summary');
const orders=()=>Array.from({length:10},(_,i)=>({order_id:'A'+i,booking_no:'BK-A',mode:'EXPORT',run_date:'2026-12-16',customer_name:'ABC',leg1_completed:true,leg3_completed:i<8,
    container_1_no:'CONT'+i,container_2_no:i===0?'SECOND':''})).concat([{order_id:'B1',booking_no:'BK-B',mode:'IMPORT',run_date:'2026-12-17',customer_name:'XYZ',leg3_completed:true}]);
test('Booking completion requires every Order, and duplicate rows or second containers never inflate totals',()=>{
    const rows=orders();assert.deepEqual(summary.summarize([...rows,rows[0]]),{bookings:{total:2,completed:1,pending:1},trips:{total:11,completed:9,pending:2}});
    const partial=summary.summarize(rows,[rows[0]]);assert.deepEqual(partial,{bookings:{total:1,completed:0,pending:1},trips:{total:1,completed:1,pending:0}});
    rows[8].leg3_completed=rows[9].leg3_completed=true;assert.equal(summary.summarize(rows).bookings.completed,2);
    rows[0].leg3_completed=false;assert.equal(summary.summarize(rows).bookings.completed,1);
    assert.deepEqual(summary.summarize(rows,[]),{bookings:{total:0,completed:0,pending:0},trips:{total:0,completed:0,pending:0}});
});
test('summary and row checkmark use the existing last-station rules without treating pickup or arrival as job completion',()=>{
    for(const mode of ['EXPORT','IMPORT']){
        assert.equal(summary.complete({mode,leg1_completed:true,leg2_completed:true,leg3_activity:'waiting_unload'}),false);
        assert.equal(summary.complete({mode,leg3_completed:'true'}),true);
        assert.equal(summary.complete({mode,actual_return_date:'2026-12-16T12:00'}),true);
    }
    assert.equal(summary.complete({mode:'TRANSFER',leg2_completed:true}),true);
    assert.equal(summary.complete({job_type:'DOMESTIC',leg2_completed:true}),true);
});
test('live counters follow multiple header filters and current Order patches while retaining the full Booking denominator',async()=>{
    const {Window}=await import('happy-dom'),w=new Window({url:'http://tms.local/booking-manage.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
    try{
        w.document.body.innerHTML='<div id="dispatch-progress-summary"></div>'+['filter-run-date','filter-customer','filter-booking-no','global-search'].map(id=>`<input id="${id}">`).join('');
        w.rawShipmentList=orders();w.workspaceDirty=new Map();
        w.eval(['operation-status','multi-filters','dispatch-summary','workspace-summary'].map(name=>fs.readFileSync('public/js/modules/booking/'+name+'.js','utf8')).join('\n;\n'));
        const d=w.document,host=d.getElementById('dispatch-progress-summary'),counts=()=>JSON.parse(host.dataset.summary);
        w.workspaceUpdateProgress();assert.equal(counts().bookings.completed,1);assert.equal(counts().trips.total,11);
        d.getElementById('filter-customer').value='ABC';w.workspaceUpdateProgress();assert.equal(counts().trips.total,10);assert.equal(counts().bookings.pending,1);
        d.getElementById('global-search').value='SECOND';w.workspaceUpdateProgress();assert.equal(counts().trips.total,1);assert.equal(counts().bookings.completed,0);
        d.getElementById('global-search').value='';w.workspaceDirty.set('A8',{order_id:'A8',leg3_completed:true});w.workspaceDirty.set('A9',{order_id:'A9',leg3_completed:true});w.workspaceUpdateProgress();
        assert.equal(counts().bookings.completed,1);assert.equal(counts().trips.completed,10);assert.equal(w.rawShipmentList[8].leg3_completed,false);
        d.getElementById('filter-customer').value='["ABC","XYZ"]';w.workspaceUpdateProgress();assert.equal(counts().bookings.completed,2);
        const button=d.createElement('button');button.innerHTML='<i class="fa-solid fa-truck-fast"></i> จัดรถ';w.workspaceMarkCompletedTrip(button,{mode:'EXPORT',leg3_completed:true});
        assert.equal(button.querySelector('.dispatch-trip-complete').textContent,'✓');assert.match(button.getAttribute('aria-label'),/เสร็จงาน/);
        const pending=d.createElement('button');pending.innerHTML='<i></i> จัดรถ';w.workspaceMarkCompletedTrip(pending,{mode:'EXPORT',leg1_completed:true});assert.equal(pending.querySelector('.dispatch-trip-complete'),null);
    }finally{await w.happyDOM.abort();}
});
