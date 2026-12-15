const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('../public/js/report-rules');
async function setup(){
    const {Window}=await import('happy-dom'),window=new Window({url:'http://tms.local/admin-report-settings.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.Option=function(text,value){const el=window.document.createElement('option');el.textContent=text;el.value=value;return el;};
    window.document.write(fs.readFileSync('public/admin-report-settings.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();
    await new Promise(r=>setTimeout(r,10));const calls=[];let fail=false,missing=false,delay=null;
    const current=R.defaultSettings();current.target=30000000;
    window.confirm=()=>true;
    window.fetch=async(url,options={})=>{
        calls.push({url:String(url),options});if(delay)await delay;
        if(options.method==='PUT')return {ok:!fail,json:async()=>fail?{success:false,message:'มีผู้อื่นแก้ไข กรุณาโหลดใหม่'}:{success:true,settings:JSON.parse(options.body).settings,revision:8,settings_available:true}};
        const month=new URL(String(url),'http://tms.local').searchParams.get('month'),settings=R.clone(current);
        if(month==='2026-11'){settings.target=24000000;settings.holidays=['2026-11-02'];}
        return {ok:true,json:async()=>({success:true,month,settings,revision:month==='2026-11'?2:7,settings_available:!missing,vehicle_types:['TERN-10','SUB-RS']})};
    };
    for(const name of ['report-rules','admin-report-settings','admin-shell'])window.eval(fs.readFileSync('public/js/'+name+'.js','utf8'));
    window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
    const flush=()=>new Promise(r=>setTimeout(r,20));await flush();
    return {window,d:window.document,calls,flush,fail:()=>fail=true,missing:()=>missing=true,delay:p=>delay=p,close:()=>window.happyDOM.abort()};
}
function edit(env,id,value){const el=env.d.getElementById(id);el.value=value;el.dispatchEvent(new env.window.Event('input'));}
function submit(env){
    // Happy DOM applies floating-point modulo to step=.01 (e.g. 15000 fails).
    // Decimal precision is still validated by the actual shared submit handler.
    env.d.querySelectorAll('input[type=number]').forEach(el=>el.step='any');
    env.d.getElementById('plan-form').dispatchEvent(new env.window.Event('submit',{cancelable:true}));
}

test('admin menu opens the dedicated monthly editor, saves zero/null with revision and preserves failed drafts',async()=>{
    const env=await setup(),{d}=env;
    try{
        assert.equal(d.querySelector('#menu-report-settings').getAttribute('aria-current'),'page');assert.equal(d.querySelector('#menu-trucks'),null);assert.equal(d.querySelector('#menu-line-settings').getAttribute('href'),'/admin-line.html');
        assert.equal(d.getElementById('plan-target').value,'30000000');assert.equal(d.getElementById('plan-editor').disabled,false);
        assert.equal(d.querySelectorAll('#plan-types option').length,2);assert.equal(d.querySelectorAll('.report-group').length,7);
        edit(env,'plan-target','0');edit(env,'plan-daily','');submit(env);await env.flush();
        const body=JSON.parse(env.calls.find(c=>c.options.method==='PUT').options.body);
        assert.equal(body.revision,7);assert.equal(body.settings.target,0);assert.equal(body.settings.daily_target,null);assert.match(d.getElementById('plan-revision').textContent,/เวอร์ชัน 8/);
        env.fail();edit(env,'plan-target','15000');submit(env);await env.flush();
        assert.equal(env.calls.filter(c=>c.options.method==='PUT').length,2,JSON.stringify([...d.querySelectorAll('input')].filter(el=>!el.checkValidity()).map(el=>({id:el.id,value:el.value,required:el.required,step:el.step,message:el.validationMessage}))));
        assert.equal(d.getElementById('plan-target').value,'15000');assert.match(d.getElementById('plan-message').textContent,/มีผู้อื่นแก้ไข/);assert.match(d.getElementById('plan-revision').textContent,/ยังไม่บันทึก/);
        assert.equal(d.getElementById('plan-save').disabled,false);
        const before=env.calls.length;edit(env,'plan-target','1.234');submit(env);await env.flush();assert.equal(env.calls.length,before);assert.match(d.getElementById('plan-message').textContent,/2 ตำแหน่ง/);
    }finally{await env.close();}
});
test('copying a prior month preserves destination revision, clears old holidays and locks changes until it completes',async()=>{
    const env=await setup(),{d}=env;
    try{
        const dest=d.getElementById('plan-month').value;d.getElementById('plan-copy-month').value='2026-11';
        let complete;env.delay(new Promise(r=>complete=r));d.getElementById('plan-copy').click();
        assert.equal(d.getElementById('plan-month').disabled,true);assert.equal(d.getElementById('plan-editor').disabled,true);
        complete();env.delay(null);await env.flush();assert.equal(d.getElementById('plan-target').value,'24000000');assert.equal(d.getElementById('plan-holidays').value,'');
        submit(env);await env.flush();assert.ok(env.calls.some(c=>c.options.method==='PUT'),JSON.stringify([...d.querySelectorAll('input')].filter(el=>!el.checkValidity()).map(el=>({id:el.id,value:el.value,required:el.required,message:el.validationMessage}))));const body=JSON.parse(env.calls.find(c=>c.options.method==='PUT').options.body);
        assert.equal(body.month,dest);assert.equal(body.revision,7);assert.equal(body.settings.target,24000000);assert.deepEqual(body.settings.holidays,[]);
    }finally{await env.close();}
});
test('missing migration disables saving rather than displaying a false success',async()=>{
    const env=await setup();try{
        env.missing();env.d.getElementById('plan-reload').click();await env.flush();
        assert.equal(env.d.getElementById('plan-save').disabled,true);assert.equal(env.d.getElementById('plan-editor').disabled,true);
        assert.match(env.d.getElementById('plan-message').textContent,/013-analytics/);submit(env);await env.flush();
        assert.equal(env.calls.some(c=>c.options.method==='PUT'),false);
    }finally{await env.close();}
});
