const router=require('express').Router();
const {requirePermission}=require('../lib/session');
const paths=new Set(['/trucks','/driver_info','/truck_assignments','/customers','/rates']);
router.use((req,res,next)=>paths.has(req.path)&&['GET','POST'].includes(req.method)?next():res.status(404).json({success:false,message:'ไม่พบเมนูข้อมูลหลักนี้'}));
router.use(requirePermission('master_data'));
// Reuse canonical validation, transactions, foreign-key protection and writes.
router.use(require('./admin'));
module.exports=router;
