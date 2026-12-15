const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('../public/js/report-rules'),{customerPeriod}=require('../lib/customer-analytics');
async function setup({empty=false,delayVehicles=false}={}){
    const {Window}=await import('happy-dom'),window=new Window({url:'http://tms.local/dashboard.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.localStorage.setItem('tms_user','{"role":"ADMIN"}');window.Option=function(text,value){const option=window.document.createElement('option');option.textContent=text;option.value=value;return option;};
    window.document.write(fs.readFileSync('public/dashboard.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();await new Promise(r=>setTimeout(r,10));
    const settings=R.defaultSettings();settings.target=30000000;settings.groups.find(g=>g.id==='tern').target=6000000;
    const calls=[];let release;const delayed=new Promise(r=>release=r);
    window.fetch=async(url)=>{
        calls.push(String(url));const u=new URL(url,'http://tms.local'),month=u.searchParams.get('month'),asOf=u.searchParams.get('as_of'),latest=month==='2026-12'?'2026-12-14':'2026-11-29';
        if(u.pathname==='/api/analytics/customers')return {ok:true,status:200,json:async()=>({success:true,...customerPeriod({month,as_of:asOf},'2026-12-15'),data:empty?[]:[{customer_id:'1',customer_name:'ลูกค้าทดสอบ',billing_name:'บริษัททดสอบ',period:'current',trips:1,completed_trips:1,pending_trips:1,revenue_cents:'100000',pending_cents:'100000',latest_day:latest}]})};
        if(delayVehicles)await delayed;
        return {ok:true,status:200,json:async()=>({success:true,month,as_of:asOf,revision:1,settings,data:empty?[]:[{day:latest,vehicle_type:'TERN',mode:'EXPORT',job_type:'CONTAINER',trips:1,base_cents:'214926400',extra_cents:'0',revenue_cents:'214926400'},
            {day:latest,vehicle_type:'SUB-RS',mode:'EXPORT',job_type:'CONTAINER',trips:1,base_cents:'542099100',extra_cents:'0',revenue_cents:'542099100'},
            {day:month+'-20',vehicle_type:'TERN',mode:'EXPORT',job_type:'CONTAINER',trips:1,base_cents:'999999',extra_cents:'0',revenue_cents:'999999'}]})};
    };
    for(const script of ['session-login','report-rules','dashboard-date','dashboard-model','dashboard-chart','dashboard-report','dashboard','customer-dashboard-model','customer-dashboard'])window.eval(fs.readFileSync('public/js/'+script+'.js','utf8'));
    window.TmsDashboard.thaiToday=()=> '2026-12-15';window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
    const flush=()=>new Promise(r=>setTimeout(r,30));await flush();return {window,d:window.document,calls,release,flush,close:()=>window.happyDOM.abort()};
}
test('dashboard opens at the latest recorded date, ignores future plans and reproduces the old report pace',async()=>{
    const env=await setup(),d=env.d;
    try{
        assert.equal(d.getElementById('dashboard-date').value,'2026-12-14');assert.match(d.getElementById('dashboard-date-hint').textContent,/14\/12\/2026/);
        const text=d.getElementById('dashboard-report-text').value;
        for(const value of ['🎯 เป้า TERN 6M | 🏃‍♂️ ลุยมา 14 วัน','3,850,736 บ.','226,514 บ./วัน','153,519 บ./วัน','67.77%','35.82%','64.18%','28.39%','ถึง 20% แล้ว','🎯 เป้า รายได้รวม 30M','22,429,745 บ.','1,319,397 บ./วัน','540,733 บ./วัน','40.98%','25.23%','74.77%'])assert.ok(text.includes(value),value);
        assert.match(d.getElementById('report-goals').textContent,/เหลือ 17 วัน/);assert.match(d.getElementById('report-goals').textContent,/สูตรรายงานเดิม/);assert.equal(env.calls.length,1);
        assert.equal(d.getElementById('kpi-revenue').textContent,'7,570,255.00');
    }finally{await env.close();}
});
test('manual report dates survive refreshes and changing the month chooses its latest record again',async()=>{
    const env=await setup(),d=env.d;
    try{
        const date=d.getElementById('dashboard-date');date.value='2026-12-10';date.dispatchEvent(new env.window.Event('change'));await env.flush();
        assert.equal(date.value,'2026-12-10');assert.match(d.getElementById('dashboard-date-hint').textContent,/เลือกเอง/);assert.equal(d.getElementById('kpi-trips').textContent,'0');
        d.getElementById('dashboard-load').click();await env.flush();assert.equal(date.value,'2026-12-10');assert.match(d.getElementById('report-range').textContent,/10\/12\/2026/);
        d.getElementById('dashboard-month').value='2026-11';d.getElementById('dashboard-month').dispatchEvent(new env.window.Event('change'));await env.flush();
        assert.equal(date.value,'2026-11-29');assert.match(d.getElementById('report-range').textContent,/29\/11\/2026/);
    }finally{await env.close();}
});
test('empty months retain a valid selectable date without inventing a latest job date',async()=>{
    const env=await setup({empty:true});try{assert.equal(env.d.getElementById('dashboard-date').value,'2026-12-15');assert.match(env.d.getElementById('dashboard-date-hint').textContent,/ยังไม่มีเที่ยว/);assert.equal(env.d.getElementById('dashboard-content').hidden,false);}finally{await env.close();}
});
test('customer tab resolves the latest date independently and reloads the matching previous comparison while fleet loading is pending',async()=>{
    const env=await setup({delayVehicles:true}),d=env.d;
    try{
        d.getElementById('dashboard-tab-customers').click();await env.flush();await env.flush();
        assert.equal(d.getElementById('dashboard-date').value,'2026-12-14');assert.equal(d.getElementById('customer-content').hidden,false);
        assert.match(d.getElementById('customer-period').textContent,/14\/11\/2026/);assert.ok(env.calls.some(url=>url.includes('/customers?')&&url.includes('as_of=2026-12-14')));
        env.release();await env.flush();assert.equal(d.getElementById('dashboard-date').value,'2026-12-14');assert.match(d.getElementById('customer-period').textContent,/14\/12\/2026/);
    }finally{env.release();await env.close();}
});
test('report goals handle target reached, no target, month end and hidden cents without dividing by zero',()=>{
    const settings=R.defaultSettings();settings.target=30000000;settings.groups.find(g=>g.id==='tern').target=6000000;
    const build=(cents,date='2026-12-14')=>R.reportModel([{day:date,vehicle_type:'TERN',mode:'EXPORT',job_type:'CONTAINER',trips:1,revenue_cents:String(cents)}],'2026-12',date,settings);
    const hidden=build(757025498);assert.equal(Math.round(hidden.goal.average/100),540732);assert.match(R.reportText(hidden),/7,570,255 บ\./);
    const reached=R.reportText(build(3100000000));assert.match(reached,/ถึงเป้าแล้ว/);assert.match(reached,/เหลืออีก 0.00%/);assert.doesNotMatch(reached,/NaN|Infinity/);
    const ended=R.reportText(build(100000,'2026-12-31'));assert.match(ended,/สิ้นรอบแล้ว/);assert.doesNotMatch(ended,/NaN|Infinity/);
    settings.target=0;settings.groups.find(g=>g.id==='tern').target=0;assert.match(R.reportText(build(0)),/ยังไม่ได้ตั้งเป้า/);
});
