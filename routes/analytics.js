const router = require('express').Router();
const pool = require('../config/db');
const {requirePermission} = require('../lib/session');
const {analyticsPeriod, vehicleAnalyticsSql} = require('../lib/vehicle-analytics');
const {reportMonth,loadReportSettings,saveReportSettings}=require('../lib/report-settings');

router.get('/analytics/vehicle-types', requirePermission('dashboard'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let period;
    try { period = analyticsPeriod(req.query); }
    catch (error) { return res.status(400).json({success: false, message: error.message}); }
    try {
        const result = await pool.query(vehicleAnalyticsSql(), [period.start, period.end]);
        const settings=period.kind==='range'?{settings:null,revision:0}:await loadReportSettings(pool,period.month);
        res.json({success: true, ...period, data: result.rows,...settings});
    } catch (error) {
        console.error('Vehicle analytics failed', {code: error.code || 'unknown'});
        res.status(503).json({success: false, message: 'โหลดแดชบอร์ดไม่สำเร็จ กรุณาลองอีกครั้ง'});
    }
});
router.get('/analytics/report-settings',requirePermission('dashboard'),async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{
        const month=reportMonth(req.query.month),settings=await loadReportSettings(pool,month);
        const types=await pool.query("SELECT DISTINCT btrim(vehicle_type) AS vehicle_type FROM trucks WHERE NULLIF(btrim(vehicle_type),'') IS NOT NULL ORDER BY vehicle_type");
        res.json({success:true,month,...settings,vehicle_types:types.rows.map(r=>r.vehicle_type)});
    }catch(error){res.status(error.status||503).json({success:false,message:error.status?error.message:'โหลดการตั้งค่าไม่สำเร็จ'});}
});
router.put('/analytics/report-settings',requirePermission('admin'),async(req,res)=>{
    let month,settings;
    try{month=reportMonth(req.body.month);settings=require('../public/js/report-rules').validateSettings(req.body.settings,month);}
    catch(error){return res.status(400).json({success:false,message:error.message});}
    try{
        // A transaction includes the shared monthly settings and their history.
        const saved=await saveReportSettings(pool,month,settings,req.body.revision,req.sessionUser.id);
        res.json({success:true,month,...saved});
    }catch(error){
        const missing=error.code==='42P01';
        res.status(error.status||503).json({success:false,message:missing?'กรุณารัน sql/013-analytics-report-settings.sql ก่อนบันทึก':error.status?error.message:'บันทึกการตั้งค่าไม่สำเร็จ'});
    }
});
module.exports = router;
