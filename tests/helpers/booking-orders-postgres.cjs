const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
module.exports=async function verify(db){
    const base=await require('./import-schedule-postgres.cjs')(db);
    await db.exec('CREATE TABLE users(id integer PRIMARY KEY);INSERT INTO users VALUES(1);');
    await db.exec(fs.readFileSync('sql/007-dispatch-workspace.sql','utf8'));
    await db.exec(`INSERT INTO bookings(booking_no,mode,run_date,customer_id,container_count,container_size,job_owner,factory,origin,destination,trip_fee,trans_fee)
        VALUES('EX-ADD','EXPORT','2026-12-18',1,1,'40HC','NKSL','NKSL','ECD','KLN',0,6500);
        INSERT INTO shipment_operations(order_id,booking_no,order_container_size,leg1_driver,leg2_completed,overall_status)
        VALUES('ORD-261218-010','EX-ADD','40HC','EXISTING DRIVER',true,'กำลังเดินทาง');
        INSERT INTO financials(order_id,trans_fee,port_pass_fee,iv_no) VALUES('ORD-261218-010',9999,999,'OLD-IV');`);
    let released=0,failAt=0,financeWrites=0;
    const query=async(sql,args)=>{if(sql.startsWith('INSERT INTO financials')){financeWrites++;if(failAt&&financeWrites===failAt)throw Error('Simulated late finance failure');}return db.query(sql,args);};
    const pool={query,connect:async()=>({query,release(){released++;}})},routes={},router={};
    for(const method of ['get','post','put','delete'])router[method]=(path,...handlers)=>routes[method+' '+path]=handlers.at(-1);
    const context={module:{exports:{}},console:{error(){}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?pool:name==='../lib/session'?{readSession:()=>null,requireAnyPermission:()=>()=>{}}:require('../../'+name.slice(3))};
    vm.runInNewContext(fs.readFileSync('routes/bookings.js','utf8'),context);vm.runInNewContext(fs.readFileSync('routes/booking-orders.js','utf8'),{...context,module:{exports:{}}});
    async function request(key,body={},bookingNo='EX-ADD',search={}){const response={code:200,status(code){this.code=code;return this;},json(body){this.body=body;}};await routes[key]({headers:{},body,params:{bookingNo},query:search,sessionUser:{id:1}},response);return response;}
    const key='post /dispatch/bookings/:bookingNo/orders',body={request_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',quantity:2,container_size:'20DC'};
    let response=await request(key,body);assert.equal(response.body.success,true,response.body.message);const ids=Array.from(response.body.order_ids);
    assert.deepEqual(ids,['ORD-261218-011','ORD-261218-012']);assert.equal(response.body.replayed,false);
    let rows=(await request('get /shipments',{},'',{month:'12',year:'2026'})).body.data.filter(row=>ids.includes(row.order_id));
    assert.equal(rows.length,2);for(const row of rows){assert.equal(row.booking_no,'EX-ADD');assert.equal(row.job_owner,'NKSL');assert.equal(row.factory,'NKSL');assert.equal(row.customer_name,'TEST');assert.equal(row.origin,'ECD');assert.equal(row.destination,'KLN');assert.equal(row.container_size,'20DC');assert.equal(Number(row.trip_fee),0);assert.equal(Number(row.trans_fee),6500);assert.equal(row.leg1_driver,null);assert.equal(row.leg2_completed,false);assert.equal(row.iv_no,null);assert.equal(row.container_1_no,null);}
    let booking=(await db.query("SELECT * FROM bookings WHERE booking_no='EX-ADD'")).rows[0];assert.equal(booking.container_count,3);assert.deepEqual(booking.container_list,[{qty:1,size:'40HC'},{qty:2,size:'20DC'}]);assert.equal(booking.container_size,null);
    // Repeat the exact request as if the first successful response was lost.
    response=await request(key,body);assert.equal(response.body.replayed,true);assert.deepEqual(Array.from(response.body.order_ids),ids);assert.equal((await db.query("SELECT count(*)::integer AS count FROM shipment_operations WHERE booking_no='EX-ADD'")).rows[0].count,3);
    response=await request(key,{...body,quantity:3});assert.equal(response.code,409);
    const old=(await db.query("SELECT s.leg1_driver,s.leg2_completed,f.iv_no,f.trans_fee FROM shipment_operations s JOIN financials f USING(order_id) WHERE order_id='ORD-261218-010'")).rows[0];assert.equal(old.leg1_driver,'EXISTING DRIVER');assert.equal(old.leg2_completed,true);assert.equal(old.iv_no,'OLD-IV');assert.equal(Number(old.trans_fee),9999);
    // A second, later finance write failing must undo the first Order, finance, audit and header as well.
    const before=(await db.query("SELECT (SELECT count(*) FROM shipment_operations)::integer AS orders,(SELECT count(*) FROM financials)::integer AS finances,(SELECT count(*) FROM dispatch_document_audit)::integer AS audits,(SELECT container_count FROM bookings WHERE booking_no='EX-ADD') AS count")).rows;
    financeWrites=0;failAt=2;const retry={...body,request_id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'};response=await request(key,retry);assert.equal(response.code,500);assert.equal(response.body.success,false);
    assert.deepEqual((await db.query("SELECT (SELECT count(*) FROM shipment_operations)::integer AS orders,(SELECT count(*) FROM financials)::integer AS finances,(SELECT count(*) FROM dispatch_document_audit)::integer AS audits,(SELECT container_count FROM bookings WHERE booking_no='EX-ADD') AS count")).rows,before);
    failAt=0;response=await request(key,retry);assert.equal(response.body.success,true,response.body.message);assert.equal(response.body.order_ids.length,2);
    booking=(await db.query("SELECT * FROM bookings WHERE booking_no='EX-ADD'")).rows[0];assert.equal(booking.container_count,5);assert.deepEqual(booking.container_list,[{qty:1,size:'40HC'},{qty:4,size:'20DC'}]);
    // Reload from the read model, not from the create response or local draft rows.
    rows=(await request('get /shipments',{},'',{month:'12',year:'2026'})).body.data.filter(row=>row.booking_no==='EX-ADD');assert.equal(rows.length,5);assert.ok(rows.every(row=>!row.order_id.startsWith('ORD-ADD-')));
    response=await request(key,{...body,request_id:'cccccccc-cccc-cccc-cccc-cccccccccccc'},'MISSING');assert.equal(response.code,404);assert.equal((await db.query('SELECT count(*)::integer AS count FROM dispatch_document_audit')).rows[0].count,4);
    assert.equal(released,6);return {previousDatabaseCases:base.passed,createCases:10,persistedTrips:rows.length,transactionsReleased:released};
};
