const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const core=require('../lib/line-core'),monitor=require('../lib/line-monitor');
test('LINE admin guards only its own endpoints and cannot intercept login or customer sharing',()=>{
    const router=require('express').Router(),guard=()=>{};
    vm.runInNewContext(fs.readFileSync('routes/line-admin.js','utf8'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?{}:name==='../lib/session'?{requirePermission:p=>{assert.equal(p,'admin');return guard;}}:core});
    assert.equal(router.stack.length,5);assert.ok(router.stack.every(layer=>layer.route&&layer.route.stack[0].handle===guard));
    assert.ok(router.stack.every(layer=>layer.route.path.startsWith('/line/')));
});
test('LINE credentials are authenticated ciphertext bound to a channel; missing key fails closed',()=>{
    const saved=process.env.LINE_CREDENTIALS_KEY;
    try{delete process.env.LINE_CREDENTIALS_KEY;assert.throws(()=>core.encrypt('fake','123:token'),/LINE_CREDENTIALS_KEY/);
        process.env.LINE_CREDENTIALS_KEY=Buffer.alloc(32,9).toString('base64');const encrypted=core.encrypt('fake-secret','123:token');
        assert.doesNotMatch(encrypted,/fake-secret/);assert.equal(core.decrypt(encrypted,'123:token'),'fake-secret');assert.throws(()=>core.decrypt(encrypted,'OTHER:token'));
        const parts=encrypted.split('.');parts[3]=Buffer.from('changed').toString('base64');assert.throws(()=>core.decrypt(parts.join('.'),'123:token'));
        assert.equal(new URL(core.shareUrl('abc')).hash,'#abc');
    }finally{if(saved===undefined)delete process.env.LINE_CREDENTIALS_KEY;else process.env.LINE_CREDENTIALS_KEY=saved;}
});
test('LINE webhook accepts only exact signed bytes and supported source IDs',()=>{
    const context={module:{exports:{}},Buffer,require:name=>name==='node:crypto'?crypto:name==='express'?{Router:()=>({post(){}})}:name==='../config/db'?{}:core};
    vm.runInNewContext(fs.readFileSync('routes/line-webhook.js','utf8'),context);const {verified}=context.module.exports;
    const body=Buffer.from('{"events":[], "destination":"test"}'),secret='a'.repeat(32),signature=crypto.createHmac('sha256',secret).update(body).digest('base64');
    assert.equal(verified(body,signature,secret),true);assert.equal(verified(Buffer.from(JSON.stringify(JSON.parse(body))),signature,secret),false);assert.equal(verified(body,'invalid',secret),false);assert.equal(verified(body,signature,'different'),false);
});
test('customer monitor serializes only explicit job fields and retains partial Booking until all Orders close',()=>{
    const rows=[1,2].map(n=>({booking_no:'BK',mode:'EXPORT',order_id:'O'+n,run_date:'2026-12-15',operation:{leg3_completed:n===1,secret:'hidden',trip_fee:999},containers:[{number:'C1',seal:'hidden'}]}));
    let data=monitor.summarize(rows);assert.deepEqual([data[0].completed,data[0].total,data[0].closed],[1,2,false]);assert.doesNotMatch(JSON.stringify(data),/secret|trip_fee|seal|hidden|999/);
    rows[1].operation.leg3_completed=true;assert.equal(monitor.summarize(rows)[0].closed,true);
    assert.throws(()=>monitor.bookingList(['BK','BK']));assert.throws(()=>monitor.bookingList([]));
    const message=monitor.flexMessage('ABC',data,'https://example.com/customer-monitor.html#opaque');assert.equal(message[0].contents.footer.contents[0].action.type,'uri');assert.equal(message[0].type,'flex');
});
test('LINE transaction releases its single client and rolls back without committing on failure',async()=>{
    const calls=[];let released=0;const client={query:async sql=>{calls.push(sql);},release:()=>released++},pool={connect:async()=>client};
    await assert.rejects(core.transaction(pool,async c=>{assert.equal(c,client);await c.query('UPDATE fixture');throw Error('failure');}));assert.deepEqual(calls,['BEGIN','UPDATE fixture','ROLLBACK']);assert.equal(released,1);
});
