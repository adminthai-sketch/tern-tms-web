const router=require('express').Router(),pool=require('../config/db');
const {requireAnyPermission}=require('../lib/session');
const {id,uuid,error,fail,transaction,hashToken}=require('../lib/line-core');
const {loadBookings,bookingList}=require('../lib/line-monitor');
const {createShare,readShare,shareMessage}=require('../lib/line-shares');
const {sendShare}=require('../lib/line-send');
const staff=requireAnyPermission(['dispatch','monitor','billing']);
router.get('/line/sharing-options',staff,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{
        const customers=await pool.query('SELECT id,short_name,customer_name FROM customers ORDER BY short_name,customer_name');
        const recipients=await pool.query(`SELECT r.id,r.customer_id,COALESCE(NULLIF(r.label,''),NULLIF(r.display_name,''),'ผู้รับที่ยังไม่ตั้งชื่อ') AS name,
            r.recipient_type,c.name AS channel_name,x.send_enabled FROM line_recipients r JOIN line_channels c ON c.id=r.channel_id
            JOIN line_connections x ON x.channel_id=c.id WHERE c.is_active AND r.is_enabled AND r.connection_status='active' AND r.audience='customer' ORDER BY r.id`);
        const shares=await pool.query(`SELECT sh.id,sh.customer_id,sh.revoked_at,sh.created_at,c.short_name AS customer_name,
            COALESCE(NULLIF(r.label,''),NULLIF(r.display_name,''),'ผู้รับ LINE') AS recipient_name,
            (SELECT count(*)::int FROM line_share_bookings sb WHERE sb.share_id=sh.id) AS booking_count
            FROM line_customer_shares sh JOIN customers c ON c.id=sh.customer_id JOIN line_recipients r ON r.id=sh.recipient_id ORDER BY sh.created_at DESC LIMIT 100`);
        res.json({success:true,customers:customers.rows,recipients:recipients.rows,shares:shares.rows});
    }catch(e){fail(res,e);}
});
router.get('/line/customer-bookings',staff,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{const data=await loadBookings(pool,id(req.query.customer_id));res.json({success:true,data:data.filter(b=>!b.closed&&b.total>0)});}catch(e){fail(res,e);}
});
router.post('/line/share-preview',staff,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{res.json({success:true,data:(await loadBookings(pool,id(req.body.customer_id),bookingList(req.body.bookings))).filter(b=>!b.closed&&b.total>0)});}catch(e){fail(res,e);}
});
router.post('/line/shares',staff,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{const b=req.body,result=await transaction(pool,client=>createShare(client,id(b.customer_id),id(b.recipient_id),bookingList(b.bookings),req.sessionUser.id));res.json({success:true,...result});}catch(e){fail(res,e);}
});
router.get('/line/shares/:id',staff,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{const result=await transaction(pool,async client=>{const data=await readShare(client,uuid(req.params.id));return data.expired?{expired:true}:{...shareMessage(data),customer_id:data.share.customer_id,recipient_id:data.share.recipient_id,customer:data.customer,bookings:data.bookings,recipient:data.recipient.label||data.recipient.display_name||'ผู้รับ LINE',send_enabled:data.channel.send_enabled};});
        if(result.expired)return res.status(410).json({success:false,message:'งานเสร็จสิ้นแล้ว ลิงก์นี้หมดอายุ'});res.json({success:true,...result});}catch(e){fail(res,e);}
});
router.post('/line/shares/:id/send',staff,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{const result=await sendShare(pool,uuid(req.params.id),req.sessionUser.id);res.status(result.accepted?200:502).json({success:result.accepted,...result,message:result.accepted?'LINE รับคำขอส่งแล้ว (ไม่ใช่การยืนยันว่าอ่านแล้ว)':'ยังยืนยันการส่งไม่ได้ กดลองอีกครั้งได้ด้วยเลขส่งเดิม'});}catch(e){fail(res,e);}
});
router.post('/public/customer-monitor',async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
    try{
        const token=req.body?.token;if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw error('ไม่พบลิงก์ติดตามงาน',404);
        const data=await transaction(pool,client=>readShare(client,hashToken(token),true));
        if(data.expired)return res.status(410).json({success:false,message:'งานเสร็จสิ้นแล้ว ลิงก์นี้หมดอายุ'});
        res.json({success:true,customer:data.customer,bookings:data.bookings,updated_at:new Date().toISOString()});
    }catch(e){fail(res,e);}
});
module.exports=router;
