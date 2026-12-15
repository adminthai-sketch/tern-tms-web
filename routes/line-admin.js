const router=require('express').Router(),pool=require('../config/db');
const {requirePermission}=require('../lib/session');
const {error,encrypt,decrypt,id,uuid,publicBase,fail,transaction,lineRequest,masterKey}=require('../lib/line-core');
const admin=requirePermission('admin');
router.get('/line/admin',admin,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{
        const channels=await pool.query(`SELECT c.id,c.channel_id,c.name,c.bot_user_id,c.basic_id,c.is_active,
            x.webhook_key,x.receive_enabled,x.send_enabled,x.verified_at,x.updated_at,
            x.token_ciphertext IS NOT NULL AS has_token,x.secret_ciphertext IS NOT NULL AS has_secret
            FROM line_channels c LEFT JOIN line_connections x ON x.channel_id=c.id ORDER BY c.id`);
        const recipients=await pool.query(`SELECT r.id,r.channel_id,r.recipient_type,r.external_id,r.display_name,r.label,r.audience,r.customer_id,
            r.connection_status,r.is_enabled,r.last_event_at,c.name AS channel_name FROM line_recipients r JOIN line_channels c ON c.id=r.channel_id ORDER BY r.created_at DESC LIMIT 1000`);
        const customers=await pool.query('SELECT id,short_name,customer_name FROM customers ORDER BY short_name,customer_name');
        let configured=true;try{masterKey();}catch{configured=false;}
        res.json({success:true,configured,channels:channels.rows.map(c=>({...c,webhook_url:c.webhook_key?publicBase()+'/api/line/webhook/'+c.webhook_key:''})),recipients:recipients.rows,customers:customers.rows});
    }catch(e){fail(res,e);}
});
router.post('/line/channels',admin,async(req,res)=>{
    try{
        masterKey();const b=req.body,recordId=b.id?id(b.id):null,name=String(b.name||'').trim(),channel=String(b.channel_id||'');
        if(!name||name.length>200||!/^\d{1,30}$/.test(channel)||typeof b.receive_enabled!=='boolean'||typeof b.send_enabled!=='boolean'||typeof b.is_active!=='boolean')throw error('กรอกชื่อ Channel ID และตัวเลือกให้ครบ');
        const before=recordId?(await pool.query('SELECT c.*,x.*,c.channel_id AS external_channel FROM line_channels c LEFT JOIN line_connections x ON x.channel_id=c.id WHERE c.id=$1',[recordId])).rows[0]:null;
        if(recordId&&!before)throw error('ไม่พบช่องทาง LINE',404);
        const aad=channel,token=typeof b.token==='string'&&b.token.trim()?b.token.trim():before?.token_ciphertext?decrypt(before.token_ciphertext,aad+':token'):'',secret=typeof b.secret==='string'&&b.secret.trim()?b.secret.trim():before?.secret_ciphertext?decrypt(before.secret_ciphertext,aad+':secret'):'';
        if(!token||token.length>4096||!/^[0-9a-fA-F]{32}$/.test(secret))throw error('กรอก access token และ Channel secret ให้ถูกต้อง');
        if(before&&before.external_channel!==channel)throw error('Channel ID เปลี่ยนไม่ได้ กรุณาเพิ่มช่องทางใหม่',409);
        const response=await lineRequest('/v2/bot/info',token);
        if(!response.ok)throw error('ตรวจบัญชี OA ไม่ผ่าน กรุณาตรวจ Channel access token',400);
        const bot=await response.json();if(!/^U[0-9a-f]{32}$/.test(bot.userId))throw error('LINE ส่งข้อมูลบัญชีที่ไม่ถูกต้อง',503);
        if(before?.bot_user_id&&before.bot_user_id!==bot.userId)throw error('Token เป็นคนละ OA กับช่องทางเดิม กรุณาเพิ่มช่องทางใหม่',409);
        const saved=await transaction(pool,async client=>{
            if(before){await client.query('SELECT id FROM line_channels WHERE id=$1 FOR UPDATE',[recordId]);const lock=(await client.query('SELECT updated_at FROM line_connections WHERE channel_id=$1 FOR UPDATE',[recordId])).rows[0];
                if(before.token_ciphertext&&String(lock?.updated_at)!==String(before.updated_at))throw error('มีการแก้ไขช่องทางนี้แล้ว กรุณาโหลดใหม่',409);}
            const row=before?(await client.query('UPDATE line_channels SET name=$1,bot_user_id=$2,basic_id=$3,is_active=$4 WHERE id=$5 RETURNING id',[name,bot.userId,bot.basicId||null,b.is_active,recordId])).rows[0]:
                (await client.query('INSERT INTO line_channels(channel_id,name,bot_user_id,basic_id,is_active) VALUES($1,$2,$3,$4,$5) RETURNING id',[channel,name,bot.userId,bot.basicId||null,b.is_active])).rows[0];
            await client.query(`INSERT INTO line_connections(channel_id,token_ciphertext,secret_ciphertext,receive_enabled,send_enabled,updated_by)
                VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(channel_id) DO UPDATE SET token_ciphertext=EXCLUDED.token_ciphertext,
                secret_ciphertext=EXCLUDED.secret_ciphertext,receive_enabled=EXCLUDED.receive_enabled,send_enabled=EXCLUDED.send_enabled,
                updated_by=EXCLUDED.updated_by,updated_at=now(),verified_at=now()`,[row.id,encrypt(token,aad+':token'),encrypt(secret,aad+':secret'),b.receive_enabled,b.send_enabled,req.sessionUser.id]);
            return row;
        });
        res.json({success:true,id:saved.id,bot_name:bot.displayName||bot.basicId||'LINE OA'});
    }catch(e){fail(res,e);}
});
router.put('/line/recipients/:id',admin,async(req,res)=>{
    try{
        const recipient=id(req.params.id),b=req.body,audience=b.audience,customer=audience==='customer'?id(b.customer_id):null;
        if(!['customer','internal','unassigned'].includes(audience)||typeof b.is_enabled!=='boolean'||typeof b.label!=='string'||b.label.length>200)throw error('ระบุลูกค้าและชื่อผู้รับให้ถูกต้อง');
        await transaction(pool,async client=>{
            const target=(await client.query('SELECT channel_id FROM line_recipients WHERE id=$1',[recipient])).rows[0];if(!target)throw error('ไม่พบผู้รับ',404);
            await client.query('SELECT id FROM line_channels WHERE id=$1 FOR UPDATE',[target.channel_id]);
            const row=(await client.query('SELECT * FROM line_recipients WHERE id=$1 FOR UPDATE',[recipient])).rows[0];
            if(b.is_enabled&&(row.connection_status!=='active'||audience==='unassigned'))throw error('ผู้รับต้องเชื่อมต่ออยู่และจับคู่ก่อนเปิดใช้งาน');
            await client.query('UPDATE line_recipients SET audience=$1,customer_id=$2,label=$3 WHERE id=$4',[audience,customer,b.label.trim(),recipient]);
            await client.query('UPDATE line_recipients SET is_enabled=$1,approved_by=$2,approved_at=CASE WHEN $1 THEN now() ELSE NULL END WHERE id=$3',[b.is_enabled,b.is_enabled?req.sessionUser.id:null,recipient]);
            // A previous link must never follow a recipient to another customer.
            if(String(row.customer_id)!==String(customer)||audience!=='customer'||!b.is_enabled)
                await client.query('UPDATE line_customer_shares SET revoked_at=COALESCE(revoked_at,now()) WHERE recipient_id=$1',[recipient]);
        });res.json({success:true});
    }catch(e){fail(res,e);}
});
router.post('/line/recipients/:id/name',admin,async(req,res)=>{
    try{
        const recipient=id(req.params.id),row=(await pool.query(`SELECT r.*,c.channel_id AS external_channel,x.token_ciphertext FROM line_recipients r
            JOIN line_channels c ON c.id=r.channel_id JOIN line_connections x ON x.channel_id=c.id WHERE r.id=$1`,[recipient])).rows[0];
        if(!row)throw error('ไม่พบผู้รับ',404);
        const path=row.recipient_type==='user'?'/v2/bot/profile/'+row.external_id:'/v2/bot/group/'+row.external_id+'/summary';
        const result=await lineRequest(path,decrypt(row.token_ciphertext,row.external_channel+':token'));
        if(!result.ok)throw error('ดึงชื่อจาก LINE ไม่สำเร็จ สามารถตั้งชื่อผู้รับเองได้');
        const data=await result.json(),name=String(data.displayName||data.groupName||'').slice(0,200);
        await pool.query('UPDATE line_recipients SET display_name=$1 WHERE id=$2',[name,recipient]);res.json({success:true,name});
    }catch(e){fail(res,e);}
});
router.post('/line/shares/:id/revoke',admin,async(req,res)=>{
    try{const result=await pool.query('UPDATE line_customer_shares SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1 RETURNING id',[uuid(req.params.id)]);if(!result.rowCount)throw error('ไม่พบลิงก์',404);res.json({success:true});}catch(e){fail(res,e);}
});
module.exports=router;
