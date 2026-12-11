const router=require('express').Router(),pool=require('../config/db');
const {requirePermission}=require('../lib/session');
const {validate}=require('../public/js/modules/booking/column-layout-model');
const permission=requirePermission('booking'); // Matches access to booking-manage.html.
const missing='กรุณารัน sql/014-user-dispatch-layout.sql ก่อนบันทึกมุมมอง';
router.get('/dispatch/column-layout',permission,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{
        const result=await pool.query("SELECT grid_settings->'dispatch_columns_v1' AS layout FROM users WHERE id=$1",[req.sessionUser.id]);
        if(!result.rows.length)return res.status(404).json({success:false,message:'ไม่พบบัญชีผู้ใช้'});
        res.json({success:true,layout:result.rows[0].layout||null,available:true});
    }catch(error){
        if(error.code==='42703')return res.json({success:true,layout:null,available:false,message:missing});
        res.status(503).json({success:false,message:'โหลดมุมมองส่วนตัวไม่สำเร็จ กรุณาลองใหม่'});
    }
});
router.put('/dispatch/column-layout',permission,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');let layout;
    try{layout=validate(req.body?.layout);}catch(error){return res.status(400).json({success:false,message:error.message});}
    try{
        // One atomic update changes only this user's Dispatch key, preserving other tables.
        const result=await pool.query(`UPDATE users SET grid_settings=jsonb_set(COALESCE(grid_settings,'{}'::jsonb),
            '{dispatch_columns_v1}',$1::jsonb) WHERE id=$2 RETURNING id`,[JSON.stringify(layout),req.sessionUser.id]);
        if(!result.rows.length)return res.status(404).json({success:false,message:'ไม่พบบัญชีผู้ใช้'});
        res.json({success:true,layout});
    }catch(error){res.status(503).json({success:false,message:error.code==='42703'?missing:'บันทึกมุมมองไม่สำเร็จ กรุณาลองใหม่'});}
});
module.exports=router;
