const {error,transaction,decrypt,lineRequest}=require('./line-core');
const {readShare,shareMessage}=require('./line-shares');
async function sendShare(pool,shareId,actor){
    const reservation=await transaction(pool,async client=>{
        const data=await readShare(client,shareId);
        if(data.expired)return {expired:true};
        if(!data.channel.send_enabled)throw error('ช่องทางนี้ยังปิดการส่งข้อความ เปิดได้ในเมนูเชื่อมต่อ LINE',409);
        const {messages}=shareMessage(data),r=data.recipient;
        // One durable retry key per share. Never create a new key after an uncertain send result.
        await client.query(`INSERT INTO line_message_jobs(recipient_id,channel_id,recipient_type,external_id,audience,customer_id,message_kind,idempotency_key,messages,requested_by)
            VALUES($1,$2,$3,$4,'customer',$5,'customer_job_update',$6,$7::jsonb,$8) ON CONFLICT(recipient_id,idempotency_key) DO NOTHING`,[r.id,r.channel_id,r.recipient_type,r.external_id,r.customer_id,'customer-share:'+shareId,JSON.stringify(messages),actor]);
        const job=(await client.query('SELECT * FROM line_message_jobs WHERE recipient_id=$1 AND idempotency_key=$2 FOR UPDATE',[r.id,'customer-share:'+shareId])).rows[0];
        if(job.status==='accepted')return {accepted:true};
        if(job.status==='cancelled')throw error('รายการส่งนี้ถูกยกเลิกแล้ว',409);
        if(job.locked_until&&new Date(job.locked_until).getTime()>Date.now())throw error('กำลังส่งข้อความนี้ กรุณารอสักครู่',409);
        if(job.retry_deadline_at&&new Date(job.retry_deadline_at).getTime()<=Date.now())throw error('เกินเวลาลองส่งซ้ำ กรุณาตรวจสอบผลใน LINE ก่อนสร้างลิงก์ใหม่',409);
        const claimed=(await client.query(`UPDATE line_message_jobs SET status='processing',attempt_count=attempt_count+1,
            first_attempt_at=COALESCE(first_attempt_at,now()),retry_deadline_at=COALESCE(retry_deadline_at,now()+interval '24 hours'),
            locked_until=now()+interval '30 seconds' WHERE id=$1 RETURNING *`,[job.id])).rows[0];
        await client.query("INSERT INTO line_message_attempts(message_job_id,attempt_no,result) VALUES($1,$2,'unknown')",[job.id,claimed.attempt_count]);
        return {job:claimed,token:decrypt(data.channel.token_ciphertext,data.channel.channel_id+':token')};
    });
    if(reservation.expired)throw error('งานเสร็จสิ้นแล้ว ลิงก์นี้หมดอายุ',410);
    if(reservation.accepted)return {accepted:true,already_sent:true};
    const {job,token}=reservation;let accepted=false,status=null,requestId=null,result='unknown';
    try{
        const response=await lineRequest('/v2/bot/message/push',token,{method:'POST',headers:{'Content-Type':'application/json','X-Line-Retry-Key':job.retry_key},body:JSON.stringify({to:job.external_id,messages:job.messages})});
        status=response.status;accepted=response.ok||(status===409&&!!response.headers.get('x-line-accepted-request-id'));
        requestId=response.headers.get('x-line-accepted-request-id')||response.headers.get('x-line-request-id');
        result=accepted?'accepted':status===429||status>=500?'retryable_failure':'permanent_failure';
    }catch{}
    await transaction(pool,async client=>{
        await client.query('SELECT id FROM line_channels WHERE id=$1 FOR SHARE',[job.channel_id]);
        await client.query('SELECT id FROM line_recipients WHERE id=$1 FOR SHARE',[job.recipient_id]);
        await client.query('SELECT id FROM line_message_jobs WHERE id=$1 FOR UPDATE',[job.id]);
        await client.query(`UPDATE line_message_jobs SET status=$1,accepted_at=CASE WHEN $2 THEN now() ELSE NULL END,
            locked_until=NULL,provider_request_id=$3,last_error_code=$4 WHERE id=$5`,[accepted?'accepted':'failed',accepted,requestId,accepted?null:status?'LINE_HTTP_'+status:'LINE_RESULT_UNKNOWN',job.id]);
        await client.query('UPDATE line_message_attempts SET result=$1,http_status=$2,provider_request_id=$3 WHERE message_job_id=$4 AND attempt_no=$5',[result,status,requestId,job.id,job.attempt_count]);
    });
    return {accepted};
}
module.exports={sendShare};
