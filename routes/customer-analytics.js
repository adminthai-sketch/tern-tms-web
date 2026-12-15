const router=require('express').Router(),pool=require('../config/db');
const {requirePermission}=require('../lib/session');
const {customerPeriod,customerKey,customerPage,customerSummarySql,customerDetailSql}=require('../lib/customer-analytics');
const params=period=>[period.start,period.through,period.previous_start,period.previous_end];
router.get('/analytics/customers',requirePermission('dashboard'),async(req,res)=>{
    res.setHeader('Cache-Control','no-store');let period;
    try{period=customerPeriod(req.query);}catch(error){return res.status(400).json({success:false,message:error.message});}
    try{
        const result=await pool.query(customerSummarySql(),params(period));
        res.json({success:true,...period,data:result.rows});
    }catch(error){console.error('Customer analytics failed',{code:error.code||'unknown'});res.status(503).json({success:false,message:'โหลดสรุปลูกค้าไม่สำเร็จ กรุณาลองอีกครั้ง'});}
});
router.get('/analytics/customer-orders',requirePermission('dashboard'),async(req,res)=>{
    res.setHeader('Cache-Control','no-store');let period,customer,page;
    try{period=customerPeriod(req.query);customer=customerKey(req.query.customer_id);page=customerPage(req.query.page);}
    catch(error){return res.status(400).json({success:false,message:error.message});}
    try{
        const result=await pool.query(customerDetailSql(),[...params(period),customer,(page-1)*50]);
        res.json({success:true,...period,page,page_size:50,total:result.rows[0]?.total||0,data:result.rows});
    }catch(error){console.error('Customer order analytics failed',{code:error.code||'unknown'});res.status(503).json({success:false,message:'โหลดเที่ยวของลูกค้าไม่สำเร็จ กรุณาลองอีกครั้ง'});}
});
module.exports=router;
