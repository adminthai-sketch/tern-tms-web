const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const register=require('../lib/admin-master-writers');
const {AdminMasterStore}=require('../public/js/admin-master-store');
const response=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;}});
function api(options={}){
    const handlers={},calls=[];let released=0;
    const client={async query(sql,args){
        calls.push([sql,args]);
        // A legacy master schema may have no unique natural-name index or updated_at column.
        if(sql.includes('ON CONFLICT'))throw Object.assign(Error('No matching unique constraint'),{code:'42P10'});
        if(options.query){const result=await options.query(sql,args);if(result!==undefined)return result;}
        if(sql.includes('information_schema'))return {rows:(options.timestamps||[]).map(table_name=>({table_name}))};
        if(sql.startsWith('UPDATE')||sql.startsWith('INSERT'))return {rows:[{id:10}]};
        return {rows:[]};
    },release(){released++;}};
    register({post:(path,handler)=>handlers[path]=handler},{async connect(){if(options.connectError)throw Error('offline');return client;}});
    return {calls,get released(){return released;},async save(path,data,deletedIds=[]){const res=response();await handlers[path]({body:{data,deletedIds}},res);return res;}};
}
test('trucks save with free-text vehicle types and all details without requiring a natural-key index or updated_at',async()=>{
    const app=api();const res=await app.save('/trucks',[[null,'71-TEST','TERN-10','ACTIVE','ISUZU','MODEL A']]);
    assert.equal(res.body.success,true);assert.equal(app.released,1);
    const insert=app.calls.find(([sql])=>sql.startsWith('INSERT INTO trucks'));
    assert.deepEqual(insert[1],['71-TEST','TERN-10','ACTIVE','ISUZU','MODEL A']);
    assert.equal(app.calls.at(-1)[0],'COMMIT');
});
test('existing truck details update by ID and use a modification timestamp only when that column exists',async()=>{
    for(const timestamps of [[],['trucks']]){
        const app=api({timestamps}),res=await app.save('/trucks',[[7,'71-TEST','CUSTOM','INACTIVE','NEW BRAND','NEW MODEL']]);
        assert.equal(res.body.success,true);
        const [sql,args]=app.calls.find(([sql])=>sql.startsWith('UPDATE trucks'));
        assert.equal(sql.includes('updated_at='),timestamps.length>0);assert.equal(args.at(-1),7);assert.equal(args[4],'NEW MODEL');
    }
});
test('a new row matching one existing driver updates nickname and phone instead of duplicating it',async()=>{
    const app=api({query:sql=>sql.startsWith('SELECT id FROM drivers')?{rows:[{id:12}]}:undefined});
    const res=await app.save('/driver_info',[[null,'คนขับ A','ชื่อเล่นใหม่','0811111111','ACTIVE']]);
    assert.equal(res.body.success,true);assert.ok(!app.calls.some(([sql])=>sql.startsWith('INSERT')));
    assert.deepEqual(app.calls.find(([sql])=>sql.startsWith('UPDATE drivers'))[1],['คนขับ A','ชื่อเล่นใหม่','0811111111','ACTIVE',12]);
});
test('missing fields or invalid delete IDs are rejected before connecting or deleting anything',async()=>{
    for(const [data,deleted]of [[[[null,'71-TEST','','ACTIVE']],[]],[[[1,'71-TEST','TYPE','ACTIVE']],['1x']]]){
        const app=api(),res=await app.save('/trucks',data,deleted);
        assert.equal(res.code,400);assert.equal(app.calls.length,0);assert.equal(app.released,0);
    }
});
test('late write failures roll back requested deletes and all rows, then release the same client',async()=>{
    let inserts=0;const app=api({query:sql=>{
        if(sql.startsWith('INSERT')&&++inserts===2)throw Object.assign(Error('constraint'),{code:'23514'});
    }});
    const res=await app.save('/trucks',[[null,'ONE','TYPE','ACTIVE'],[null,'TWO','TYPE','ACTIVE']],[5]);
    assert.equal(res.body.success,false);assert.equal(res.code,400);assert.equal(app.calls.at(-1)[0],'ROLLBACK');
    assert.ok(!app.calls.some(([sql])=>sql==='COMMIT'));assert.equal(app.released,1);
});
test('connection errors return a truthful failure and referenced vehicle deletions return a helpful conflict',async()=>{
    const offline=api({connectError:true});const res=await offline.save('/trucks',[[1,'ONE','TYPE','ACTIVE']]);
    assert.equal(res.code,503);assert.equal(res.body.success,false);assert.equal(offline.released,0);
    const linked=api({query:sql=>{if(sql.startsWith('DELETE'))throw Object.assign(Error('referenced'),{code:'23503'});}});
    const conflict=await linked.save('/trucks',[],[1]);assert.equal(conflict.code,409);assert.match(conflict.body.message,/ปิดใช้งาน/);
    assert.equal(linked.calls.at(-1)[0],'ROLLBACK');assert.equal(linked.released,1);
});
test('saving a filtered rate updates its ID and zero amounts without deleting other rates',async()=>{
    const app=api({query:sql=>sql==='SELECT id FROM customers WHERE short_name=$1'?{rows:[{id:3}]}:undefined});
    const res=await app.save('/rates',[[8,'CUS','JOB','A','B','EXPORT',1,'CONTAINER',0,0,0,0,7500,0,0,0]]);
    assert.equal(res.body.success,true);assert.ok(!app.calls.some(([sql])=>sql.startsWith('DELETE FROM rates')));
    const [,args]=app.calls.find(([sql])=>sql.startsWith('UPDATE rates'));
    assert.equal(args[0],3);assert.equal(args[7],0);assert.equal(args.at(-1),8);
});
test('customer zero-day credit, user edits and boolean role permissions keep their intended values',async()=>{
    const customers=api();assert.equal((await customers.save('/customers',[[2,'C2','บริษัท','CUS','ชื่อบิล','','ที่อยู่\nบรรทัดสอง','',0]])).body.success,true);
    assert.equal(customers.calls.find(([sql])=>sql.startsWith('UPDATE customers'))[1][7],0);
    const roles=api();assert.equal((await roles.save('/roles',[[1,'Operation',true,false,true,false,false]])).body.success,true);
    assert.deepEqual(roles.calls.find(([sql])=>sql.startsWith('UPDATE roles'))[1][1],{monitor:true,booking:false,dispatch:true,billing:false,admin:false});
    const users=api({query:sql=>sql.startsWith('SELECT id FROM roles')?{rows:[{id:1}]}:undefined});
    assert.equal((await users.save('/users',[[1,'existing','Name','mail@example.test','Operation','ACTIVE']])).body.success,true);
    assert.ok(!users.calls.find(([sql])=>sql.startsWith('UPDATE users'))[0].includes('password_hash'));
});
test('searching and adding preserve hidden unsaved rows; only changed records enter the save payload',()=>{
    const store=new AdminMasterStore(3,[[1,'TRUCK A','OLD A'],[2,'TRUCK B','OLD B']]);
    let rows=store.rows();rows[0][2]='NEW A';store.capture(structuredClone(rows));
    const visible=store.rows('TRUCK B');visible[0][2]='NEW B';store.capture(visible);
    const added=[null,'NEW TRUCK','TYPE'];const writes=store.capture([added]);
    assert.equal(writes.length,1);assert.equal(store.rows().length,3);
    assert.deepEqual(store.payload(),[[1,'TRUCK A','NEW A'],[2,'TRUCK B','NEW B'],[null,'NEW TRUCK','TYPE']]);
    store.capture(store.rows('NO MATCH'));assert.equal(store.payload().length,3);
    assert.equal(store.remove('id:2'),2);assert.equal(store.rows().length,2);
});
test('master read failures no longer masquerade as a successful empty vehicle or customer table',async()=>{
    const routes={},router={};for(const method of ['get','post'])router[method]=(path,handler)=>routes[method+' '+path]=handler;
    const pool={query:async()=>{throw Error('offline');}};
    vm.runInNewContext(fs.readFileSync('routes/admin.js','utf8'),{module:{exports:{}},require:name=>
        name==='express'?{Router:()=>router}:name==='crypto'?require('crypto'):name.includes('session')?{requirePermission:()=>()=>{}}:name.includes('admin-master-writers')?register:pool});
    for(const path of ['/trucks','/driver_info','/customers']){const res=response();await routes['get '+path]({},res);assert.equal(res.code,503);assert.equal(res.body.success,false);}
});
