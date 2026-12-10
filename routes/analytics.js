const router = require('express').Router();
const pool = require('../config/db');
const {requirePermission} = require('../lib/session');
const {analyticsPeriod, vehicleAnalyticsSql} = require('../lib/vehicle-analytics');

router.get('/analytics/vehicle-types', requirePermission('billing'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let period;
    try { period = analyticsPeriod(req.query); }
    catch (error) { return res.status(400).json({success: false, message: error.message}); }
    try {
        const result = await pool.query(vehicleAnalyticsSql(period.stage), [period.start, period.end, period.step]);
        res.json({success: true, ...period, data: result.rows});
    } catch (error) {
        console.error('Vehicle analytics failed', {code: error.code || 'unknown'});
        res.status(503).json({success: false, message: 'โหลดแดชบอร์ดไม่สำเร็จ กรุณาลองอีกครั้ง'});
    }
});
module.exports = router;
