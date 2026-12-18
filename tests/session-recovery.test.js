const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
async function loginPage(reauth=false){
    const {Window}=await import('happy-dom'),window=new Window({url:'http://tms.local/login.html',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.document.write(fs.readFileSync('public/login.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();await new Promise(r=>setTimeout(r,10));
    window.localStorage.setItem('tms_user',JSON.stringify({id:7,username:'operator'}));const location={search:reauth?'?reauth=1':'',href:'/login.html'},calls=[];let fails=false;
    const context=vm.createContext({document:window.document,localStorage:window.localStorage,location,URLSearchParams,window:{sessionStorage:window.sessionStorage},fetch:async(url,options)=>{calls.push({url,options});return {ok:!fails,json:async()=>fails?{success:false,message:'รหัสผ่านไม่ถูกต้อง'}:{success:true,user:{id:7,username:'operator'}}};}});
    vm.runInContext(fs.readFileSync('public/js/login-welcome-state.js','utf8'),context);
    vm.runInContext(fs.readFileSync('public/js/login.js','utf8'),context);window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
    return {window,d:window.document,context,location,calls,fail:()=>fails=true,close:()=>window.happyDOM.abort()};
}
test('remembered user data never redirects an expired session away from the login form',async()=>{
    const env=await loginPage();try{
        assert.equal(env.location.href,'/login.html');assert.equal(env.d.getElementById('username').value,'operator');assert.equal(env.d.getElementById('login-form').classList.contains('hidden'),false);
        assert.equal(env.calls.length,0);
    }finally{await env.close();}
});
test('reauthentication restores the cookie through normal login and shows return-to-work instructions without reloading the work tab',async()=>{
    const env=await loginPage(true);try{
        assert.equal(env.d.getElementById('login-notice').classList.contains('hidden'),false);
        env.d.getElementById('password').value='sample-test-password';await env.context.window.handleLogin({preventDefault(){}});
        assert.equal(env.calls.length,1);assert.equal(env.calls[0].url,'/api/login');assert.equal(env.calls[0].options.credentials,'same-origin');
        assert.equal(env.location.href,'/login.html');assert.equal(env.d.getElementById('login-success').classList.contains('hidden'),false);
        assert.match(env.d.getElementById('login-success').textContent,/กลับไปแท็บงานเดิม/);assert.equal(env.d.getElementById('password').value,'');
        assert.ok(!env.window.localStorage.getItem('tms_user').includes('sample-test-password'));
        assert.equal(env.context.window.TmsWelcomeState.consume({id:7}),false);
    }finally{await env.close();}
});
test('failed reauthentication keeps the form editable, while a normal successful login still reaches the main menu',async()=>{
    const env=await loginPage(true);try{
        env.fail();env.d.getElementById('password').value='wrong-test-value';await env.context.window.handleLogin({preventDefault(){}});
        assert.equal(env.d.getElementById('btn-login').disabled,false);assert.equal(env.d.getElementById('error-alert').classList.contains('hidden'),false);assert.match(env.d.getElementById('error-msg').textContent,/ไม่ถูกต้อง/);
        assert.equal(env.location.href,'/login.html');
        assert.equal(env.context.window.TmsWelcomeState.consume({id:7}),false);
    }finally{await env.close();}
    const normal=await loginPage();try{await normal.context.window.handleLogin({preventDefault(){}});assert.equal(normal.location.href,'/index.html');assert.equal(normal.context.window.TmsWelcomeState.consume({id:7}),true);}finally{await normal.close();}
});
test('expiry creates one explicit new-tab login link and preserves drafts without automatic write retries',async()=>{
    const {Window}=await import('happy-dom'),window=new Window({url:'http://tms.local/booking-manage.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
    try{
        window.document.body.innerHTML='<input id="draft" value="กรอกงานค้าง"><dialog open></dialog>';
        let requests=0,expired=true;window.fetch=async()=>{requests++;return expired?{status:401}:{status:200,ok:true,json:async()=>({success:true})};};
        window.eval(fs.readFileSync('public/js/session-login.js','utf8'));
        await assert.rejects(window.tmsAuthenticatedRequest('/api/dispatch/handoffs/TEST',{method:'POST'}),/หมดอายุ/);
        assert.equal(requests,1);assert.equal(window.document.getElementById('draft').value,'กรอกงานค้าง');
        const banner=window.document.getElementById('tms-login-recovery'),link=banner.querySelector('a');assert.equal(link.getAttribute('href'),'/login.html?reauth=1');assert.equal(link.target,'_blank');assert.equal(banner.parentElement.tagName,'DIALOG');
        await assert.rejects(window.tmsAuthenticatedRequest('/api/dispatch/handoffs/TEST',{method:'POST'}));assert.equal(requests,2);assert.equal(window.document.querySelectorAll('#tms-login-recovery').length,1);
        expired=false;await window.tmsAuthenticatedRequest('/api/dispatch/handoffs/TEST',{method:'POST'});assert.equal(requests,3);assert.equal(window.document.getElementById('tms-login-recovery'),null);
    }finally{await window.happyDOM.abort();}
});
