const express = require('express');
const pool = require('../config/db');
const router = express.Router();
const {acceptCompletedStops}=require('../lib/handoffs');
const {readSession}=require('../lib/session');
const {normalizeStops,stopSignature}=require('../lib/stop-data');
const error = message => Object.assign(new Error(message), {status:400});
router.get('/dispatch/stops/:orderId', async (req,res) => {
    try {
        const result = await pool.query('SELECT * FROM shipment_stops WHERE order_id=$1 ORDER BY segment DESC,position,stop_id',[req.params.orderId]);
        res.json({success:true,data:result.rows});
    } catch { res.status(503).json({success:false,message:'โหลดจุดฝากไม่สำเร็จ กรุณาตรวจ migration 008'}); }
});
router.put('/dispatch/stops/:orderId', async (req,res) => {
    let client;
    try {
        const stops = normalizeStops(req.body.stops);
        if (!Array.isArray(req.body.base)) throw error('กรุณาโหลดข้อมูลจุดฝากก่อน');
        client = await pool.connect(); await client.query('BEGIN');
        const order = await client.query('SELECT order_id FROM shipment_operations WHERE order_id=$1 FOR UPDATE',[req.params.orderId]);
        if (!order.rows.length) throw error('ไม่พบเที่ยว');
        const old = await client.query('SELECT * FROM shipment_stops WHERE order_id=$1 ORDER BY stop_id',[req.params.orderId]);
        if (stopSignature(old.rows) !== stopSignature(req.body.base)) throw Object.assign(error('ข้อมูลถูกแก้จากอีกหน้าต่าง กรุณาโหลดใหม่'),{status:409});
        for (const stop of stops) await client.query(`INSERT INTO shipment_stops (order_id,stop_id,segment,position,location,plate,driver,appointment,actual_at,completed,drop_plate,drop_driver,drop_time,pickup_plate,pickup_driver,pickup_time)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
            ON CONFLICT(order_id,stop_id) DO UPDATE SET segment=EXCLUDED.segment,position=EXCLUDED.position,location=EXCLUDED.location,plate=EXCLUDED.plate,driver=EXCLUDED.driver,appointment=EXCLUDED.appointment,actual_at=EXCLUDED.actual_at,completed=EXCLUDED.completed,drop_plate=EXCLUDED.drop_plate,drop_driver=EXCLUDED.drop_driver,drop_time=EXCLUDED.drop_time,pickup_plate=EXCLUDED.pickup_plate,pickup_driver=EXCLUDED.pickup_driver,pickup_time=EXCLUDED.pickup_time`,
            [req.params.orderId,stop.stop_id,stop.segment,stop.position,stop.location,stop.plate,stop.driver,stop.appointment,stop.actual_at,stop.completed,stop.drop_plate,stop.drop_driver,stop.drop_time,stop.pickup_plate,stop.pickup_driver,stop.pickup_time]);
        await client.query('DELETE FROM shipment_stops WHERE order_id=$1 AND NOT(stop_id=ANY($2::text[]))',[req.params.orderId,stops.map(stop=>stop.stop_id)]);
        await acceptCompletedStops(client,req.params.orderId,old.rows,stops,readSession({headers:req.headers||{}})?.id||null);
        await client.query('COMMIT'); res.json({success:true,data:stops});
    } catch (e) {
        if (client) await client.query('ROLLBACK');
        const missing=e.code==='42703'||e.code==='42P01';
        res.status(e.status||(missing?503:500)).json({success:false,message:e.status?e.message:missing?'บันทึกลานแวะไม่สำเร็จ กรุณารัน migration 008 และ 011-yard-stop-crews.sql':'บันทึกลานแวะไม่สำเร็จ ระบบยกเลิกการบันทึกลานแวะชุดนี้แล้ว'});
    } finally { if(client)client.release(); }
});
module.exports = router;
