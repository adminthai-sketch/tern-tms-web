'use strict';
const {analyticsPeriod}=require('./vehicle-analytics');
const {daysInMonth}=require('../public/js/report-rules');

function customerPeriod(query,today){
    const period=analyticsPeriod(query,today),[year,month]=period.month.split('-').map(Number);
    if(period.kind==='range'){
        const span=Date.parse(period.end+'T00:00:00Z')-Date.parse(period.start+'T00:00:00Z');
        const previousStart=new Date(Date.parse(period.start+'T00:00:00Z')-span).toISOString().slice(0,10);
        const previousAsOf=new Date(Date.parse(period.start+'T00:00:00Z')-86400000).toISOString().slice(0,10);
        return {...period,through:period.end,previous_start:previousStart,previous_as_of:previousAsOf,previous_end:period.start};
    }
    const previousMonth=month===1?`${year-1}-12`:`${year}-${String(month-1).padStart(2,'0')}`;
    const day=Number(period.as_of.slice(8)),last=daysInMonth(previousMonth);
    const previousAsOf=`${previousMonth}-${String(Math.min(day,last)).padStart(2,'0')}`;
    const nextDay=value=>{const date=new Date(value+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);return date.toISOString().slice(0,10);};
    return {...period,through:nextDay(period.as_of),previous_start:previousMonth+'-01',previous_as_of:previousAsOf,previous_end:nextDay(previousAsOf)};
}
function customerKey(value){
    if(value==='unassigned')return null;
    if(typeof value!=='string'||!/^[1-9]\d{0,14}$/.test(value))throw Error('กรุณาเลือกลูกค้าให้ถูกต้อง');
    return value;
}
function customerPage(value){
    const text=String(value??'1');if(!/^[1-9]\d{0,5}$/.test(text))throw Error('หน้ารายการไม่ถูกต้อง');
    return Number(text);
}
// One fact per Order. Never expand the joined rows by containers, stops or revenue items.
// Optional historical fields are read through JSON to support pre-migration records.
function customerFactsSql(){
    return `WITH source AS (
        SELECT s.order_id,s.booking_no,b.run_date::date AS run_day,b.customer_id::text AS customer_id,
            COALESCE(NULLIF(btrim(c.short_name),''),NULLIF(btrim(c.customer_name),''),'ยังไม่ระบุลูกค้า') AS customer_name,
            COALESCE(NULLIF(btrim(c.billing_name),''),NULLIF(btrim(c.customer_name),''),'') AS billing_name,
            b.mode,b.job_type,b.origin,COALESCE(to_jsonb(b)->>'factory','') AS factory,b.destination,
            COALESCE(NULLIF(btrim(to_jsonb(l)->>'vehicle_type'),''),NULLIF(btrim(t.vehicle_type),''),'ยังไม่ระบุประเภท') AS vehicle_type,
            COALESCE(f.trans_fee,b.trans_fee,0) AS base_revenue,
            COALESCE(extra.amount,0) AS extra_revenue,to_jsonb(f) AS finance,
            to_jsonb(s) AS operation,
            CASE WHEN upper(COALESCE(b.mode,'')) IN ('IMPORT','EXPORT') THEN 3
                 WHEN COALESCE(to_jsonb(s)->>'is_drop_only','false')='true' THEN 1
                 WHEN b.mode='TRANSFER' OR upper(COALESCE(b.job_type,''))='DOMESTIC' THEN 2 ELSE 3 END AS last_leg,
            CASE WHEN NULLIF(btrim(f.iv_no),'') IS NOT NULL AND lower(btrim(f.iv_no)) NOT IN ('null','รอออก iv')
                AND COALESCE(f.billing_status,'')<>'ยกเลิก' THEN true ELSE false END AS billed
        FROM shipment_operations s JOIN bookings b ON b.booking_no=s.booking_no
        LEFT JOIN customers c ON c.id=b.customer_id
        LEFT JOIN shipment_legs l ON l.order_id=s.order_id AND l.step_no=3
        LEFT JOIN financials f ON f.order_id=s.order_id
        LEFT JOIN LATERAL (SELECT vehicle_type FROM trucks
            WHERE plate_number=CASE WHEN l.order_id IS NULL THEN NULLIF(btrim(s.leg2_plate),'') ELSE NULLIF(btrim(l.plate),'') END
            ORDER BY id LIMIT 1) t ON true
        LEFT JOIN LATERAL (SELECT sum(CASE WHEN item->>'amount' ~ '^[0-9]+([.][0-9]{1,2})?$'
            THEN (item->>'amount')::numeric ELSE 0 END) AS amount
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(to_jsonb(f)->'additional_revenue')='array'
                THEN to_jsonb(f)->'additional_revenue' ELSE '[]'::jsonb END) item) extra ON true
        WHERE (b.run_date >= $1::date AND b.run_date < $2::date)
           OR (b.run_date >= $3::date AND b.run_date < $4::date)
    ), facts AS (
        SELECT source.*,CASE WHEN run_day >= $1::date THEN 'current' ELSE 'previous' END AS period,
            round(base_revenue*100)::bigint AS base_cents,round(extra_revenue*100)::bigint AS extra_cents,
            round(base_revenue*100)::bigint+round(extra_revenue*100)::bigint AS revenue_cents,
            CASE WHEN operation ? ('leg'||last_leg||'_completed') OR operation ? 'actual_return_date'
                THEN COALESCE(operation->>('leg'||last_leg||'_completed'),'false')='true'
                    OR NULLIF(operation->>(CASE last_leg WHEN 1 THEN 'actual_drop_date' WHEN 2 THEN 'actual_load_date' ELSE 'actual_return_date' END),'') IS NOT NULL
                ELSE COALESCE(operation->>'overall_status','') IN ('ปิดงาน','คืนตู้แล้ว','รอวางบิล') END AS completed,
            COALESCE(cost.cents,0)::bigint AS cost_cents,COALESCE(cost.fields,0)::integer AS cost_fields
        FROM source LEFT JOIN LATERAL (
            SELECT sum(CASE WHEN finance->>key ~ '^-?[0-9]+([.][0-9]+)?$' THEN round((finance->>key)::numeric*100) ELSE 0 END) AS cents,
                count(*) FILTER(WHERE finance->>key ~ '^-?[0-9]+([.][0-9]+)?$') AS fields
            FROM unnest(ARRAY['trip_fee','port_pass_fee','shore_fee','lift_fee','deposit_fee','other_expense']) key
        ) cost ON true
    )`;
}
function customerSummarySql(){
    return customerFactsSql()+`, summary AS (
        SELECT customer_id,max(customer_name) AS customer_name,max(billing_name) AS billing_name,period,
            count(*)::integer AS trips,to_char(max(run_day),'YYYY-MM-DD') AS latest_day,count(*) FILTER(WHERE completed)::integer AS completed_trips,
            count(*) FILTER(WHERE billed)::integer AS billed_trips,
            count(*) FILTER(WHERE completed AND NOT billed)::integer AS pending_trips,
            sum(base_cents)::text AS base_cents,sum(extra_cents)::text AS extra_cents,sum(revenue_cents)::text AS revenue_cents,
            COALESCE(sum(revenue_cents) FILTER(WHERE billed),0)::text AS billed_cents,
            COALESCE(sum(revenue_cents) FILTER(WHERE completed AND NOT billed),0)::text AS pending_cents,
            sum(cost_cents)::text AS cost_cents,count(*) FILTER(WHERE cost_fields>0)::integer AS cost_recorded_trips
        FROM facts GROUP BY customer_id,period
    ) SELECT summary.*,
        COALESCE((SELECT jsonb_agg(r) FROM (SELECT origin,factory,destination,count(*)::integer AS trips
            FROM facts f WHERE f.customer_id IS NOT DISTINCT FROM summary.customer_id AND f.period=summary.period
            GROUP BY origin,factory,destination ORDER BY count(*) DESC,origin,factory,destination LIMIT 3) r),'[]'::jsonb) AS routes,
        COALESCE((SELECT jsonb_agg(t) FROM (SELECT vehicle_type,count(*)::integer AS trips
            FROM facts f WHERE f.customer_id IS NOT DISTINCT FROM summary.customer_id AND f.period=summary.period
            GROUP BY vehicle_type ORDER BY count(*) DESC,vehicle_type LIMIT 3) t),'[]'::jsonb) AS vehicle_types
    FROM summary ORDER BY period,customer_id`;
}
function customerDetailSql(){
    return customerFactsSql()+` SELECT order_id,booking_no,to_char(run_day,'YYYY-MM-DD') AS day,mode,job_type,
        customer_id,customer_name,billing_name,origin,factory,destination,vehicle_type,completed,billed,
        base_cents::text,extra_cents::text,revenue_cents::text,cost_cents::text,cost_fields,
        finance->>'iv_no' AS iv_no,finance->>'ar_no' AS ar_no,count(*) OVER()::integer AS total
        FROM facts WHERE period='current' AND customer_id IS NOT DISTINCT FROM $5::text
        ORDER BY run_day DESC,booking_no,order_id LIMIT 50 OFFSET $6`;
}
module.exports={customerPeriod,customerKey,customerPage,customerSummarySql,customerDetailSql};
