const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const model=require('../lib/monitor-billing');
const period=model.monitorPeriod({year:'2026',month:'12'});
const order=(id,extra={})=>({order_id:id,booking_no:'BK&01',run_date:'2026-12-09',mode:'EXPORT',customer_name:'BFFS',job_name:'สินค้า',
    operation:{leg3_completed:true},container_numbers:['ตู้1','ตู้2'],...extra});
const response=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(v){this.code=v;return this;},json(v){this.body=v;return this;}});

test('closed Booking requires all unique Orders completed and retains partial invoice counts',()=>{
    const rows=Array.from({length:15},(_,i)=>order('ORD'+i,{operation:{leg3_completed:i<8},iv_no:i<3?'IV1':null}));
    assert.equal(model.closedBookings([...rows,rows[0]],period).length,0);
    for(let i=0;i<14;i++)rows[i].operation.leg3_completed=true;
    assert.equal(model.closedBookings(rows,period).length,0);
    rows[14].operation.leg3_completed=true;
    const [b]=model.closedBookings([...rows,rows[0]],period);
    assert.deepEqual([b.total,b.completed,b.pending,b.billed],[15,15,12,3]);
    assert.equal(b.orders.length,15);
    rows[0].operation.leg3_completed=false;
    assert.equal(model.closedBookings(rows,period).length,0);
    assert.deepEqual(model.closedBookings([],period),[]);
});
test('closed list carries only earlier completed unbilled jobs and honors actual mode completion rules',()=>{
    const rows=[order('old',{booking_no:'OLD',run_date:'2026-11-30',iv_no:' รอออก IV '}),
        order('paid',{booking_no:'PAID',run_date:'2026-11-30',iv_no:'IV1'}),
        order('future',{booking_no:'FUTURE',run_date:'2027-01-01'}),
        order('planned',{booking_no:'PLANNED',operation:{leg3_completed:false,leg3_plate:'C',overall_status:'ปิดงาน'}}),
        order('transfer',{booking_no:'TRANSFER',mode:'TRANSFER',operation:{leg2_completed:true}}),
        order('im',{booking_no:'IM',mode:'IMPORT',operation:{leg2_completed:true,leg3_completed:false}}),
        order('old-done',{booking_no:'OLD-PARTIAL',run_date:'2026-11-01'}),
        order('old-not-done',{booking_no:'OLD-PARTIAL',run_date:'2026-11-01',operation:{leg3_completed:false}}),
        order('null',{booking_no:'NULL',iv_no:' NULL '}),order('cancel',{booking_no:'CANCEL',iv_no:'IV1',billing_status:'ยกเลิก'})];
    const data=model.closedBookings(rows,period);
    assert.deepEqual(data.map(b=>b.booking_no),['OLD','TRANSFER','NULL','CANCEL']);assert.equal(data[0].carryover,true);
    assert.equal(model.hasInvoice({iv_no:' IV1 '}),true);assert.equal(model.hasInvoice({iv_no:0}),false);
    for(const query of [{year:'2026',month:'13'},{year:'2026 OR true',month:'12'},{year:'2026',month:'1.5'}])assert.throws(()=>model.monitorPeriod(query));
    assert.equal(period.end,'2027-01-01');
});
test('closed API validates periods, uses bound SQL and reports failures without exposing database details',async()=>{
    const routes={},calls=[],grants=[];let fail=false;
    vm.runInNewContext(fs.readFileSync('routes/monitor-billing.js','utf8'),{module:{exports:{}},require:name=>
        name==='express'?{Router:()=>({get:(path,...handlers)=>routes[path]=handlers})}:name==='../lib/session'?{requireAnyPermission:p=>{grants.push(Array.from(p));return ()=>{};}}:
        name==='../config/db'?{query:async(sql,args)=>{calls.push({sql,args});if(fail)throw Error('private URL');return {rows:[order('A')]};}}:model});
    assert.deepEqual(grants,[['monitor','billing']]);const handler=routes['/monitor/closed-bookings'].at(-1);
    const invalid=response();await handler({query:{year:'2026',month:'13'}},invalid);assert.equal(invalid.code,400);assert.equal(calls.length,0);
    const ok=response();await handler({query:{year:'2026',month:'12'}},ok);assert.equal(ok.body.data.length,1);assert.equal(ok.headers['Cache-Control'],'no-store');
    assert.deepEqual(Array.from(calls[0].args),['2026-12-01','2027-01-01']);
    fail=true;const bad=response();await handler({query:{year:'2026',month:'12'}},bad);assert.equal(bad.code,503);assert.equal(bad.body.success,false);assert.doesNotMatch(bad.body.message,/private/);
});
test('billing-only signed sessions may read closed jobs without receiving monitor permission',async()=>{
    let permissions={billing:true,monitor:false};
    const pool={query:async()=>({rows:[{id:1,status:'ACTIVE',password_hash:'hash',role_name:'Staff',permissions}]})};
    const context={require:name=>name==='crypto'?crypto:pool,process:{env:{TMS_SESSION_SECRET:'fixture'}},Buffer,module:{exports:{}},Date};
    vm.runInNewContext(fs.readFileSync('lib/session.js','utf8'),context);const auth=context.module.exports;let cookie;
    auth.setSessionCookie({headers:{}},{setHeader:(k,v)=>cookie=v},{id:1},'hash');const req={headers:{cookie:cookie.split(';')[0]}};
    let passed=false;await auth.requireAnyPermission(['monitor','billing'])(req,response(),()=>passed=true);assert.equal(passed,true);
    const denied=response();await auth.requirePermission('monitor')(req,denied,()=>{});assert.equal(denied.code,403);
    permissions={};const revoked=response();await auth.requireAnyPermission(['monitor','billing'])(req,revoked,()=>{});assert.equal(revoked.code,403);
    const unsigned=response();await auth.requireAnyPermission(['monitor','billing'])({headers:{}},unsigned,()=>{});assert.equal(unsigned.code,401);
});

async function page(permissions={billing:true,monitor:false}){
    const {Window}=await import('happy-dom');
    const w=new Window({url:'http://tms.local/booking-monitor.html?view=billing',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    w.document.write(fs.readFileSync('public/booking-monitor.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();
    await new Promise(r=>setTimeout(r,10));w.localStorage.setItem('tms_user',JSON.stringify({role:'Staff',permissions}));
    const calls=[];let fail=false;
    w.fetch=async url=>{calls.push(String(url));return {status:fail?503:200,ok:!fail,json:async()=>fail?{success:false,message:'โหลดไม่สำเร็จ'}:{success:true,data:model.closedBookings([order('A'),order('B',{booking_no:'OLD',run_date:'2026-11-30'})],period)}};};
    w.eval(fs.readFileSync('public/js/session-login.js','utf8'));w.eval(fs.readFileSync('public/js/modules/booking/monitor-billing.js','utf8'));
    const inline=[...fs.readFileSync('public/booking-monitor.html','utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('let rawShipments'))[1];
    w.eval(inline);w.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,20));
    return {w,d:w.document,calls,fail:()=>fail=true,close:()=>w.happyDOM.abort()};
}
test('billing-only Monitor loads only its protected list, filters and opens the correct Booking month',async()=>{
    const {w,d,calls,close}=await page();try{
        assert.equal(calls.length,1);assert.match(calls[0],/\/api\/monitor\/closed-bookings/);
        assert.equal(d.getElementById('btn-scope-active').hidden,true);assert.equal(d.getElementById('monitor-kpis').hidden,true);
        assert.equal(d.getElementById('monitor-operational-table').hidden,true);assert.equal(d.querySelectorAll('#monitor-billing-body tr').length,2);
        const links=d.querySelectorAll('#monitor-billing-body a');assert.match(links[0].href,/booking=BK%2601&month=2026-12/);assert.match(links[1].href,/month=2026-11/);
        d.getElementById('filter-search').value='OLD';w.eval('renderTable()');assert.equal(d.querySelectorAll('#monitor-billing-body tr').length,1);
        w.eval("setViewScope('all')");await new Promise(r=>setTimeout(r,20));assert.ok(calls.every(url=>url.includes('/monitor/closed-bookings')));
        w.eval('clearFilters()');assert.equal(d.getElementById('filter-search').value,'');
    }finally{await close();}
});
test('failed closed-list refresh clears stale links; monitor-only view does not offer billing actions',async()=>{
    const env=await page({monitor:true,billing:false});try{
        assert.equal(env.d.querySelectorAll('#monitor-billing-body a').length,0);
        env.fail();await env.w.eval('loadMonitorData()');assert.match(env.d.getElementById('monitor-billing-summary').textContent,/โหลดไม่สำเร็จ/);
        assert.equal(env.d.querySelectorAll('#monitor-billing-body tr').length,1);
        assert.doesNotMatch(env.d.getElementById('monitor-billing-body').textContent,/BK&01/);
    }finally{await env.close();}
});
