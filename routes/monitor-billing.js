const router=require('express').Router();
const pool=require('../config/db');
const {requireAnyPermission}=require('../lib/session');
const {monitorPeriod,monitorBillingSql,closedBookings}=require('../lib/monitor-billing');
router.get('/monitor/closed-bookings',requireAnyPermission(['monitor','billing']),async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    let period;
    try{period=monitorPeriod(req.query);}catch(error){return res.status(400).json({success:false,message:error.message});}
    try{
        const result=await pool.query(monitorBillingSql(),[period.start,period.end]);
        res.json({success:true,data:closedBookings(result.rows,period)});
    }catch{
        res.status(503).json({success:false,message:'โหลดงานปิดแล้วไม่สำเร็จ กรุณาลองใหม่'});
    }
});
module.exports=router;
