const assert=require('node:assert/strict');
const {monitorBillingSql,monitorPeriod,closedBookings}=require('../../lib/monitor-billing');
module.exports=async function verify(db){
    await db.exec(`CREATE TABLE customers(id integer PRIMARY KEY,short_name text,customer_name text);
        CREATE TABLE bookings(booking_no text PRIMARY KEY,run_date timestamp,mode text,job_type text,customer_id integer,job_name text);
        CREATE TABLE shipment_operations(order_id text PRIMARY KEY,booking_no text,leg3_completed boolean,overall_status text);
        CREATE TABLE shipment_legs(order_id text,step_no integer,completed boolean,PRIMARY KEY(order_id,step_no));
        CREATE TABLE shipment_containers(order_id text,container_no text);
        CREATE TABLE financials(order_id text PRIMARY KEY,iv_no text,billing_status text);
        INSERT INTO customers VALUES(1,'BFFS','บริษัททดสอบ');
        INSERT INTO bookings VALUES('CURRENT','2026-12-09','EXPORT','CONTAINER',1,'งาน'),('OLD','2026-11-30','EXPORT','CONTAINER',1,'งาน'),
            ('PAID','2026-11-01','EXPORT','CONTAINER',1,'งาน'),('WAITING','2026-10-01','EXPORT','CONTAINER',1,'งาน'),('FUTURE','2027-01-01','EXPORT','CONTAINER',1,'งาน');
        INSERT INTO shipment_operations SELECT 'ORDER'||n,'CURRENT',n<=8,'รอวางบิล' FROM generate_series(1,15)n;
        INSERT INTO shipment_operations VALUES('OLD1','OLD',true,'ปิดงาน'),('PAID1','PAID',true,'ปิดงาน'),('WAIT1','WAITING',false,'ปิดงาน'),('FUT1','FUTURE',true,'ปิดงาน');
        INSERT INTO financials SELECT 'ORDER'||n,'IV1','วางบิลแล้ว' FROM generate_series(1,3)n;
        INSERT INTO financials VALUES('PAID1','IV1','วางบิลแล้ว');
        INSERT INTO shipment_containers VALUES('ORDER1','ตู้1'),('ORDER1','ตู้2');`);
    const period=monitorPeriod({year:'2026',month:'12'});
    async function load(){return closedBookings((await db.query(monitorBillingSql(),[period.start,period.end])).rows,period);}
    let data=await load();assert.deepEqual(data.map(b=>b.booking_no),['OLD']);
    await db.exec(`UPDATE shipment_operations SET leg3_completed=true WHERE booking_no='CURRENT' AND order_id<>'ORDER15';`);
    assert.deepEqual((await load()).map(b=>b.booking_no),['OLD']);
    await db.exec(`UPDATE shipment_operations SET leg3_completed=true WHERE order_id='ORDER15';`);
    data=await load();assert.deepEqual(data.map(b=>b.booking_no),['CURRENT','OLD']);
    assert.deepEqual([data[0].total,data[0].completed,data[0].pending,data[0].billed],[15,15,12,3]);
    // Child legs are authoritative, exactly as on Dispatch/Monitor, even if the parent is stale.
    await db.exec(`INSERT INTO shipment_legs VALUES('ORDER8',5,false),('ORDER15',5,true);`);
    data=await load();assert.deepEqual(data.map(b=>b.booking_no),['OLD']);
    await db.exec(`UPDATE shipment_legs SET completed=true WHERE order_id='ORDER8';`);
    assert.deepEqual((await load()).map(b=>b.booking_no),['CURRENT','OLD']);
    await db.exec(`INSERT INTO financials VALUES('OLD1','IV-OLD','ยกเลิก');`);assert.equal((await load()).length,2);
    await db.exec(`UPDATE financials SET billing_status='วางบิลแล้ว' WHERE order_id='OLD1';`);assert.equal((await load()).length,1);
    return {passed:6};
};
