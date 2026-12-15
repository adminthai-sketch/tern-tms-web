const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const sql=require('../lib/customer-analytics'),report=require('../public/js/customer-dashboard-model');
const sample=extra=>({customer_id:'1',customer_name:'BFFS',billing_name:'บริษัท ทดสอบ',period:'current',trips:2,completed_trips:2,billed_trips:1,pending_trips:1,
    base_cents:'1000000',extra_cents:'50000',revenue_cents:'1050000',billed_cents:'500000',pending_cents:'550000',cost_cents:'400000',cost_recorded_trips:1,routes:[{origin:'ท่า A',factory:'โรงงาน B',destination:'ท่า C',trips:2}],vehicle_types:[{vehicle_type:'TERN',trips:2}],...extra});
test('customer comparison clamps previous month days and keeps Thai calendar bounds inclusive',()=>{
    const leap=sql.customerPeriod({month:'2028-03',as_of:'2028-03-31'},'2028-03-31');
    assert.equal(leap.previous_as_of,'2028-02-29');assert.equal(leap.previous_end,'2028-03-01');assert.equal(leap.through,'2028-04-01');
    assert.equal(sql.customerPeriod({month:'2027-01',as_of:'2027-01-15'},'2027-01-15').previous_as_of,'2026-12-15');
    assert.throws(()=>sql.customerPeriod({month:'2026-12',as_of:'2026-12-16'},'2026-12-15'));
    assert.equal(sql.customerKey('unassigned'),null);assert.equal(sql.customerKey('12'),'12');assert.equal(sql.customerPage('2'),2);
    for(const value of ['',undefined,'1 OR true','-1','0'])assert.throws(()=>sql.customerKey(value));
    for(const value of ['0','-2','1.2','NaN'])assert.throws(()=>sql.customerPage(value));
});
test('customer totals preserve identities, recorded zero, cents and previous-only customers',()=>{
    const data=report.model([sample(),sample({period:'previous',revenue_cents:'800000',trips:1}),sample({customer_id:'2',trips:1,revenue_cents:'200000'}),sample({customer_id:null,trips:1,revenue_cents:'0'}),sample({customer_id:'3',period:'previous',trips:1})]);
    assert.equal(data.customers.length,4);assert.equal(data.total.revenue_cents,1250000);assert.equal(data.total.trips,4);
    assert.equal(data.customers.find(row=>row.key==='3').current.trips,0);
    assert.equal(report.growth(1050000,800000),31.25);assert.equal(report.growth(1,0),null);assert.equal(report.growth(0,100),-100);
    assert.throws(()=>report.model([sample({revenue_cents:'9007199254740992'})]),/ขอบเขต/);
});
function api(){
    const routes={},calls=[],permissions=[];let fails=false;
    const router={get:(path,...handlers)=>routes[path]=handlers};
    const context={module:{exports:{}},console:{error(){}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?{query:async(text,values)=>{calls.push({text,values});if(fails)throw Object.assign(Error('private DB details'),{code:'ECONNREFUSED'});return {rows:[{total:51}]};}}:name==='../lib/session'?{requirePermission:p=>{permissions.push(p);return ()=>{};}}:sql};
    vm.runInNewContext(fs.readFileSync('routes/customer-analytics.js','utf8'),context);
    return {routes,calls,permissions,fail:()=>fails=true};
}
const response=()=>({code:200,headers:{},setHeader(key,value){this.headers[key]=value;},status(value){this.code=value;return this;},json(value){this.body=value;return this;}});
test('customer endpoints require dashboard permission, bind filters, paginate and fail honestly',async()=>{
    const env=api();assert.deepEqual(env.permissions,['dashboard','dashboard']);
    const bad=response();await env.routes['/analytics/customer-orders'].at(-1)({query:{month:'2026-11',customer_id:'1 OR true'}},bad);assert.equal(bad.code,400);assert.equal(env.calls.length,0);
    const res=response();await env.routes['/analytics/customer-orders'].at(-1)({query:{month:'2026-11',as_of:'2026-11-15',customer_id:'12',page:'2'}},res);
    assert.equal(res.body.success,true);assert.equal(res.body.total,51);assert.equal(res.body.page_size,50);assert.equal(res.headers['Cache-Control'],'no-store');
    assert.deepEqual(Array.from(env.calls[0].values),['2026-11-01','2026-11-16','2026-10-01','2026-10-16','12',50]);
    assert.match(env.calls[0].text,/IS NOT DISTINCT FROM \$5::text/);assert.doesNotMatch(env.calls[0].text,/JOIN shipment_containers|JOIN shipment_stops/);
    const ok=response();await env.routes['/analytics/customers'].at(-1)({query:{month:'2026-11'}},ok);assert.equal(ok.body.success,true);
    env.fail();const failed=response();await env.routes['/analytics/customers'].at(-1)({query:{month:'2026-11'}},failed);assert.equal(failed.code,503);assert.equal(failed.body.success,false);assert.doesNotMatch(failed.body.message,/private/);
});

async function page(){
    const {Window}=await import('happy-dom');
    const window=new Window({url:'http://tms.local/dashboard.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.localStorage.setItem('tms_user','{"role":"ADMIN"}');window.Option=function(text,value){const el=window.document.createElement('option');el.textContent=text;el.value=value;return el;};
    window.document.write(fs.readFileSync('public/dashboard.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();await new Promise(r=>setTimeout(r,10));
    const calls=[];let status=200;const rules=require('../public/js/report-rules');
    const rows=[sample(),sample({period:'previous',trips:1,revenue_cents:'800000'}),sample({customer_id:'2',trips:1,completed_trips:0,billed_trips:0,pending_trips:0,base_cents:'200000',extra_cents:'0',revenue_cents:'200000',pending_cents:'0',billed_cents:'0',cost_cents:'0',cost_recorded_trips:0}),sample({customer_id:null,customer_name:'ยังไม่ระบุลูกค้า',trips:1,completed_trips:0,billed_trips:0,pending_trips:0,base_cents:'0',extra_cents:'0',revenue_cents:'0',pending_cents:'0',billed_cents:'0',cost_cents:'0',cost_recorded_trips:0})];
    window.fetch=async(url,options)=>{
        calls.push({url:String(url),options});const u=new URL(url,'http://tms.local');let result;
        if(u.pathname==='/api/analytics/customers')result={success:true,...sql.customerPeriod(Object.fromEntries(u.searchParams),'2026-12-15'),data:rows};
        else if(u.pathname==='/api/analytics/customer-orders')result={success:true,page:Number(u.searchParams.get('page')),page_size:50,total:51,data:[{order_id:'ORDER1',booking_no:'BK&01',day:'2026-12-09',origin:'ท่า A',factory:'โรงงาน B',destination:'ท่า C',vehicle_type:'TERN',base_cents:'1000000',extra_cents:'50000',revenue_cents:'1050000',completed:true,billed:true,iv_no:'IV1',ar_no:'AR1'}]};
        else result={success:true,month:'2026-12',as_of:'2026-12-15',revision:0,settings:rules.defaultSettings(),data:[]};
        return {status,ok:status===200,json:async()=>status===200?result:{success:false,message:status===403?'ไม่มีสิทธิ์':'เชื่อมต่อไม่ได้'}};
    };
    for(const script of ['session-login','report-rules','dashboard-model','dashboard-chart','dashboard-report','dashboard','customer-dashboard-model','customer-dashboard'])window.eval(fs.readFileSync('public/js/'+script+'.js','utf8'));
    window.TmsDashboard.thaiToday=()=> '2026-12-15';window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
    const flush=()=>new Promise(r=>setTimeout(r,25));await flush();
    return {window,d:window.document,calls,rows,flush,fail:value=>status=value,close:()=>window.happyDOM.abort()};
}
test('customer tab loads lazily, displays weighted totals, distinct identities and filters locally',async()=>{
    const env=await page(),d=env.d;
    try{
        assert.equal(env.calls.length,1);d.getElementById('dashboard-tab-customers').click();await env.flush();
        assert.equal(d.getElementById('dashboard-vehicles').hidden,true);assert.equal(d.getElementById('customer-content').hidden,false);
        assert.equal(d.getElementById('customer-kpi-count').textContent,'3');assert.equal(d.getElementById('customer-kpi-trips').textContent,'4 เที่ยว · จบ 2 · กำลังทำ 2');
        assert.equal(d.getElementById('customer-kpi-revenue').textContent,'12,500.00');assert.equal(d.getElementById('customer-kpi-average').textContent,'3,125.00');
        assert.equal(d.querySelectorAll('#customer-summary tr').length,3);assert.equal(d.getElementById('customer-filter').options.length,4);
        assert.match(d.querySelector('#customer-summary tr').textContent,/31.3%/);assert.match(d.getElementById('customer-period').textContent,/01\/11\/2026 – 15\/11\/2026/);
        d.getElementById('customer-filter').value='1';d.getElementById('customer-filter').dispatchEvent(new env.window.Event('change'));
        assert.equal(d.querySelectorAll('#customer-summary tr').length,1);assert.equal(d.getElementById('customer-kpi-revenue').textContent,'10,500.00');assert.match(d.getElementById('customer-summary').textContent,/84.0%/);assert.equal(env.calls.length,2);
        d.getElementById('customer-sort').value='pending_cents';d.getElementById('customer-sort').dispatchEvent(new env.window.Event('change'));assert.equal(env.calls.length,2);
    }finally{await env.close();}
});
test('customer details bind the selected ID, encode Booking links and paginate; failed refresh hides stale totals',async()=>{
    const env=await page(),d=env.d;
    try{
        d.getElementById('dashboard-tab-customers').click();await env.flush();d.querySelector('#customer-ranking button').click();await env.flush();
        assert.equal(d.getElementById('customer-orders-dialog').open,true);assert.match(env.calls.at(-1).url,/customer_id=1/);assert.match(d.querySelector('#customer-orders a').href,/select=BK%2601/);
        assert.equal(d.getElementById('customer-orders-next').disabled,false);d.getElementById('customer-orders-next').click();await env.flush();assert.match(env.calls.at(-1).url,/page=2/);assert.equal(d.getElementById('customer-orders-next').disabled,true);
        d.getElementById('customer-orders-close').click();assert.equal(d.getElementById('customer-orders-dialog').open,false);
        env.fail(401);d.getElementById('customer-reload').click();await env.flush();assert.equal(d.getElementById('customer-content').hidden,true);assert.ok(d.querySelector('#tms-login-recovery a'));
        env.fail(200);d.getElementById('customer-reload').click();await env.flush();assert.equal(d.getElementById('customer-content').hidden,false);assert.equal(d.getElementById('tms-login-recovery'),null);
        env.fail(503);d.getElementById('customer-reload').click();await env.flush();assert.equal(d.getElementById('customer-content').hidden,true);assert.match(d.getElementById('customer-status').textContent,/เชื่อมต่อไม่ได้/);
    }finally{await env.close();}
});
test('customer date changes fetch matching periods and user text stays plain text',async()=>{
    const env=await page(),d=env.d;
    try{
        env.rows[0].customer_name='<img src=x onerror=alert(1)>';d.getElementById('dashboard-tab-customers').click();await env.flush();
        assert.equal(d.querySelector('#customer-summary img'),null);assert.match(d.getElementById('customer-summary').textContent,/<img/);
        d.getElementById('dashboard-date').value='2026-12-10';d.getElementById('dashboard-date').dispatchEvent(new env.window.Event('change'));await env.flush();
        assert.match(env.calls.at(-1).url,/as_of=2026-12-10/);assert.match(d.getElementById('customer-period').textContent,/10\/11\/2026/);
        const before=env.calls.length;d.getElementById('dashboard-load').click();await env.flush();assert.equal(env.calls.length,before+1);assert.match(env.calls.at(-1).url,/\/analytics\/customers/);
        d.getElementById('dashboard-tab-vehicles').click();await env.flush();assert.equal(d.getElementById('dashboard-vehicles').hidden,false);assert.match(env.calls.at(-1).url,/vehicle-types/);
    }finally{await env.close();}
});
