const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),express=require('express');
const register=require('../lib/admin-master-writers');
const response=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
test('new workspace permission flags save independently and legacy role edits preserve them',async()=>{
    const routes={},calls=[],previous={master_data:true,line_customers:true,custom_permission:true};
    const client={query:async(sql,args)=>{calls.push([sql,args]);return sql.startsWith('SELECT permissions')?{rows:[{permissions:previous}]}:sql.startsWith('UPDATE')?{rows:[{id:1}]}:{rows:[]};},release(){}};
    register({post:(path,fn)=>routes[path]=fn},{connect:async()=>client});
    const old=response();await routes['/roles']({body:{data:[[1,'Staff',true,false,false,false,false,true]]}},old);assert.equal(old.body.success,true);
    let saved=calls.find(([sql])=>sql.startsWith('UPDATE roles'))[1][1];assert.equal(saved.master_data,true);assert.equal(saved.line_customers,true);assert.equal(saved.custom_permission,true);
    calls.length=0;const changed=response();await routes['/roles']({body:{data:[[1,'Staff',true,false,false,false,false,true,false,true]]}},changed);assert.equal(changed.body.success,true);
    saved=calls.find(([sql])=>sql.startsWith('UPDATE roles'))[1][1];assert.equal(saved.master_data,false);assert.equal(saved.line_customers,true);assert.equal(saved.admin,false);
});
test('master-data namespace is a strict whitelist and cannot expose account or permission routes',async()=>{
    const canonical=express.Router();canonical.get('/trucks',(req,res)=>res.json({success:true}));canonical.get('/users',(req,res)=>res.json({secret:'should never run'}));canonical.post('/roles',(req,res)=>res.json({secret:'should never run'}));
    const context={module:{exports:{}},require:name=>name==='express'?express:name==='../lib/session'?{requirePermission:p=>{assert.equal(p,'master_data');return (req,res,next)=>req.headers['x-test-master']==='yes'?next():res.status(403).json({success:false});}}:canonical};
    vm.runInNewContext(fs.readFileSync('routes/master-data.js','utf8'),context);const app=express();app.use('/api/master-data',context.module.exports);
    const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const base='http://127.0.0.1:'+server.address().port;
    try{assert.equal((await fetch(base+'/api/master-data/trucks')).status,403);assert.equal((await fetch(base+'/api/master-data/trucks',{headers:{'x-test-master':'yes'}})).status,200);
        for(const path of ['users','roles','login','admin/master-setup'])assert.equal((await fetch(base+'/api/master-data/'+path,{headers:{'x-test-master':'yes'}})).status,404);
    }finally{await new Promise(r=>server.close(r));}
});
test('canonical master handlers authorize employee customer writes only through the data namespace; login remains separate',async()=>{
    const writes=[],guard=p=>(req,res,next)=>req.headers['x-test-right']===p?next():res.status(403).json({success:false});
    const pool={query:async()=>({rows:[]}),connect:async()=>({query:async(sql,args)=>{writes.push([sql,args]);return sql.startsWith('UPDATE customers')?{rows:[{id:1}]}:{rows:[]};},release(){}})};
    const canonicalContext={module:{exports:{}},require:name=>name==='express'?express:name==='crypto'?require('node:crypto'):name==='../lib/session'?{requirePermission:guard}:name==='../lib/admin-master-writers'?register:pool};
    vm.runInNewContext(fs.readFileSync('routes/admin.js','utf8'),canonicalContext);const canonical=canonicalContext.module.exports;
    const context={module:{exports:{}},require:name=>name==='express'?express:name==='../lib/session'?{requirePermission:guard}:canonical};vm.runInNewContext(fs.readFileSync('routes/master-data.js','utf8'),context);
    const app=express();app.use(express.json());app.use('/api/master-data',context.module.exports);app.use('/api',canonical);app.get('/api/login-check',(req,res)=>res.json({success:true}));
    const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));}),base='http://127.0.0.1:'+server.address().port;
    const options={method:'POST',headers:{'Content-Type':'application/json','x-test-right':'master_data'},body:JSON.stringify({data:[[1,'C1','Company','ABC','Bill','','','',30]]})};
    try{
        assert.equal((await fetch(base+'/api/master-data/customers',options)).status,200);assert.equal(writes.filter(([sql])=>sql.startsWith('UPDATE customers')).length,1);
        assert.equal((await fetch(base+'/api/customers',options)).status,403);assert.equal((await fetch(base+'/api/roles',options)).status,403);assert.equal((await fetch(base+'/api/login-check')).status,200);
    }finally{await new Promise(r=>server.close(r));}
});
test('two master tabs show fleet and general data menus without backoffice controls',async()=>{
    const {Window}=await import('happy-dom');const w=new Window({url:'http://tms.local/master-data.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    try{w.document.write(fs.readFileSync('public/master-data.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();await new Promise(r=>setTimeout(r,10));
        w.switchMasterTab=key=>{w.location.hash=key;w.document.dispatchEvent(new w.CustomEvent('tms:master-tab-changed'));};w.eval(fs.readFileSync('public/js/admin-shell.js','utf8'));
        assert.equal(w.document.querySelectorAll('.master-workspace-tabs [role=tab]').length,2);assert.ok(w.document.getElementById('menu-trucks'));assert.equal(w.document.getElementById('menu-users'),null);
        w.document.querySelectorAll('.master-workspace-tabs a')[1].click();assert.ok(w.document.getElementById('menu-customers'));assert.ok(w.document.getElementById('menu-rates'));assert.equal(w.document.getElementById('menu-container-sizes').getAttribute('href'),'/master-container-sizes.html');assert.equal(w.document.getElementById('menu-trucks'),null);
    }finally{await w.happyDOM.abort();}
});
test('employee LINE mapping UI has customer controls without OA credentials or internal-group assignments',async()=>{
    const {Window}=await import('happy-dom'),w=new Window({url:'http://tms.local/line-customers.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    try{w.document.write(fs.readFileSync('public/line-customers.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();await new Promise(r=>setTimeout(r,10));w.Option=function(text,value){const e=w.document.createElement('option');e.textContent=text;e.value=value;return e;};
        const calls=[];w.tmsAuthenticatedRequest=async(url,options)=>{calls.push({url,options});return {success:true,customers:[{id:1,short_name:'ABC'}],recipients:[{id:1,channel_name:'OA',recipient_type:'user',external_id:'U'+'a'.repeat(32),audience:'unassigned',is_enabled:false,connection_status:'active',label:'',display_name:'Customer'}]};};
        w.eval(fs.readFileSync('public/js/line-customers.js','utf8'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,20));
        assert.equal(calls[0].url,'/api/line/customer-recipients');assert.equal(w.document.querySelector('input[type=password]'),null);assert.equal(w.document.querySelector('option[value=internal]'),null);
        const row=w.document.querySelector('#line-recipients-body tr'),selects=row.querySelectorAll('select');selects[0].value='customer';selects[0].dispatchEvent(new w.Event('change'));selects[1].value='1';row.querySelector('input[type=checkbox]').checked=true;row.querySelector('button.primary').click();await new Promise(r=>setTimeout(r,20));
        const save=calls.find(c=>c.options?.method==='PUT');assert.equal(save.url,'/api/line/customer-recipients/1');assert.equal(JSON.parse(save.options.body).customer_id,'1');assert.ok(calls.every(c=>!c.url.includes('/line/admin')));
    }finally{await w.happyDOM.abort();}
});
