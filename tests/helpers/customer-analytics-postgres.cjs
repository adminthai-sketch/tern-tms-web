const assert=require('node:assert/strict');
const {customerSummarySql,customerDetailSql}=require('../../lib/customer-analytics');
// Isolated PostgreSQL fixture; accepts a pg-compatible test database, never a production pool.
module.exports=async function verifyCustomerAnalytics(db){
    await db.exec(`
        CREATE TABLE customers(id integer PRIMARY KEY,short_name text,customer_name text,billing_name text);
        CREATE TABLE bookings(booking_no text PRIMARY KEY,run_date date,customer_id integer,mode text,job_type text,origin text,factory text,destination text,trans_fee numeric);
        CREATE TABLE shipment_operations(order_id text PRIMARY KEY,booking_no text,leg2_plate text,is_drop_only boolean,
            leg1_completed boolean,leg2_completed boolean,leg3_completed boolean,actual_drop_date timestamp,actual_load_date timestamp,actual_return_date timestamp,overall_status text);
        CREATE TABLE shipment_legs(order_id text,step_no integer,plate text,vehicle_type text,PRIMARY KEY(order_id,step_no));
        CREATE TABLE trucks(id integer PRIMARY KEY,plate_number text,vehicle_type text);
        CREATE TABLE financials(order_id text PRIMARY KEY,trans_fee numeric,trip_fee numeric,port_pass_fee numeric,shore_fee numeric,lift_fee numeric,deposit_fee numeric,other_expense numeric,additional_revenue jsonb,iv_no text,ar_no text,billing_status text);
        CREATE TABLE shipment_containers(order_id text,position integer);
        CREATE TABLE shipment_stops(order_id text,position integer);
        INSERT INTO customers VALUES(1,'BFFS','Company One','Billing One'),(2,'BFFS','Company Two','Billing Two'),(3,'OLD','Old Company','Old Billing');
        INSERT INTO trucks VALUES(1,'TRUCK','TERN'),(2,'TRUCK','SHOULD NOT MULTIPLY');
        INSERT INTO bookings VALUES
            ('BK1','2026-12-09',1,'EXPORT','CONTAINER','A','F','B',5000),
            ('BK2','2026-12-10',1,'TRANSFER','CONTAINER','A','F','B',1000),
            ('BK3','2026-12-11',2,'EXPORT','CONTAINER','A','F','C',2000),
            ('PREV','2026-11-09',1,'EXPORT','CONTAINER','A','F','B',4000),
            ('LATE','2026-11-20',1,'EXPORT','CONTAINER','A','F','B',999999),
            ('FUTURE','2026-12-20',1,'EXPORT','CONTAINER','A','F','B',999999),
            ('UNKNOWN','2026-12-15',NULL,'IMPORT','CONTAINER','A','F','C',500),
            ('OLD','2026-11-10',3,'EXPORT','CONTAINER','A','F','B',2500);
        INSERT INTO shipment_operations(order_id,booking_no,leg2_plate,leg1_completed,leg2_completed,leg3_completed) VALUES
            ('O1','BK1','TRUCK',true,true,true),('O2','BK1','TRUCK',true,false,false),('O3','BK2','TRUCK',true,true,false),
            ('O4','BK3','TRUCK',true,true,true),('O5','PREV','TRUCK',true,true,true),('O6','LATE','TRUCK',true,true,true),
            ('O7','FUTURE','TRUCK',true,true,true),('O8','UNKNOWN','TRUCK',true,true,true),('O9','BK1','TRUCK',true,true,false),('O10','OLD','TRUCK',true,true,true);
        UPDATE shipment_operations SET actual_return_date='2026-12-09 18:00' WHERE order_id='O9';
        INSERT INTO shipment_legs VALUES('O1',3,'TRUCK','HISTORICAL TYPE'),('O1',5,'TRUCK','RETURN TYPE');
        INSERT INTO financials(order_id,trans_fee,trip_fee,port_pass_fee,other_expense,additional_revenue,iv_no,ar_no,billing_status) VALUES
            ('O1',0,100,20,0,'[{"amount":100},{"amount":300},{"amount":-1},{"amount":"oops"},{"amount":1.999}]',NULL,NULL,NULL),
            ('O3',1000,0,NULL,NULL,'[]','IV1','AR1','วางบิลแล้ว'),
            ('O4',2000,NULL,NULL,NULL,'[]','IV-CANCEL','AR2','ยกเลิก'),
            ('O8',NULL,NULL,NULL,NULL,'[{"amount":50}]','รอออก IV',NULL,'รอดำเนินการ'),
            ('O9',2000,NULL,NULL,NULL,NULL,'null',NULL,NULL);
        INSERT INTO shipment_containers VALUES('O1',1),('O1',2);
        INSERT INTO shipment_stops VALUES('O1',1),('O1',2),('O1',3);
    `);
    const values=['2026-12-01','2026-12-16','2026-11-01','2026-11-16'];
    const result=await db.query(customerSummarySql(),values);
    const current=result.rows.find(row=>row.customer_id==='1'&&row.period==='current');
    assert.equal(current.trips,4);assert.equal(current.latest_day,'2026-12-10');assert.equal(current.completed_trips,3);assert.equal(current.billed_trips,1);assert.equal(current.pending_trips,2);
    assert.equal(current.base_cents,'800000');assert.equal(current.extra_cents,'40000');assert.equal(current.revenue_cents,'840000');
    assert.equal(current.pending_cents,'240000');assert.equal(current.billed_cents,'100000');assert.equal(current.cost_cents,'12000');assert.equal(current.cost_recorded_trips,2);
    assert.equal(current.routes[0].trips,4);assert.ok(current.vehicle_types.some(row=>row.vehicle_type==='HISTORICAL TYPE'));
    assert.equal(result.rows.find(row=>row.customer_id==='1'&&row.period==='previous').revenue_cents,'400000');
    assert.equal(result.rows.find(row=>row.customer_id==='2').pending_trips,1);assert.equal(result.rows.find(row=>row.customer_id===null).pending_cents,'55000');
    const details=await db.query(customerDetailSql(),[...values,'1',0]);assert.equal(details.rows.length,4);assert.equal(details.rows[0].total,4);
    const zero=details.rows.find(row=>row.order_id==='O1');assert.equal(zero.base_cents,'0');assert.equal(zero.extra_cents,'40000');
    const unknown=await db.query(customerDetailSql(),[...values,null,0]);assert.equal(unknown.rows.length,1);assert.equal(unknown.rows[0].order_id,'O8');
    await db.exec(`INSERT INTO shipment_operations(order_id,booking_no) SELECT 'MORE'||n,'BK1' FROM generate_series(1,51) n;`);
    const first=await db.query(customerDetailSql(),[...values,'1',0]),second=await db.query(customerDetailSql(),[...values,'1',50]);
    assert.equal(first.rows.length,50);assert.equal(second.rows.length,5);assert.equal(first.rows[0].total,55);
    assert.equal(new Set([...first.rows,...second.rows].map(row=>row.order_id)).size,55);
    await db.exec('ALTER TABLE financials DROP COLUMN additional_revenue;');
    const legacy=await db.query(customerSummarySql(),values);assert.equal(legacy.rows.find(row=>row.customer_id==='1'&&row.period==='current').extra_cents,'0');
    return {checks:['no duplicate counts from two containers, many stops, duplicate truck masters','zero rate and multiple additional revenues','completion for EXPORT/IMPORT and TRANSFER','partial billing, cancelled IV and placeholders','matching previous dates, unassigned and same-name customers','historical vehicle type, fallback route/type summaries','50-row pagination without lost or repeated Orders','legacy schema without additional revenue'],rows:result.rows.length};
};
