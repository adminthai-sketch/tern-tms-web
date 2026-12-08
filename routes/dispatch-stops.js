const express = require('express');
const pool = require('../config/db');
const router = express.Router();
const {acceptCompletedStops}=require('../lib/handoffs');
const {readSession}=require('../lib/session');
const error = message => Object.assign(new Error(message), {status:400});
function normalizeStops(stops) {
    if (!Array.isArray(stops) || stops.length > 200) throw error('จำนวนจุดฝากไม่ถูกต้อง');
    const ids = new Set();
    return stops.map(stop => {
        if (!stop || typeof stop.stop_id !== 'string' || !/^[\w-]{1,100}$/.test(stop.stop_id) || ids.has(stop.stop_id)) throw error('รหัสจุดฝากซ้ำหรือไม่ถูกต้อง');
        ids.add(stop.stop_id);
        if (!['after_pickup','after_delivery'].includes(stop.segment) || !Number.isInteger(stop.position) || stop.position < 0 || typeof stop.completed !== 'boolean') throw error('ลำดับจุดฝากไม่ถูกต้อง');
        const result = {...stop};
        for (const key of ['location','plate','driver']) {
            if (stop[key] != null && (typeof stop[key] !== 'string' || stop[key].length > 1000)) throw error('ข้อมูลจุดฝากไม่ถูกต้อง');
            result[key] = stop[key]?.trim() || null;
        }
        for (const key of ['appointment','actual_at']) {
            const value = stop[key] || null;
            if (value && (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(value) || !Number.isFinite(Date.parse(value.replace(' ','T')+'+07:00')))) throw error('วันเวลาจุดฝากไม่ถูกต้อง');
            result[key] = value ? value.replace(' ','T') + (value.length === 16 ? ':00' : '') : null;
        }
        return result;
    });
}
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
        const signature = rows => JSON.stringify(normalizeStops(rows).map(({stop_id,segment,position,location,plate,driver,appointment,actual_at,completed,released_at})=>({stop_id,segment,position,location,plate,driver,appointment:appointment?.replace(' ','T'),actual_at:actual_at?.replace(' ','T'),completed,released_at:released_at||null})).sort((a,b)=>a.stop_id.localeCompare(b.stop_id)));
        if (signature(old.rows) !== signature(req.body.base)) throw Object.assign(error('ข้อมูลถูกแก้จากอีกหน้าต่าง กรุณาโหลดใหม่'),{status:409});
        const clearedActivities = {};
        for (const stop of stops) {
            const previous = old.rows.find(item => item.stop_id === stop.stop_id);
            const newDeposit = stop.completed && !previous?.completed;
            if (newDeposit && !stop.actual_at) stop.actual_at = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
            await client.query(`INSERT INTO shipment_stops (order_id,stop_id,segment,position,location,plate,driver,appointment,actual_at,completed)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            ON CONFLICT(order_id,stop_id) DO UPDATE SET segment=EXCLUDED.segment,position=EXCLUDED.position,location=EXCLUDED.location,plate=EXCLUDED.plate,driver=EXCLUDED.driver,appointment=EXCLUDED.appointment,actual_at=EXCLUDED.actual_at,completed=EXCLUDED.completed`,
            [req.params.orderId,stop.stop_id,stop.segment,stop.position,stop.location,stop.plate,stop.driver,stop.appointment,stop.actual_at,stop.completed]);
            if (newDeposit || (!stop.completed && previous?.completed)) {
                await client.query('UPDATE shipment_stops SET released_at=NULL WHERE order_id=$1 AND stop_id=$2',[req.params.orderId,stop.stop_id]);
            }
            if (newDeposit) {
                const leg = stop.segment === 'after_pickup' ? 2 : 3;
                await client.query('UPDATE shipment_legs SET activity_status=NULL,activity_updated_at=NULL WHERE order_id=$1 AND step_no=$2',[req.params.orderId,leg*2-1]);
                clearedActivities[`leg${leg}_activity`] = null;
                clearedActivities[`leg${leg}_activity_updated_at`] = null;
            }
        }
        await client.query('DELETE FROM shipment_stops WHERE order_id=$1 AND NOT(stop_id=ANY($2::text[]))',[req.params.orderId,stops.map(stop=>stop.stop_id)]);
        await acceptCompletedStops(client,req.params.orderId,old.rows,stops,readSession({headers:req.headers||{}})?.id||null);
        const saved = await client.query('SELECT * FROM shipment_stops WHERE order_id=$1 ORDER BY segment DESC,position,stop_id',[req.params.orderId]);
        await client.query('COMMIT'); res.json({success:true,data:saved.rows,activities:clearedActivities});
    } catch (e) {
        if (client) await client.query('ROLLBACK');
        const missingMigration = e.code === '42703' || e.code === '42P01';
        res.status(e.status||(missingMigration?503:500)).json({success:false,message:e.status?e.message:missingMigration?'บันทึกจุดฝากไม่สำเร็จ กรุณาตรวจ SQL 008 และ 012-dispatch-activity.sql':'บันทึกจุดฝากไม่สำเร็จ กรุณาลองใหม่'});
    } finally { if(client)client.release(); }
});
module.exports = router;
