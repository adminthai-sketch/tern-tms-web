const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const dates=require('../../public/js/import-dates');
module.exports=async function verify(db){
    const money=['trip_fee','trans_fee','port_pass_fee','shore_fee','lift_fee','deposit_fee','advance_fee','other_expense'];
    const legacy=[['leg1','appointment'],['drop1','location'],['leg2','appointment'],['drop2','location'],['leg3','appointment']].flatMap(([prefix,extra])=>[`${prefix}_plate text`,`${prefix}_driver text`,`${prefix}_completed boolean DEFAULT false`,`${prefix}_${extra} ${extra==='appointment'?'timestamp':'text'}`]);
    await db.exec(`CREATE TABLE customers(id integer PRIMARY KEY,short_name text);
        INSERT INTO customers VALUES(1,'TEST');
        CREATE TABLE bookings(id serial PRIMARY KEY,booking_no text UNIQUE,mode text,booking_date date,run_date date,job_name text,customer_id integer,container_count integer,
            origin text,destination text,agent text,cy_date timestamp,vgm_cutoff timestamp,cutoff_time timestamp,load_date timestamp,open_gate timestamp,rent_cutoff timestamp,demurrage timestamp,unload_date timestamp,return_date timestamp,
            job_type text,price_type text,trip_fee numeric,trans_fee numeric,container_size text,job_owner text,factory text,container_list jsonb,updated_at timestamp DEFAULT now());
        CREATE TABLE shipment_operations(order_id varchar(50) PRIMARY KEY,booking_no text REFERENCES bookings(booking_no),overall_status text,order_container_size text,updated_at timestamp DEFAULT now(),pop_no text,
            actual_drop_date timestamp,actual_load_date timestamp,actual_return_date timestamp,order_vgm_cutoff timestamp,order_return_cutoff timestamp,${legacy.join(',')});
        CREATE TABLE financials(order_id text PRIMARY KEY,${money.map(key=>key+' numeric').join(',')},iv_no text,ar_no text,additional_revenue jsonb);
        CREATE TABLE shipment_legs(order_id text,step_no integer,plate text,driver text,completed boolean,appointment timestamp,location text,activity_status text,activity_updated_at timestamp,PRIMARY KEY(order_id,step_no));
        CREATE TABLE shipment_containers(order_id text,container_position integer,container_no text,seal_no text,tare numeric,max_gross numeric,pop_no text,PRIMARY KEY(order_id,container_position));
        CREATE TABLE shipment_stops(order_id text,stop_id text,segment text,position integer,completed boolean,released_at timestamp);`);
    const migration=fs.readFileSync('sql/017-import-detention.sql','utf8');await db.exec(migration);
    const routes={},router={};for(const method of ['get','post','put','delete'])router[method]=(path,handler)=>routes[method+' '+path]=handler;
    let released=0,failContainer=false;
    const query=async(sql,args)=>{if(failContainer&&sql.includes('INSERT INTO shipment_containers'))throw Error('Simulated container failure');return db.query(sql,args);};
    const pool={query,connect:async()=>({query,release(){released++;}})};
    vm.runInNewContext(fs.readFileSync('routes/bookings.js','utf8'),{console:{error(){}},module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?pool:name==='../lib/session'?{readSession:()=>null}:require('../../'+name.slice(3))});
    async function request(key,body={},params={},search={}){const response={code:200,status(code){this.code=code;return this;},json(result){this.body=result;}};await routes[key]({headers:{},body,params,query:search},response);return response;}
    const header={booking_no:'IM-TEST',mode:'IMPORT',run_date:'2026-12-18',customer_id:1,container_count:2,container_size:'40HC',unload_date:'2026-12-30T10:30',detention_manual:false,import_return_actual_at:'2027-01-02T14:00'};
    let response=await request('post /bookings/header',header);assert.equal(response.body.success,true,response.body.message);
    let booking=(await db.query('SELECT * FROM bookings')).rows[0];assert.equal(booking.detention_date,'2027-01-02');assert.equal(booking.import_return_actual_at,'2027-01-02T14:00:00');assert.equal(booking.return_date,null);
    await request('put /bookings/:id',{detention_date:'2027-01-06',detention_manual:true},{id:String(booking.id)});
    await request('put /bookings/:id',{unload_date:'2027-01-03T11:00'},{id:String(booking.id)});
    booking=(await db.query('SELECT * FROM bookings')).rows[0];assert.equal(booking.detention_date,'2027-01-06');assert.equal(booking.detention_manual,true);
    await request('put /bookings/:id',{detention_manual:false},{id:String(booking.id)});
    booking=(await db.query('SELECT * FROM bookings')).rows[0];assert.equal(booking.detention_date,'2027-01-06');assert.equal(booking.detention_manual,false);
    const ids=(await db.query('SELECT order_id FROM shipment_operations ORDER BY order_id')).rows.map(row=>row.order_id);
    response=await request('post /shipments',{dispatch_patch:true,data:[{order_id:ids[1],leg2_appointment:'2027-01-10T09:30',order_rent_date:'2026-12-17',order_demurrage:'2026-12-19T11:00'}]});assert.equal(response.body.success,true,response.body.message);
    let rows=(await request('get /shipments',{}, {},{month:'12',year:'2026'})).body.data;
    assert.equal(dates.detention(rows[0]),'2027-01-06');assert.equal(dates.detention(rows[1]),'2027-01-13');assert.equal(rows[1].actual_return_date,null);
    await request('post /shipments',{dispatch_patch:true,data:[{order_id:ids[1],order_detention_date:'2027-01-20'}]});
    await request('post /shipments',{dispatch_patch:true,data:[{order_id:ids[1],leg2_driver:'NEW DRIVER',leg2_appointment:'2027-01-12T10:00'}]});
    rows=(await request('get /shipments',{}, {},{month:'12',year:'2026'})).body.data;
    assert.equal(dates.detention(rows[1]),'2027-01-20');assert.equal(rows[1].order_rent_date,'2026-12-17');assert.equal(rows[1].leg2_driver,'NEW DRIVER');assert.equal(rows[0].leg2_driver,null);
    await request('post /shipments',{dispatch_patch:true,data:[{order_id:ids[1],order_detention_date:null}]});
    rows=(await request('get /shipments',{}, {},{month:'12',year:'2026'})).body.data;assert.equal(dates.detention(rows[1]),null);
    await request('post /shipments',{dispatch_patch:true,data:[{order_id:ids[1],order_detention_manual:false}]});
    rows=(await request('get /shipments',{}, {},{month:'12',year:'2026'})).body.data;assert.equal(dates.detention(rows[1]),'2027-01-15');
    const before=await db.query('SELECT order_id,order_rent_date,leg2_driver FROM shipment_operations ORDER BY order_id');
    failContainer=true;response=await request('post /shipments',{dispatch_patch:true,data:[{order_id:ids[0],order_rent_date:'2026-12-25'},{order_id:ids[1],leg2_driver:'ROLLBACK',container_1_no:'TEST'}]});
    assert.equal(response.code,500);assert.equal(response.body.success,false);failContainer=false;
    assert.deepEqual((await db.query('SELECT order_id,order_rent_date,leg2_driver FROM shipment_operations ORDER BY order_id')).rows,before.rows);
    response=await request('post /shipments',{dispatch_patch:true,data:[{order_id:ids[0],actual_return_date:'2027-01-14T14:00'}]});assert.equal(response.body.success,true,response.body.message);
    const completed=(await db.query('SELECT * FROM shipment_operations WHERE order_id=$1',[ids[0]])).rows[0];assert.equal(completed.leg3_completed,true);assert.equal(completed.overall_status,'รอวางบิล');
    await db.exec(migration);assert.equal((await db.query('SELECT detention_manual FROM bookings')).rows[0].detention_manual,false);
    assert.ok(released>=10);return {passed:12,orders:ids.length,transactionsReleased:released};
};
