const crypto=require('node:crypto'),router=require('express').Router(),pool=require('../config/db');
const {decrypt,uuid,transaction}=require('../lib/line-core');
function verified(body,signature,secret){if(!Buffer.isBuffer(body)||typeof signature!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(signature))return false;
    const expected=crypto.createHmac('sha256',secret).update(body).digest(),actual=Buffer.from(signature,'base64');return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);}
async function receive(client,channel,events){
    for(const event of events){
        const source=event.source||{},type=source.type,external=type==='user'?source.userId:type==='group'?source.groupId:null;
        if(!external||!((type==='user'&&/^U[0-9a-f]{32}$/.test(external))||(type==='group'&&/^C[0-9a-f]{32}$/.test(external)))||
            typeof event.webhookEventId!=='string'||event.webhookEventId.length>200||!event.webhookEventId||!Number.isSafeInteger(event.timestamp)||
            !['follow','unfollow','join','leave','message','postback'].includes(event.type))continue;
        const at=new Date(event.timestamp);if(!Number.isFinite(at.getTime()))continue;
        const status=event.type==='unfollow'?'blocked':event.type==='leave'?'left':'active';
        if((type==='group'&&status==='blocked')||(type==='user'&&status==='left'))continue;
        const inserted=await client.query(`INSERT INTO line_webhook_events(channel_id,webhook_event_id,event_type,event_at)
            VALUES($1,$2,$3,$4) ON CONFLICT(channel_id,webhook_event_id) DO NOTHING RETURNING id`,[channel.id,event.webhookEventId,event.type,at]);
        if(!inserted.rowCount)continue;
        const row=await client.query(`INSERT INTO line_recipients(channel_id,recipient_type,external_id,connection_status,last_event_at)
            VALUES($1,$2,$3,$4,$5) ON CONFLICT(channel_id,external_id) DO UPDATE SET connection_status=EXCLUDED.connection_status,
            last_event_at=EXCLUDED.last_event_at WHERE line_recipients.last_event_at IS NULL OR line_recipients.last_event_at<=EXCLUDED.last_event_at
            RETURNING id`,[channel.id,type,external,status,at]);
        await client.query("UPDATE line_webhook_events SET recipient_id=$1,status='processed',processed_at=now() WHERE id=$2",[row.rows[0]?.id||null,inserted.rows[0].id]);
    }
}
router.post('/:key',async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{
        const key=uuid(req.params.key),row=(await pool.query(`SELECT c.id,c.channel_id,c.bot_user_id,c.is_active,x.secret_ciphertext,x.receive_enabled
            FROM line_channels c JOIN line_connections x ON x.channel_id=c.id WHERE x.webhook_key=$1`,[key])).rows[0];
        if(!row)return res.status(404).json({success:false});
        if(!verified(req.body,req.headers['x-line-signature'],decrypt(row.secret_ciphertext,row.channel_id+':secret')))return res.status(401).json({success:false});
        const data=JSON.parse(req.body.toString('utf8'));
        if(data.destination!==row.bot_user_id||!Array.isArray(data.events)||data.events.length>100)return res.status(400).json({success:false});
        await transaction(pool,async client=>{
            const current=(await client.query(`SELECT c.is_active,x.receive_enabled FROM line_channels c JOIN line_connections x ON x.channel_id=c.id WHERE c.id=$1 FOR UPDATE OF c,x`,[row.id])).rows[0];
            if(current?.is_active&&current.receive_enabled)await receive(client,row,data.events);
        });res.json({success:true});
    }catch(e){res.status(e.status===400||e instanceof SyntaxError?400:503).json({success:false});}
});
module.exports=router;module.exports.verified=verified;module.exports.receive=receive;
