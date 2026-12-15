const {tmsOperationStage}=require('../public/js/modules/booking/operation-status');
const {monitorStationSummary}=require('../public/js/modules/booking/monitor-stations');
const {error}=require('./line-core');
function bookingList(values){if(!Array.isArray(values)||values.length<1||values.length>50||values.some(v=>typeof v!=='string'||!v.trim()||v.length>50)||new Set(values).size!==values.length)throw error('เลือก Booking 1–50 ใบของลูกค้าเดียวกัน');return values;}
function customerMonitorSql(){
    const legs=[1,3,5].map((step,i)=>`LEFT JOIN shipment_legs l${i+1} ON l${i+1}.order_id=s.order_id AND l${i+1}.step_no=${step}`).join('\n');
    const merge=[1,2,3].map(n=>`CASE WHEN l${n}.order_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('leg${n}_completed',l${n}.completed,'leg${n}_activity',to_jsonb(l${n})->>'activity_status') END`).join(' || ');
    return `SELECT b.booking_no,b.mode,b.job_type,b.origin,b.destination,to_jsonb(b)->>'factory' AS factory,
        to_char(b.run_date,'YYYY-MM-DD') AS run_date,s.order_id,
        (to_jsonb(s) || ${merge}) AS operation,
        (SELECT COALESCE(jsonb_agg(jsonb_build_object('number',sc.container_no) ORDER BY sc.container_position),'[]'::jsonb)
            FROM shipment_containers sc WHERE sc.order_id=s.order_id) AS containers,
        (SELECT COALESCE(jsonb_agg(to_jsonb(st) ORDER BY st.position),'[]'::jsonb) FROM shipment_stops st WHERE st.order_id=s.order_id) AS stops
        FROM bookings b LEFT JOIN shipment_operations s ON s.booking_no=b.booking_no ${legs}
        WHERE b.customer_id=$1 AND ($2::text[] IS NULL OR b.booking_no=ANY($2::text[]))
        ORDER BY b.run_date DESC,b.booking_no,s.order_id`;
}
function summarize(rows){
    const map=new Map();
    for(const r of rows){
        if(!map.has(r.booking_no))map.set(r.booking_no,{booking_no:r.booking_no,mode:r.mode,run_date:r.run_date,origin:r.origin,factory:r.factory,destination:r.destination,orders:[],seen:new Set()});
        const b=map.get(r.booking_no);if(!r.order_id||b.seen.has(r.order_id))continue;b.seen.add(r.order_id);
        const order={...r.operation,mode:r.mode,job_type:r.job_type,factory:r.factory,destination:r.destination,confirmed_stops:r.stops};
        b.orders.push({order_id:r.order_id,containers:(r.containers||[]).map(c=>String(c.number||'')),status:tmsOperationStage(order).label,_source:order});
    }
    return [...map.values()].map(b=>{
        const summary=monitorStationSummary(b.orders.map(o=>({...o._source,order_id:o.order_id}))),completed=summary.progress.completed.done,total=b.orders.length;
        return {booking_no:b.booking_no,mode:b.mode,run_date:b.run_date,origin:b.origin,factory:b.factory,destination:b.destination,total,completed,
            closed:total>0&&completed===total,stations:summary.progress,orders:b.orders.map(({_source,...safe})=>safe)};
    });
}
async function loadBookings(client,customer,bookings=null){
    const result=await client.query(customerMonitorSql(),[customer,bookings]);const data=summarize(result.rows);
    if(bookings&&data.length!==bookings.length)throw error('Booking บางใบไม่ใช่ของลูกค้าที่เลือก หรือถูกลบแล้ว',409);
    return data;
}
function flexMessage(customer,bookings,url){
    const active=bookings.filter(b=>!b.closed),total=active.reduce((s,b)=>s+b.total,0),completed=active.reduce((s,b)=>s+b.completed,0);
    if(!active.length)throw error('Booking ที่เลือกจบครบแล้ว ไม่ต้องส่งลิงก์งานค้าง',410);
    return [{type:'flex',altText:`TERN TMS · ${customer} · ${active.length} Booking · เสร็จ ${completed}/${total} เที่ยว`.slice(0,400),contents:{type:'bubble',body:{type:'box',layout:'vertical',spacing:'md',contents:[
        {type:'text',text:'TERN TMS · ติดตามงาน',weight:'bold',color:'#047857',size:'lg'},
        {type:'text',text:String(customer).slice(0,200)||'ลูกค้า',wrap:true},
        ...active.slice(0,8).map(b=>({type:'text',text:`${b.booking_no} · เสร็จ ${b.completed}/${b.total} เที่ยว`,wrap:true,size:'sm'})),
        ...(active.length>8?[{type:'text',text:`และอีก ${active.length-8} Booking`,size:'sm'}]:[])
    ]},footer:{type:'box',layout:'vertical',contents:[{type:'button',style:'primary',color:'#047857',action:{type:'uri',label:'ดูความคืบหน้างาน',uri:url}}]}}}];
}
module.exports={bookingList,customerMonitorSql,summarize,loadBookings,flexMessage};
