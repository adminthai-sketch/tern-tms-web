const router=require('express').Router(),pool=require('../config/db');
const {requireAnyPermission}=require('../lib/session');
const {createBookingOrders}=require('../lib/booking-order-create');
router.post('/dispatch/bookings/:bookingNo/orders',requireAnyPermission(['dispatch','booking']),async(req,res)=>{
    let client;
    try{
        client=await pool.connect();await client.query('BEGIN');
        const result=await createBookingOrders(client,req.params.bookingNo,req.body,'user:'+req.sessionUser.id);
        await client.query('COMMIT');res.json({success:true,...result});
    }catch(error){
        if(client)await client.query('ROLLBACK');
        const missing=error.code==='42P01'||error.code==='42703';
        res.status(error.status||(missing?503:500)).json({success:false,message:error.status?error.message:missing?'เพิ่มเที่ยวไม่สำเร็จ กรุณาตรวจโครงสร้างฐานข้อมูล SQL 004 และ 007':'เพิ่มเที่ยวไม่สำเร็จ ไม่มีการยืนยันบันทึก กรุณาลองใหม่ด้วยคำขอเดิม'});
    }finally{if(client)client.release();}
});
module.exports=router;
