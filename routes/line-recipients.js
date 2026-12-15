const router=require('express').Router(),pool=require('../config/db');
const {requirePermission}=require('../lib/session'),{fail,id}=require('../lib/line-core');
const {bindRecipient,refreshName}=require('../lib/line-recipients');
const allowed=requirePermission('line_customers');
router.get('/line/customer-recipients',allowed,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{
        const recipients=await pool.query(`SELECT r.id,r.channel_id,r.recipient_type,r.external_id,r.display_name,r.label,r.audience,r.customer_id,
            r.connection_status,r.is_enabled,r.last_event_at,c.name AS channel_name FROM line_recipients r JOIN line_channels c ON c.id=r.channel_id
            WHERE r.audience<>'internal' ORDER BY r.created_at DESC LIMIT 1000`);
        const customers=await pool.query('SELECT id,short_name,customer_name FROM customers ORDER BY short_name,customer_name');
        res.json({success:true,recipients:recipients.rows,customers:customers.rows});
    }catch(e){fail(res,e);}
});
router.put('/line/customer-recipients/:id',allowed,async(req,res)=>{
    try{await bindRecipient(pool,id(req.params.id),req.body,req.sessionUser.id,true);res.json({success:true});}catch(e){fail(res,e);}
});
router.post('/line/customer-recipients/:id/name',allowed,async(req,res)=>{
    try{const name=await refreshName(pool,id(req.params.id),true);res.json({success:true,name});}catch(e){fail(res,e);}
});
module.exports=router;
