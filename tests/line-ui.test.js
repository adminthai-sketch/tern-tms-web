const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
async function page(path,scripts,fetcher,setup){
    const {Window}=await import('happy-dom'),w=new Window({url:'http://tms.local/'+path,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    w.document.write(fs.readFileSync('public/'+path.split(/[?#]/)[0],'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();await new Promise(r=>setTimeout(r,10));
    w.localStorage.setItem('tms_user','{"role":"ADMIN"}');w.Option=function(text,value){const e=w.document.createElement('option');e.textContent=text;e.value=value;return e;};
    const calls=[];w.fetch=async(url,options)=>{calls.push({url:String(url),options});const result=await fetcher(String(url),options);return {ok:result.status===undefined||result.status===200,status:result.status||200,json:async()=>result};};
    if(setup)setup(w);
    for(const script of scripts)w.eval(fs.readFileSync('public/js/'+script+'.js','utf8'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    const flush=()=>new Promise(r=>setTimeout(r,20));await flush();return {w,d:w.document,calls,flush,close:()=>w.happyDOM.abort()};
}
const booking={booking_no:'BK-A',mode:'EXPORT',run_date:'2026-12-15',total:2,completed:1,stations:{pickup:{done:2,total:2},delivery:{done:1,total:2},return:{done:1,total:2}},orders:[{order_id:'O1',containers:['CONT1'],status:'ลงตู้เสร็จ'}]};
test('rebuilt backoffice navigation retains OA settings and leaves employee data tools in their own workspace',async()=>{
    const {Window}=await import('happy-dom');
    for(const path of ['admin.html','admin-report-settings.html']){
        const w=new Window({url:'http://tms.local/'+path,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
        try{
            w.document.write(fs.readFileSync('public/'+path,'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();await new Promise(r=>setTimeout(r,10));
            const switched=[];w.switchMasterTab=key=>switched.push(key);w.eval(fs.readFileSync('public/js/admin-shell.js','utf8'));
            const nav=w.document.querySelector('.admin-navigation'),settings=nav.querySelector('#menu-line-settings');
            assert.ok(nav.textContent.includes('เชื่อมต่อ LINE'),path);assert.equal(settings.getAttribute('href'),'/admin-line.html');assert.equal(nav.querySelector('#menu-line-sharing'),null);assert.equal(nav.querySelector('#menu-trucks'),null);
            assert.equal(nav.querySelectorAll('a[href="/admin-line.html"]').length,1);assert.ok(settings.querySelector('i.fa-brands.fa-line'));assert.equal(settings.onclick,null);
            if(path==='admin.html'){nav.querySelector('#menu-users').click();assert.deepEqual(switched,['users']);}
            else assert.equal(nav.querySelector('[aria-current="page"]').href,'http://tms.local/'+path);
        }finally{await w.happyDOM.abort();}
    }
});
test('LINE admin masks saved credentials, preserves blank values and never sends a message on load/save',async()=>{
    const state={success:true,configured:true,channels:[{id:'1',channel_id:'123',name:'OA TERN',basic_id:'@test',bot_user_id:'U'+'a'.repeat(32),is_active:true,has_token:true,has_secret:true,receive_enabled:true,send_enabled:false,webhook_url:'https://example.com/api/line/webhook/fake'}],recipients:[],customers:[]};
    const env=await page('admin-line.html',['session-login','line-admin'],async url=>url==='/api/line/admin'?state:{success:true});
    try{
        const form=env.d.querySelector('#line-channel-cards form');assert.equal(form.querySelector('[name=token]').value,'');assert.match(form.querySelector('[name=token]').placeholder,/เว้นว่าง/);
        form.dispatchEvent(new env.w.Event('submit',{cancelable:true}));await env.flush();
        const saved=env.calls.find(c=>c.url==='/api/line/channels');assert.ok(saved);assert.equal(JSON.parse(saved.options.body).token,'');assert.equal(JSON.parse(saved.options.body).send_enabled,false);
        assert.ok(env.calls.every(c=>!c.url.endsWith('/send')));assert.equal(env.d.getElementById('line-recipients-panel'),null);assert.ok(env.d.querySelector('a[href="/line-customers.html"]'));
    }finally{await env.close();}
});
test('customer share uses selected Booking, requires preview, and sends only on the explicit send button',async()=>{
    const env=await page('line-share.html?customer_id=1&booking=BK-A',['session-login','line-monitor-view','line-message','line-share'],async(url,options)=>{
        if(url.endsWith('sharing-options'))return {success:true,customers:[{id:1,short_name:'ABC'}],recipients:[{id:'7',customer_id:1,name:'กลุ่ม ABC',channel_name:'OA',recipient_type:'group',send_enabled:true}],shares:[]};
        if(url.includes('customer-bookings'))return {success:true,data:[booking]};
        if(url.endsWith('share-preview'))return {success:true,data:[booking]};
        if(url.endsWith('/send'))return {success:true,message:'LINE รับคำขอแล้ว'};
        if(url.endsWith('/shares')){assert.deepEqual(JSON.parse(options.body).bookings,['BK-A']);return {success:true,id:'share-id',url:'https://example.com/customer-monitor.html#opaque',bookings:[booking]};}
        throw Error('unexpected '+url);
    });
    try{
        assert.equal(env.d.querySelector('#line-share-bookings input').checked,true);assert.equal(env.d.getElementById('line-share-send').disabled,true);
        env.d.getElementById('line-share-preview').click();await env.flush();assert.equal(env.d.getElementById('line-share-create').disabled,false);assert.equal(env.calls.some(c=>c.url.endsWith('/send')),false);
        env.d.getElementById('line-share-create').click();await env.flush();assert.equal(env.d.getElementById('line-share-send').disabled,false);assert.equal(env.calls.some(c=>c.url.endsWith('/send')),false);
        env.d.getElementById('line-share-send').click();await env.flush();assert.equal(env.calls.filter(c=>c.url.endsWith('/send')).length,1);assert.equal(env.d.getElementById('line-share-send').disabled,true);
        const checkbox=env.d.querySelector('#line-share-bookings input');checkbox.checked=false;checkbox.dispatchEvent(new env.w.Event('change'));assert.equal(env.d.getElementById('line-share-send').disabled,true);assert.equal(env.d.getElementById('line-share-url').value,'');
    }finally{await env.close();}
});
test('customer page sends only opaque token, hides stale work after expiry and keeps user content as text',async()=>{
    let expired=false;const token='a'.repeat(43);
    const env=await page('customer-monitor.html#'+token,['line-monitor-view','customer-monitor'],async(url,options)=>{
        assert.equal(url,'/api/public/customer-monitor');assert.deepEqual(JSON.parse(options.body),{token});assert.equal(options.credentials,'omit');
        return expired?{status:410,success:false,message:'งานเสร็จสิ้นแล้ว ลิงก์นี้หมดอายุ'}:{success:true,customer:'<img src=x onerror=alert(1)>',bookings:[booking],updated_at:'2026-12-15T10:00:00Z'};
    });
    try{
        assert.equal(env.d.querySelectorAll('#customer-monitor-bookings article').length,1);assert.equal(env.d.querySelector('#customer-monitor-name img'),null);
        expired=true;env.d.getElementById('customer-monitor-refresh').click();await env.flush();assert.equal(env.d.querySelectorAll('#customer-monitor-bookings article').length,0);assert.match(env.d.getElementById('customer-monitor-status').textContent,/หมดอายุ/);assert.equal(env.d.getElementById('customer-monitor-refresh').disabled,true);
    }finally{await env.close();}
});
test('embedded share uses the same explicit preview and send flow, reports busy state to its own origin, and Escape returns to dispatch',async()=>{
    const messages=[];let finishPreview;
    const env=await page('line-share.html?customer_id=1&booking=BK-A&embed=dispatch',['session-login','line-monitor-view','line-message','line-share'],async url=>{
        if(url.endsWith('sharing-options'))return {success:true,customers:[{id:1,short_name:'ABC'}],recipients:[{id:'7',customer_id:1,name:'กลุ่ม ABC',channel_name:'OA',recipient_type:'group',send_enabled:true}],shares:[]};
        if(url.includes('customer-bookings'))return {success:true,data:[booking]};
        if(url.endsWith('share-preview'))return new Promise(resolve=>finishPreview=()=>resolve({success:true,data:[booking]}));
        throw Error('unexpected '+url);
    },w=>Object.defineProperty(w,'parent',{configurable:true,value:{postMessage:(data,origin)=>messages.push({data:JSON.parse(JSON.stringify(data)),origin})}}));
    try{
        assert.equal(env.d.documentElement.classList.contains('line-share-embedded'),true);assert.equal(env.calls.some(c=>c.options?.method==='POST'),false);
        env.d.getElementById('line-share-preview').click();await env.flush();assert.deepEqual(messages.at(-1),{data:{type:'tms:line-share-busy',busy:true},origin:'http://tms.local'});
        finishPreview();await env.flush();assert.deepEqual(messages.at(-1),{data:{type:'tms:line-share-busy',busy:false},origin:'http://tms.local'});assert.equal(env.d.getElementById('line-share-create').disabled,false);
        env.d.dispatchEvent(new env.w.KeyboardEvent('keydown',{key:'Escape'}));assert.deepEqual(messages.at(-1),{data:{type:'tms:line-share-close'},origin:'http://tms.local'});
        assert.equal(env.calls.some(c=>c.url.endsWith('/send')),false);
    }finally{await env.close();}
});
