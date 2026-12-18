const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync('public/'+name,'utf8');
async function page(path='index.html',user={id:7,username:'staff',role:'STAFF',permissions:{monitor:true}}){
    const {Window}=await import('happy-dom');
    const w=new Window({url:'http://tms.local/'+path,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    w.document.write(read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();
    await new Promise(r=>setTimeout(r,10));
    w.localStorage.setItem('tms_user',JSON.stringify(user));
    return {w,d:w.document,load:name=>w.eval(read('js/'+name)),ready:()=>w.document.dispatchEvent(new w.Event('DOMContentLoaded')),close:()=>w.happyDOM.abort()};
}
test('all eight home icons stay in place; locked cards explain denial by click and keyboard without a destination',async()=>{
    const e=await page();try{
        e.load('auth.js');e.ready();
        const cards=[...e.d.querySelectorAll('main a[id^="menu-"]')];assert.equal(cards.length,8);
        for(const card of cards){
            assert.equal(card.style.display,'flex');assert.ok(!card.classList.contains('hidden'));assert.ok(card.querySelector('i'));
            if(card.id==='menu-monitor'){assert.equal(card.getAttribute('href'),'/booking-monitor.html');assert.equal(card.hasAttribute('aria-disabled'),false);}
            else {assert.equal(card.getAttribute('aria-disabled'),'true');assert.equal(card.getAttribute('href'),null);assert.ok(card.querySelector('.tms-menu-lock'));}
        }
        assert.ok(!e.d.getElementById('admin-section').classList.contains('hidden'));
        const card=e.d.getElementById('menu-admin');
        for(const event of [new e.w.MouseEvent('click',{bubbles:true,cancelable:true}),new e.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}),new e.w.KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true})]){
            card.dispatchEvent(event);assert.equal(event.defaultPrevented,true);assert.equal(e.w.location.pathname,'/index.html');
            assert.equal(e.d.querySelectorAll('#tms-access-notice').length,1);assert.match(e.d.getElementById('tms-access-notice').textContent,/บัญชีนี้ยังไม่มีสิทธิ์เข้าเมนูนี้ กรุณาติดต่อผู้ดูแลระบบ/);
        }
        e.d.querySelector('#tms-access-notice button').click();assert.equal(e.d.getElementById('tms-access-notice'),null);
    }finally{await e.close();}
});
test('permission refresh restores links without duplicate locks; billing monitor and legacy booking access are preserved',async()=>{
    const e=await page();try{
        e.load('auth.js');e.ready();
        e.w.localStorage.setItem('tms_user',JSON.stringify({username:'staff',permissions:{billing:true,booking:true}}));e.ready();
        assert.equal(e.d.getElementById('menu-monitor').getAttribute('href'),'/booking-monitor.html?view=billing');
        assert.equal(e.d.getElementById('menu-dispatch').getAttribute('href'),'/booking-manage.html');
        e.w.localStorage.setItem('tms_user',JSON.stringify({username:'admin',role:'ADMIN'}));e.ready();
        assert.equal(e.d.querySelectorAll('.tms-menu-lock').length,0);assert.equal(e.d.querySelectorAll('[aria-disabled="true"]').length,0);
        assert.equal(e.d.getElementById('menu-monitor').getAttribute('href'),'/booking-monitor.html');
        assert.equal(e.d.getElementById('menu-admin').getAttribute('href'),'/admin.html');
    }finally{await e.close();}
});
test('direct unauthorized pages still deny entry; dispatch permission opens only its intended workspace',async()=>{
    for(const path of ['admin.html','billing.html','booking.html','booking-manage.html']){
        const e=await page(path);try{let alerts=0;e.w.alert=()=>alerts++;e.load('auth.js');e.ready();assert.equal(alerts,1);assert.equal(e.w.location.pathname,'/index.html');}finally{await e.close();}
    }
    const e=await page('booking-manage.html',{username:'dispatch',permissions:{dispatch:true}});try{
        e.w.alert=()=>assert.fail('dispatcher should reach dispatch');e.load('auth.js');e.ready();assert.equal(e.w.location.pathname,'/booking-manage.html');
    }finally{await e.close();}
});
test('welcome marker is one-use, bound to the user, expires, rejects malformed data and tolerates unavailable storage',async()=>{
    const e=await page();try{
        e.load('login-welcome-state.js');const state=e.w.TmsWelcomeState,key='tms-login-welcome-v1';
        state.mark({id:7});assert.equal(state.consume({id:7}),true);assert.equal(state.consume({id:7}),false);
        state.mark({id:7});assert.equal(state.consume({id:8}),false);assert.equal(state.consume({id:7}),false);
        for(const value of ['broken',JSON.stringify({userId:'7',createdAt:Date.now()-120001}),JSON.stringify({userId:'7',createdAt:Date.now()+60000})]){
            e.w.sessionStorage.setItem(key,value);assert.equal(state.consume({id:7}),false);assert.equal(e.w.sessionStorage.getItem(key),null);
        }
        state.mark({id:7});state.clear();assert.equal(state.consume({id:7}),false);
        const context=vm.createContext({window:{get sessionStorage(){throw Error('blocked');}},Date});vm.runInContext(read('js/login-welcome-state.js'),context);
        context.window.TmsWelcomeState.mark({id:7});context.window.TmsWelcomeState.clear();assert.equal(context.window.TmsWelcomeState.consume({id:7}),false);
    }finally{await e.close();}
});
test('welcome safely greets the user, closes at two seconds or by Skip/Escape and never replays on refresh',async()=>{
    for(const how of ['timer','skip','escape']){
        const e=await page('index.html',{id:7,username:'staff',fullName:'<img src=x onerror=alert(1)>',role:'ADMIN'});try{
            e.load('auth.js');e.load('login-welcome-state.js');e.w.TmsWelcomeState.mark({id:7});
            let timeout;e.w.setTimeout=(fn,ms)=>{timeout={fn,ms};return 1;};e.w.clearTimeout=()=>{};
            e.load('login-welcome.js');e.ready();
            const dialog=e.d.getElementById('tms-login-welcome');assert.ok(dialog?.open);assert.equal(timeout.ms,2000);
            assert.equal(dialog.querySelector('h2').textContent,'ยินดีต้อนรับ คุณ<img src=x onerror=alert(1)>');assert.equal(dialog.querySelector('img'),null);
            assert.equal(e.d.activeElement,dialog.querySelector('button'));
            if(how==='timer')timeout.fn();else if(how==='skip')dialog.querySelector('button').click();else dialog.dispatchEvent(new e.w.Event('cancel',{cancelable:true}));
            assert.equal(e.d.getElementById('tms-login-welcome'),null);assert.equal(e.d.activeElement,e.d.getElementById('menu-dashboard'));
            e.ready();assert.equal(e.d.getElementById('tms-login-welcome'),null);
        }finally{await e.close();}
    }
});
test('reduced-motion users get a static welcome, and ordinary menu visits show no welcome',async()=>{
    const e=await page();try{
        e.w.matchMedia=()=>({matches:true});e.load('login-welcome-state.js');e.load('login-welcome.js');e.ready();assert.equal(e.d.getElementById('tms-login-welcome'),null);
        e.w.TmsWelcomeState.mark({id:7});e.ready();assert.ok(e.d.getElementById('tms-login-welcome').classList.contains('tms-welcome-static'));
        e.d.querySelector('#tms-login-welcome button').click();
    }finally{await e.close();}
});
