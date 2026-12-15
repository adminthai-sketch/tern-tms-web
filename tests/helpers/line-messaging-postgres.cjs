const fs=require('node:fs'),assert=require('node:assert/strict');
// Run only against an isolated EMPTY test database. This creates fake TMS tables and fake IDs.
module.exports=async function verifyLineMessagingSchema(db){
    const migration=fs.readFileSync('sql/015-line-messaging.sql','utf8'),checks=[];
    const query=(sql,values=[])=>db.query(sql,values);
    const reject=async(sql,values,code)=>assert.rejects(query(sql,values),error=>error.code===code);
    await db.exec(`CREATE TABLE customers(id integer PRIMARY KEY,name text);CREATE TABLE users(id integer PRIMARY KEY);
        CREATE TABLE bookings(booking_no text PRIMARY KEY);CREATE TABLE financials(order_id text PRIMARY KEY,amount numeric);
        INSERT INTO customers VALUES(1,'Customer A'),(2,'Customer B');INSERT INTO users VALUES(1),(2);
        INSERT INTO bookings VALUES('KEEP-BOOKING');INSERT INTO financials VALUES('KEEP-ORDER',100.25);`);
    await db.exec(migration);
    const tables=await query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'line_%'");assert.equal(tables.rows.length,6);
    const channels=await query("INSERT INTO line_channels(channel_id,name,is_active) VALUES('10001','Test bot A',true),('10002','Test bot B',true) RETURNING id");
    const [ch1,ch2]=channels.rows.map(row=>row.id);
    const uid='U'+'a'.repeat(32),gid='C'+'b'.repeat(32),otherUser='U'+'c'.repeat(32),otherGroup='C'+'d'.repeat(32);
    const pending=(await query("INSERT INTO line_recipients(channel_id,recipient_type,external_id) VALUES($1,'user',$2) RETURNING *",[ch1,uid])).rows[0];
    assert.equal(pending.audience,'unassigned');assert.equal(pending.is_enabled,false);assert.equal(pending.connection_status,'pending');assert.equal(pending.customer_id,null);
    await reject("UPDATE line_recipients SET is_enabled=true WHERE id=$1",[pending.id],'23514');
    await reject("INSERT INTO line_recipients(channel_id,recipient_type,external_id) VALUES($1,'group',$2)",[ch1,uid],'23514');
    await reject("INSERT INTO line_recipients(channel_id,recipient_type,external_id) VALUES($1,'user','searchable-line-id')",[ch1],'23514');
    await reject("INSERT INTO line_recipients(channel_id,recipient_type,external_id) VALUES($1,'user',$2)",[ch1,uid],'23505');
    await query("INSERT INTO line_recipients(channel_id,recipient_type,external_id) VALUES($1,'user',$2)",[ch2,uid]);
    checks.push('new friends default to unassigned and disabled; IDs are typed and unique per bot');

    await query("UPDATE line_recipients SET audience='internal',connection_status='active',label='Internal person' WHERE id=$1",[pending.id]);
    await query("UPDATE line_recipients SET is_enabled=true,approved_by=1,approved_at=CURRENT_TIMESTAMP WHERE id=$1",[pending.id]);
    async function recipient(type,id,audience,customer){return (await query(`INSERT INTO line_recipients(channel_id,recipient_type,external_id,audience,customer_id,connection_status,is_enabled,approved_by,approved_at)
        VALUES($1,$2,$3,$4,$5,'active',true,1,CURRENT_TIMESTAMP) RETURNING *`,[ch1,type,id,audience,customer])).rows[0];}
    const internalGroup=await recipient('group',gid,'internal',null),customerUser=await recipient('user',otherUser,'customer',1),customerGroup=await recipient('group',otherGroup,'customer',1);
    await reject("INSERT INTO line_recipients(channel_id,recipient_type,external_id,audience) VALUES($1,'user',$2,'customer')",[ch1,'U'+'e'.repeat(32)],'23514');
    assert.equal((await query('SELECT count(*)::integer AS count FROM line_recipients WHERE customer_id=1')).rows[0].count,2);
    await query("INSERT INTO line_subscriptions(recipient_id,message_kind,send_mode,local_send_time,is_enabled) VALUES($1,'internal_daily_report','daily','19:30',true)",[internalGroup.id]);
    await query("INSERT INTO line_subscriptions(recipient_id,message_kind,send_mode,is_enabled) VALUES($1,'customer_job_update','on_event',true)",[customerUser.id]);
    await reject("INSERT INTO line_subscriptions(recipient_id,message_kind,is_enabled) VALUES($1,'internal_daily_report',true)",[customerUser.id],'23514');
    await reject("INSERT INTO line_subscriptions(recipient_id,message_kind,is_enabled) VALUES($1,'customer_billing_notice',true)",[internalGroup.id],'23514');
    await reject("INSERT INTO line_subscriptions(recipient_id,message_kind,send_mode) VALUES($1,'customer_billing_notice','daily')",[customerUser.id],'23514');
    checks.push('one customer supports several users/groups; subscriptions separate internal reports from customer messages');

    async function enqueue(target,kind,key,overrides={}){
        const row={...target,...overrides};
        return (await query(`INSERT INTO line_message_jobs(recipient_id,channel_id,recipient_type,external_id,audience,customer_id,message_kind,idempotency_key,messages,requested_by)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,1) RETURNING *`,[target.id,row.channel_id,row.recipient_type,row.external_id,row.audience,row.customer_id,kind,key,JSON.stringify([{type:'text',text:'Isolated test only'}])])).rows[0];
    }
    const internalUser=(await query('SELECT * FROM line_recipients WHERE id=$1',[pending.id])).rows[0];
    const jobs=[await enqueue(internalUser,'internal_daily_report','daily-1'),await enqueue(internalGroup,'internal_daily_report','daily-1'),
        await enqueue(customerUser,'customer_job_update','job-1'),await enqueue(customerGroup,'customer_billing_notice','bill-1')];
    assert.equal(new Set(jobs.map(job=>job.retry_key)).size,4);
    await assert.rejects(enqueue(customerUser,'internal_daily_report','bad-kind'),e=>e.code==='23514');
    await assert.rejects(enqueue(internalGroup,'customer_job_update','bad-audience'),e=>e.code==='23514');
    await assert.rejects(enqueue(customerUser,'customer_job_update','bad-customer',{customer_id:2}),e=>e.code==='23514');
    await assert.rejects(enqueue(customerGroup,'customer_job_update','bad-bot',{channel_id:ch2}),e=>e.code==='23514');
    await assert.rejects(enqueue(customerUser,'customer_job_update','job-1'),e=>e.code==='23505');
    await reject("UPDATE line_message_jobs SET messages='[]' WHERE id=$1",[jobs[0].id],'23514');
    checks.push('both recipient types queue safely; cross-customer/bot mismatches and duplicate messages are rejected');

    await query(`UPDATE line_message_jobs SET status='processing',locked_until=CURRENT_TIMESTAMP+interval '1 minute',attempt_count=1,
        first_attempt_at=CURRENT_TIMESTAMP,retry_deadline_at=CURRENT_TIMESTAMP+interval '24 hours' WHERE id=$1`,[jobs[0].id]);
    await reject("UPDATE line_message_jobs SET retry_deadline_at=retry_deadline_at+interval '24 hours' WHERE id=$1",[jobs[0].id],'23514');
    await query("INSERT INTO line_message_attempts(message_job_id,attempt_no,result,http_status) VALUES($1,1,'accepted',200)",[jobs[0].id]);
    await query("UPDATE line_message_jobs SET status='accepted',accepted_at=CURRENT_TIMESTAMP,provider_request_id='FAKE-REQUEST' WHERE id=$1",[jobs[0].id]);
    await reject("UPDATE line_message_jobs SET status='queued' WHERE id=$1",[jobs[0].id],'23514');
    await reject("INSERT INTO line_message_attempts(message_job_id,attempt_no,result,http_status) VALUES($1,1,'accepted',200)",[jobs[0].id],'23505');
    checks.push('retry key stays stable; accepted jobs cannot be resent and attempt logs cannot be duplicated');

    await query("INSERT INTO line_webhook_events(channel_id,webhook_event_id,recipient_id,event_type,event_at,status,processed_at) VALUES($1,'TEST-EVENT',$2,'follow',CURRENT_TIMESTAMP,'processed',CURRENT_TIMESTAMP)",[ch1,customerUser.id]);
    await reject("INSERT INTO line_webhook_events(channel_id,webhook_event_id,event_type,event_at) VALUES($1,'TEST-EVENT','follow',CURRENT_TIMESTAMP)",[ch1],'23505');
    await reject("INSERT INTO line_webhook_events(channel_id,webhook_event_id,recipient_id,event_type,event_at) VALUES($1,'WRONG-BOT',$2,'follow',CURRENT_TIMESTAMP)",[ch2,customerUser.id],'23503');
    checks.push('webhook redeliveries deduplicate by bot and event ID without storing raw messages or tokens');

    await query("UPDATE line_recipients SET connection_status='blocked' WHERE id=$1",[customerUser.id]);
    const blocked=(await query('SELECT * FROM line_recipients WHERE id=$1',[customerUser.id])).rows[0];assert.equal(blocked.is_enabled,false);
    assert.equal((await query('SELECT is_enabled FROM line_subscriptions WHERE recipient_id=$1',[customerUser.id])).rows[0].is_enabled,false);
    assert.equal((await query('SELECT status FROM line_message_jobs WHERE id=$1',[jobs[2].id])).rows[0].status,'cancelled');
    await assert.rejects(enqueue(blocked,'customer_job_update','blocked-1'),e=>e.code==='23514');
    await query("UPDATE line_recipients SET customer_id=2 WHERE id=$1",[customerGroup.id]);
    const reassigned=(await query('SELECT * FROM line_recipients WHERE id=$1',[customerGroup.id])).rows[0];assert.equal(reassigned.is_enabled,false);assert.equal(reassigned.approved_at,null);
    assert.equal((await query('SELECT status FROM line_message_jobs WHERE id=$1',[jobs[3].id])).rows[0].status,'cancelled');
    await reject('UPDATE line_recipients SET external_id=$1 WHERE id=$2',['U'+'e'.repeat(32),customerGroup.id],'23514');
    checks.push('blocking and customer reassignment pause sends, disable subscriptions and cancel queued jobs');

    await query('UPDATE line_channels SET is_active=false WHERE id=$1',[ch1]);
    assert.equal((await query('SELECT status FROM line_message_jobs WHERE id=$1',[jobs[1].id])).rows[0].status,'cancelled');
    assert.equal((await query('SELECT is_enabled FROM line_subscriptions WHERE recipient_id=$1',[internalGroup.id])).rows[0].is_enabled,false);
    await assert.rejects(enqueue(internalGroup,'internal_daily_report','disabled-channel'),e=>e.code==='23514');
    checks.push('turning a bot off pauses subscriptions and queued sends while preserving accepted history');

    await query('DELETE FROM users WHERE id=1');
    assert.equal((await query('SELECT requested_by FROM line_message_jobs WHERE id=$1',[jobs[0].id])).rows[0].requested_by,null);
    await db.exec(migration);
    assert.equal((await query('SELECT count(*)::integer AS count FROM line_message_jobs')).rows[0].count,4);
    assert.equal((await query('SELECT status FROM line_message_jobs WHERE id=$1',[jobs[0].id])).rows[0].status,'accepted');
    assert.equal((await query('SELECT count(*)::integer AS count FROM bookings')).rows[0].count,1);
    assert.equal((await query('SELECT amount::text FROM financials')).rows[0].amount,'100.25');
    checks.push('migration reruns preserve bindings, approvals and history; old Booking and financial records stay unchanged');
    return {tables:tables.rows.map(row=>row.table_name).sort(),checks};
};
