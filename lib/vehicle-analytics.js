'use strict';

const {validDate,daysInMonth}=require('../public/js/report-rules');
function analyticsPeriod(query,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date())) {
    if(query.from!==undefined||query.to!==undefined){
        const from=query.from,to=query.to;
        if(!validDate(from)||!validDate(to)||from<'2000-01-01'||from>to||to>today)
            throw Error('กรุณาเลือกช่วงวันที่เริ่มต้นถึงสิ้นสุดให้ถูกต้อง และไม่เกินวันนี้');
        const next=new Date(to+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);
        return {kind:'range',month:to.slice(0,7),as_of:to,start:from,end:next.toISOString().slice(0,10)};
    }
    const month = String(query.month || '');
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('กรุณาเลือกเดือนให้ถูกต้อง');
    if(month>today.slice(0,7))throw Error('ยังไม่ถึงเดือนรายงานที่เลือก');
    const asOf=query.as_of|| (month===today.slice(0,7)?today:`${month}-${daysInMonth(month)}`);
    if(!validDate(asOf)||asOf.slice(0,7)!==month||asOf>today)throw Error('วันที่รายงานไม่ถูกต้อง');
    const [year, number] = month.split('-').map(Number);
    return {month, as_of:asOf, start: month + '-01',
        end: number === 12 ? `${year + 1}-01-01` : `${year}-${String(number + 1).padStart(2, '0')}-01`,
        };
}

// The factory truck owns customer revenue under the existing dispatch business rule.
// One factory leg and one financial record per Order: no join to containers/stops.
// The stored vehicle type is the historical snapshot. Master data is a fallback only.
function vehicleAnalyticsSql() {
    return `WITH orders AS (
        SELECT s.order_id, b.run_date::date AS run_day,b.mode,b.job_type,
            CASE WHEN l.order_id IS NULL THEN NULLIF(btrim(s.leg2_plate), '')
                 ELSE NULLIF(btrim(l.plate), '') END AS plate,
            NULLIF(btrim(to_jsonb(l)->>'vehicle_type'), '') AS saved_type,
            COALESCE(f.trans_fee, b.trans_fee, 0) AS base_revenue,
            to_jsonb(f)->'additional_revenue' AS extras
        FROM shipment_operations s
        JOIN bookings b ON b.booking_no = s.booking_no
        LEFT JOIN shipment_legs l ON l.order_id = s.order_id AND l.step_no = 3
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
    ) SELECT to_char(run_day, 'YYYY-MM-DD') AS day, vehicle_type,mode,job_type,
        count(*)::integer AS trips,
        sum(round(base_revenue * 100))::text AS base_cents,
        sum(round(extra_revenue * 100))::text AS extra_cents,
        sum(round(base_revenue * 100) + round(extra_revenue * 100))::text AS revenue_cents
    FROM typed GROUP BY run_day, vehicle_type,mode,job_type ORDER BY run_day, vehicle_type`;
}
module.exports = {analyticsPeriod, vehicleAnalyticsSql};
