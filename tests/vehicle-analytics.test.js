const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {analyticsPeriod, vehicleAnalyticsSql} = require('../lib/vehicle-analytics');
const {model, thaiToday} = require('../public/js/dashboard-model');
const reports = require('../public/js/report-rules');
const reportSettings = require('../lib/report-settings');
const sample = (extra = {}) => ({day: '2026-12-01', vehicle_type: 'หัวลาก', trips: 2, base_cents: '1000000', extra_cents: '50000', revenue_cents: '1050000', ...extra});

test('analytics bounds a month and report date without a user-selectable revenue leg', () => {
    assert.deepEqual(analyticsPeriod({month:'2026-12'},'2026-12-10'), {month:'2026-12',as_of:'2026-12-10',start:'2026-12-01',end:'2027-01-01'});
    assert.equal(analyticsPeriod({month:'2028-02'},'2028-03-01').as_of,'2028-02-29');
    for (const query of [{month:'2026-13'}, {month:'2026-00'}, {month:'2027-01'}, {month:'2026-12',as_of:'2026-12-11'}, {month:'2026-02',as_of:'2026-02-29'}, {month:'2026-12',as_of:'2026-11-01'}]) assert.throws(() => analyticsPeriod(query,'2026-12-10'));
    assert.equal(vehicleAnalyticsSql('leg1; DROP TABLE trucks'),vehicleAnalyticsSql());
});

test('daily model preserves database types, cents, weighted totals and unknown orders', () => {
    const result = model([sample(), sample({day:'2026-12-02', trips:1, base_cents:'0', extra_cents:'1', revenue_cents:'1'}),
        sample({vehicle_type:'รถของลูกค้า',trips:3}), sample({vehicle_type:null,trips:1})], '2026-12', '2026-12-10');
    assert.equal(result.series.length, 3);
    assert.equal(new Set(result.series.map(row => row.color)).size, 3);
    const tractor = result.series.find(row => row.type === 'หัวลาก');
    assert.equal(tractor.trips, 3); assert.equal(tractor.cents, 1050001);
    assert.equal(tractor.baseCents, 1000000); assert.equal(tractor.extraCents, 50001);
    assert.equal(result.point(tractor,'2026-12-02','revenue'), .01);
    assert.equal(result.series.find(row => row.type === 'ยังไม่ระบุประเภท').trips, 1);
});

test('Thai dates, leap day, zero activity and future planned orders remain distinct', () => {
    assert.equal(thaiToday(new Date('2026-12-09T18:01:00Z')), '2026-12-10');
    assert.equal(model([], '2028-02', '2028-02-29').days.length,29);
    const result = model([sample(), sample({day:'2026-12-20', trips:9})], '2026-12','2026-12-10');
    const row = result.series[0];
    assert.equal(row.trips,11); // month summary includes planned orders
    assert.equal(result.point(row,'2026-12-09','trips'),0);
    assert.equal(result.point(row,'2026-12-20','trips'),null);
    assert.equal(result.point(row,'2026-12-31','revenue'),null);
});

function api(query) {
    const calls = [], routes = {}, guards = [];
    const router = {get:(path,...handlers) => {routes[path] = handlers;},put(){}};
    const code = fs.readFileSync('routes/analytics.js','utf8');
    vm.runInNewContext(code,{require:name => name === 'express' ? {Router:()=>router} : name === '../config/db' ? {query:async(sql,values) => {calls.push({sql,values});return query(sql,values);}} : name === '../lib/session' ? {requirePermission:permission => {guards.push(permission);return () => {};}} : name === '../lib/report-settings' ? reportSettings : {analyticsPeriod,vehicleAnalyticsSql}, module:{exports:{}}, console:{error(){}}});
    return {calls, guards, handler: routes['/analytics/vehicle-types'].at(-1)};
}
function response() { return {code:200, headers:{},setHeader(k,v){this.headers[k]=v;},status(v){this.code=v;return this;},json(v){this.body=v;return this;}}; }

test('analytics API is financial-permission protected and aggregates without multiplying containers or legs', async () => {
    const env = api(async sql=>({rows:sql.includes('SELECT settings,revision')?[]:[sample()]})), res = response();
    await env.handler({query:{month:'2026-12',stage:'pickup'}},res);
    assert.deepEqual(env.guards,['dashboard','dashboard','admin']); assert.equal(res.body.success,true);
    assert.equal(res.headers['Cache-Control'],'no-store');
    assert.deepEqual(Array.from(env.calls[0].values),['2026-12-01','2027-01-01']);
    const sql = env.calls[0].sql;
    assert.match(sql,/l\.step_no = 3/); assert.match(sql,/s\.leg2_plate/);
    assert.match(sql,/COALESCE\(o\.saved_type/); assert.match(sql,/COALESCE\(f\.trans_fee, b\.trans_fee, 0\)/);
    assert.doesNotMatch(sql,/JOIN shipment_containers|JOIN shipment_stops|SELECT \*|trip_fee/);
    assert.equal(env.calls.length,2);assert.equal(res.body.revision,0);assert.equal(res.body.settings_available,true);
});

test('invalid analytics requests do not query and database failures do not look like zero revenue', async () => {
    const env = api(async()=>{throw Object.assign(Error('sensitive internal details'),{code:'ECONNREFUSED'});});
    const invalid = response(); await env.handler({query:{month:'oops'}}, invalid);
    assert.equal(invalid.code,400); assert.equal(env.calls.length,0);
    const failed = response(); await env.handler({query:{month:'2026-12'}},failed);
    assert.equal(failed.code,503); assert.equal(failed.body.success,false);
    assert.doesNotMatch(failed.body.message,/sensitive/);
});

async function dashboard() {
    const {Window} = await import('happy-dom');
    const window = new Window({url:'http://tms.local/dashboard.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.localStorage.setItem('tms_user','{"role":"ADMIN"}');
    window.Option = function(text,value) {const option=window.document.createElement('option');option.textContent=text;option.value=value;return option;};
    const html = fs.readFileSync('public/dashboard.html','utf8');
    window.document.write(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'')); window.document.close();
    await new Promise(resolve=>setTimeout(resolve,10));
    const calls = []; let failureStatus = 0;
    window.fetch = async (url,options) => { calls.push({url:String(url),options}); return {status:failureStatus||200,ok:!failureStatus, json:async()=>failureStatus ? {success:false,message:failureStatus===403?'ไม่มีสิทธิ์ใช้งานส่วนนี้':'เชื่อมต่อไม่ได้'} : {success:true,month:'2026-12',as_of:'2026-12-09',revision:0,settings:reports.defaultSettings(),data:[sample(),sample({day:'2026-12-09',vehicle_type:'6W',trips:1,base_cents:'200000',extra_cents:'0',revenue_cents:'200000'}),sample({day:'2026-12-20',trips:99})]}}; };
    for (const script of ['session-login','report-rules','dashboard-date','dashboard-model','dashboard-chart','dashboard-report','dashboard']) window.eval(fs.readFileSync('public/js/'+script+'.js','utf8'));
    window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
    await new Promise(resolve=>setTimeout(resolve,20));
    return {window,calls,fail:(status=503)=>{failureStatus=status;},close:()=>window.happyDOM.abort(),flush:()=>new Promise(resolve=>setTimeout(resolve,20))};
}

test('dashboard renders data, switches metrics and filters actual vehicle types without another query', async () => {
    const env = await dashboard(), d = env.window.document;
    try {
        assert.equal(d.getElementById('dashboard-content').hidden,false);
        assert.equal(d.getElementById('kpi-trips').textContent,'3');
        assert.equal(d.getElementById('kpi-average').textContent,'1,388.89'); // 12,500 / 9 calendar days, not / 3 trips
        assert.equal(d.getElementById('dashboard-stage'),null);
        assert.equal(d.querySelectorAll('#dashboard-summary tr').length,2);
        assert.ok(d.querySelector('#dashboard-chart svg'));
        d.querySelector('[data-metric="revenue"]').click();
        assert.match(d.getElementById('chart-heading').textContent,/รายได้รายวัน/);
        assert.match(d.querySelector('#dashboard-chart title').textContent,/รายได้/);
        const filter = d.getElementById('dashboard-type'); filter.value='6W'; filter.dispatchEvent(new env.window.Event('change'));
        assert.equal(d.getElementById('kpi-trips').textContent,'1');
        assert.equal(d.getElementById('kpi-revenue').textContent,'2,000.00');
        assert.equal(d.getElementById('report-month-total').textContent,'12,500.00'); // report keeps all types
        assert.equal(env.calls.length,1);
        d.querySelector('#dashboard-legend button').click();
        assert.equal(d.querySelector('#dashboard-chart svg'),null);
        assert.equal(d.getElementById('kpi-trips').textContent,'1'); // legend only affects graph
        assert.equal(d.querySelectorAll('#dashboard-daily tbody tr').length,31);
    } finally {await env.close();}
});

test('expired dashboard session provides a login link and reloads the selected period after sign-in',async()=>{
    const env=await dashboard(),d=env.window.document;
    try{
        assert.ok(fs.readFileSync('public/dashboard.html','utf8').indexOf('/js/session-login.js')<fs.readFileSync('public/dashboard.html','utf8').indexOf('/js/dashboard.js'));
        const month=d.getElementById('dashboard-month').value,date=d.getElementById('dashboard-date').value;
        env.fail(401);d.getElementById('dashboard-load').click();await env.flush();
        assert.equal(d.getElementById('dashboard-content').hidden,true);
        assert.match(d.getElementById('dashboard-status').textContent,/เข้าสู่ระบบอีกครั้ง/);
        const link=d.querySelector('#tms-login-recovery a');assert.equal(link.getAttribute('href'),'/login.html?reauth=1');assert.equal(link.target,'_blank');
        assert.equal(d.getElementById('dashboard-load').disabled,false);assert.equal(env.calls.length,2);
        assert.equal(env.calls[1].options.credentials,'same-origin');assert.equal(env.calls[1].options.cache,'no-store');
        env.fail(0);d.getElementById('dashboard-load').click();await env.flush();
        assert.equal(d.getElementById('tms-login-recovery'),null);assert.equal(d.getElementById('dashboard-content').hidden,false);
        assert.equal(d.getElementById('dashboard-month').value,month);assert.equal(d.getElementById('dashboard-date').value,date);
        assert.equal(d.getElementById('kpi-trips').textContent,'3');assert.equal(env.calls.length,3);
    }finally{await env.close();}
});

test('dashboard access denial stays distinct from an expired session and exposes no stale figures',async()=>{
    const env=await dashboard(),d=env.window.document;
    try{
        env.fail(403);d.getElementById('dashboard-load').click();await env.flush();
        assert.equal(d.getElementById('dashboard-content').hidden,true);assert.equal(d.getElementById('tms-login-recovery'),null);
        assert.match(d.getElementById('dashboard-status').textContent,/ไม่มีสิทธิ์/);assert.equal(env.calls.length,2);
    }finally{await env.close();}
});

test('report date changes locally; failed refresh hides stale financial figures and reports failure', async () => {
    const env = await dashboard(), d = env.window.document;
    try {
        const date = d.getElementById('dashboard-date'); date.value='2026-12-05'; date.dispatchEvent(new env.window.Event('change')); await env.flush();
        assert.equal(env.calls.length,1);
        assert.equal(d.getElementById('kpi-average').textContent,'2,100.00'); // Dec 9 revenue is outside the selected Dec 5 date
        assert.match(d.getElementById('dashboard-basis').textContent,/5 วัน/);
        env.fail(); d.getElementById('dashboard-load').click(); await env.flush();
        assert.equal(d.getElementById('dashboard-content').hidden,true);
        assert.match(d.getElementById('dashboard-status').textContent,/เชื่อมต่อไม่ได้/);
        assert.equal(d.getElementById('dashboard-load').disabled,false);
    } finally {await env.close();}
});
