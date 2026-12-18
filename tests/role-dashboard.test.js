const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const register=require('../lib/admin-master-writers');
const response=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;}});
test('dashboard access is separate from billing, honors explicit revocation and retains legacy access until configured',async()=>{
    let permissions={},role='User';
    const pool={query:async()=>({rows:[{id:1,status:'ACTIVE',password_hash:'hash',role_name:role,permissions}]})};
    const ctx=vm.createContext({require:name=>name==='crypto'?crypto:pool,process:{env:{TMS_SESSION_SECRET:'test'}},Buffer,module:{exports:{}},Date});
    vm.runInContext(fs.readFileSync('lib/session.js','utf8'),ctx);const auth=ctx.module.exports;let cookie;
    auth.setSessionCookie({headers:{}},{setHeader:(name,value)=>cookie=value},{id:1},'hash');const req={headers:{cookie:cookie.split(';')[0]}};
    async function allowed(permission){let passed=false;const res=response();await auth.requirePermission(permission)(req,res,()=>passed=true);return {passed,code:res.code};}
    permissions={dashboard:true,billing:false};assert.equal((await allowed('dashboard')).passed,true);assert.equal((await allowed('billing')).code,403);
    permissions={dashboard:false,billing:true};assert.equal((await allowed('dashboard')).code,403);
    permissions={billing:true};assert.equal((await allowed('dashboard')).passed,true);
    permissions={};assert.equal((await allowed('dashboard')).code,403);
    role='ADMIN';assert.equal((await allowed('dashboard')).passed,true);
});
test('role saves retain unrelated permissions and support old clients without silently clearing dashboard access',async()=>{
    const handlers={},calls=[],previous={dashboard:true,custom_report:true};
    const client={async query(sql,args){calls.push([sql,args]);if(sql.startsWith('SELECT permissions'))return {rows:[{permissions:previous}]};if(sql.startsWith('UPDATE'))return {rows:[{id:1}]};return {rows:[]};},release(){}};
    register({post:(path,fn)=>handlers[path]=fn},{connect:async()=>client});
    for(const flag of [true,false,undefined]){
        calls.length=0;const row=[1,'Staff',true,false,false,false,false];if(flag!==undefined)row.push(flag);
        const res=response();await handlers['/roles']({body:{data:[row]}},res);assert.equal(res.body.success,true);
        const permissions=calls.find(([sql])=>sql.startsWith('UPDATE roles'))[1][1];assert.equal(permissions.dashboard,flag??true);assert.equal(permissions.custom_report,true);
    }
});

test('home menu reflects a dashboard-only grant and an explicit dashboard denial independently of billing',async()=>{
    const {Window}=await import('happy-dom');
    const w=new Window({url:'http://tms.local/index.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    w.document.body.innerHTML='<a id="menu-dashboard" class="flex"></a><a id="menu-billing" class="flex"></a><div id="user-fullname"></div><div id="user-role-badge"></div>';
    await new Promise(resolve=>setTimeout(resolve,10));
    w.eval(fs.readFileSync('public/js/auth.js','utf8'));
    try{
        for(const [permissions,dashboard,billing]of [[{dashboard:true,billing:false},true,false],[{dashboard:false,billing:true},false,true],[{billing:true},true,true]]){
            w.localStorage.setItem('tms_user',JSON.stringify({username:'staff',role:'Staff',permissions}));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
            assert.equal(w.document.getElementById('menu-dashboard').style.display,'flex');
            assert.equal(w.document.getElementById('menu-billing').style.display,'flex');
            assert.equal(w.document.getElementById('menu-dashboard').getAttribute('aria-disabled')==='true',!dashboard);
            assert.equal(w.document.getElementById('menu-billing').getAttribute('aria-disabled')==='true',!billing);
        }
    }finally{await w.happyDOM.abort();}
});
