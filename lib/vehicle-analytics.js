'use strict';

const stages = {pickup: 1, delivery: 3, return: 5};
function analyticsPeriod(query) {
    const month = String(query.month || '');
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('กรุณาเลือกเดือนให้ถูกต้อง');
    const stage = query.stage || 'delivery';
    if (!Object.hasOwn(stages, stage)) throw new Error('ขาวิ่งไม่ถูกต้อง');
    const [year, number] = month.split('-').map(Number);
    return {month, stage, start: month + '-01',
        end: number === 12 ? `${year + 1}-01-01` : `${year}-${String(number + 1).padStart(2, '0')}-01`,
        step: stages[stage]};
}

// One selected leg and one financial record per Order: no join to containers/stops.
// The stored vehicle type is the historical snapshot. Master data is a fallback only.
function vehicleAnalyticsSql(stage) {
    if (!Object.hasOwn(stages, stage)) throw new Error('Invalid analytics stage');
    const prefix = {pickup: 'leg1', delivery: 'leg2', return: 'leg3'}[stage];
    return `WITH orders AS (
        SELECT s.order_id, b.run_date::date AS run_day,
            CASE WHEN l.order_id IS NULL THEN NULLIF(btrim(s.${prefix}_plate), '')
                 ELSE NULLIF(btrim(l.plate), '') END AS plate,
            NULLIF(btrim(to_jsonb(l)->>'vehicle_type'), '') AS saved_type,
            COALESCE(f.trans_fee, b.trans_fee, 0) AS base_revenue,
            to_jsonb(f)->'additional_revenue' AS extras
        FROM shipment_operations s
        JOIN bookings b ON b.booking_no = s.booking_no
        LEFT JOIN shipment_legs l ON l.order_id = s.order_id AND l.step_no = $3
        LEFT JOIN financials f ON f.order_id = s.order_id
        WHERE b.run_date >= $1::date AND b.run_date < $2::date
    ), typed AS (
        SELECT o.*, COALESCE(o.saved_type, NULLIF(btrim(t.vehicle_type), ''), 'ยังไม่ระบุประเภท') AS vehicle_type,
            COALESCE(extra.amount, 0) AS extra_revenue
        FROM orders o
        LEFT JOIN trucks t ON t.plate_number = o.plate
        LEFT JOIN LATERAL (
            SELECT sum(CASE WHEN item->>'amount' ~ '^[0-9]+([.][0-9]{1,2})?$'
                THEN (item->>'amount')::numeric ELSE 0 END) AS amount
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.extras) = 'array' THEN o.extras ELSE '[]'::jsonb END) item
        ) extra ON true
    ) SELECT to_char(run_day, 'YYYY-MM-DD') AS day, vehicle_type,
        count(*)::integer AS trips,
        sum(round(base_revenue * 100))::text AS base_cents,
        sum(round(extra_revenue * 100))::text AS extra_cents,
        sum(round(base_revenue * 100) + round(extra_revenue * 100))::text AS revenue_cents
    FROM typed GROUP BY run_day, vehicle_type ORDER BY run_day, vehicle_type`;
}
module.exports = {analyticsPeriod, vehicleAnalyticsSql};
