const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {analyticsPeriod}=require('../lib/vehicle-analytics'),{customerPeriod}=require('../lib/customer-analytics');
const model=require('../public/js/dashboard-model'),rules=require('../public/js/report-rules');
test('date ranges include both boundary days across months and compare an equal preceding span',()=>{
    const p=analyticsPeriod({from:'2026-11-30',to:'2026-12-02'},'2026-12-15');
    assert.equal(p.start,'2026-11-30');assert.equal(p.end,'2026-12-03');assert.equal(p.kind,'range');
    const c=customerPeriod({from:p.start,to:p.as_of},'2026-12-15');
    assert.deepEqual([c.through,c.previous_start,c.previous_as_of,c.previous_end],['2026-12-03','2026-11-27','2026-11-29','2026-11-30']);
    assert.equal(analyticsPeriod({from:'2028-02-29',to:'2028-02-29'},'2028-03-01').end,'2028-03-01');
    for(const q of [{from:'2026-12-02',to:'2026-12-01'},{from:'2026-02-29',to:'2026-03-01'},{from:'2026-12-01'},
        {from:'2026-12-01',to:'2026-12-16'},{from:['2026-12-01'],to:'2026-12-02'}])assert.throws(()=>analyticsPeriod(q,'2026-12-15'));
    const rows=['2026-11-30','2026-12-02'].map(day=>({day,vehicle_type:'TERN',trips:1,base_cents:'10000',extra_cents:'0',revenue_cents:'10000'}));
    const data=model.model(rows,p.month,p.as_of,p);assert.deepEqual(data.days,['2026-11-30','2026-12-01','2026-12-02']);assert.equal(data.series[0].trips,2);assert.equal(data.point(data.series[0],'2026-12-01','trips'),0);
});
test('dashboard shared date range drives vehicle/customer requests and detail links; monthly goals stay monthly',async()=>{
    const {Window}=await import('happy-dom');
    const w=new Window({url:'http://tms.local/dashboard.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    w.document.write(fs.readFileSync('public/dashboard.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();await new Promise(r=>setTimeout(r,10));
    w.localStorage.setItem('tms_user','{"role":"ADMIN"}');w.Option=function(text,value){const el=w.document.createElement('option');el.textContent=text;el.value=value;return el;};
    const calls=[];w.fetch=async url=>{
        const u=new URL(url,'http://tms.local'),q=Object.fromEntries(u.searchParams);calls.push(u);
        const period=analyticsPeriod(q,'2026-12-15');let result;
        if(u.pathname.endsWith('vehicle-types'))result={success:true,...period,revision:0,settings:rules.defaultSettings(),data:[{day:period.start,vehicle_type:'TERN',trips:1,base_cents:'90000',extra_cents:'0',revenue_cents:'90000'}]};
        else if(u.pathname.endsWith('customer-orders'))result={success:true,page:1,page_size:50,total:1,data:[{booking_no:'OLD&1',order_id:'ORD1',day:'2026-11-30',vehicle_type:'TERN',base_cents:'90000',extra_cents:'0',revenue_cents:'90000'}]};
        else result={success:true,...customerPeriod(q,'2026-12-15'),data:[{customer_id:'1',customer_name:'ABC',period:'current',trips:1,completed_trips:0,billed_trips:0,pending_trips:0,base_cents:'90000',extra_cents:'0',revenue_cents:'90000',pending_cents:'0',billed_cents:'0',cost_cents:'0',cost_recorded_trips:0,routes:[],vehicle_types:[]}]};
        return {status:200,ok:true,json:async()=>result};
    };
    for(const script of ['session-login','report-rules','dashboard-date','dashboard-model','dashboard-chart','dashboard-report','dashboard','customer-dashboard-model','customer-dashboard'])w.eval(fs.readFileSync('public/js/'+script+'.js','utf8'));
    w.TmsDashboard.thaiToday=()=> '2026-12-15';w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    const flush=()=>new Promise(r=>setTimeout(r,20)),d=w.document,change=id=>d.getElementById(id).dispatchEvent(new w.Event('change'));
    try{
        await flush();d.getElementById('dashboard-period-mode').value='range';change('dashboard-period-mode');await flush();
        d.getElementById('dashboard-from').value='2026-11-30';d.getElementById('dashboard-to').value='2026-12-02';change('dashboard-to');await flush();
        assert.equal(calls.at(-1).searchParams.get('from'),'2026-11-30');assert.equal(calls.at(-1).searchParams.get('to'),'2026-12-02');
        assert.equal(d.getElementById('dashboard-month').disabled,true);assert.equal(d.getElementById('dashboard-monthly-report').hidden,true);
        assert.equal(d.getElementById('kpi-average').textContent,'300.00');assert.match(d.getElementById('dashboard-basis').textContent,/3 วัน/);
        d.getElementById('dashboard-tab-customers').click();await flush();assert.equal(calls.at(-1).searchParams.get('from'),'2026-11-30');assert.match(d.getElementById('customer-period').textContent,/30\/11\/2026 – 02\/12\/2026/);
        d.querySelector('#customer-ranking button').click();await flush();assert.match(d.querySelector('#customer-orders a').href,/month=2026-11/);assert.equal(calls.at(-1).searchParams.get('to'),'2026-12-02');
        d.getElementById('customer-orders-close').click();d.getElementById('dashboard-tab-vehicles').click();await flush();
        d.getElementById('dashboard-period-mode').value='month';change('dashboard-period-mode');await flush();assert.equal(d.getElementById('dashboard-monthly-report').hidden,false);
        d.getElementById('dashboard-period-mode').value='range';d.getElementById('dashboard-from').value='2026-12-03';d.getElementById('dashboard-to').value='2026-12-02';const before=calls.length;change('dashboard-period-mode');await flush();assert.equal(calls.length,before);assert.equal(d.getElementById('dashboard-filters').checkValidity(),false);
    }finally{await w.happyDOM.abort();}
});
