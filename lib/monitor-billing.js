const {tmsOperationStage}=require('../public/js/modules/booking/operation-status');

function monitorPeriod(query){
    const year=String(query.year||''),month=String(query.month||'');
    if(!/^\d{4}$/.test(year)||Number(year)<2000||Number(year)>2199||!/^\d{1,2}$/.test(month)||+month<1||+month>12)
        throw Error('กรุณาเลือกปีและเดือนให้ถูกต้อง');
    return {start:`${year}-${month.padStart(2,'0')}-01`,end:+month===12?`${+year+1}-01-01`:`${year}-${String(+month+1).padStart(2,'0')}-01`};
}
function hasInvoice(order){
    const iv=String(order.iv_no||'').trim().toLowerCase();
    return !!iv&&!['null','รอออก iv'].includes(iv)&&order.billing_status!=='ยกเลิก';
}
// Read only the metadata needed here. Existing billing retains ownership of amounts/documents.
function monitorBillingSql(){
    const completion=[1,2,3].map(leg=>`CASE WHEN l${leg}.order_id IS NULL THEN '{}'::jsonb
        ELSE jsonb_build_object('leg${leg}_completed',l${leg}.completed) END`).join(' || ');
    const joins=[1,3,5].map((step,index)=>`LEFT JOIN shipment_legs l${index+1} ON l${index+1}.order_id=s.order_id AND l${index+1}.step_no=${step}`).join('\n');
    return `SELECT s.order_id,s.booking_no,b.mode,b.job_type,to_char(b.run_date,'YYYY-MM-DD') AS run_date,
        c.short_name AS customer_name,c.customer_name AS full_customer_name,b.job_name,
        f.iv_no,f.billing_status,
        (to_jsonb(s) || ${completion}) AS operation,
        COALESCE((SELECT jsonb_agg(sc.container_no) FROM shipment_containers sc WHERE sc.order_id=s.order_id),'[]'::jsonb) AS container_numbers
        FROM shipment_operations s JOIN bookings b ON b.booking_no=s.booking_no
        LEFT JOIN customers c ON c.id=b.customer_id LEFT JOIN financials f ON f.order_id=s.order_id
        ${joins}
        WHERE (b.run_date >= $1::date AND b.run_date < $2::date)
          OR (b.run_date < $1::date AND EXISTS (
            SELECT 1 FROM shipment_operations pending LEFT JOIN financials pf ON pf.order_id=pending.order_id
            WHERE pending.booking_no=b.booking_no AND (lower(COALESCE(btrim(pf.iv_no),'')) IN ('','null','รอออก iv')
                OR pf.billing_status='ยกเลิก')))
        ORDER BY b.run_date DESC,s.booking_no,s.order_id`;
}
function closedBookings(rows,period){
    const groups=new Map();
    for(const row of new Map(rows.map(r=>[r.order_id,r])).values()){
        const day=String(row.run_date||'').slice(0,10);
        if(!row.order_id||!day||day>=period.end)continue;
        if(!groups.has(row.booking_no))groups.set(row.booking_no,{booking_no:row.booking_no,run_date:day,mode:row.mode,
            customer_name:row.customer_name||row.full_customer_name||'ยังไม่ระบุลูกค้า',job_name:row.job_name||'',
            total:0,completed:0,pending:0,billed:0,carryover:day<period.start,orders:[]});
        const bk=groups.get(row.booking_no),completed=tmsOperationStage({...row.operation,mode:row.mode,job_type:row.job_type}).key==='completed',billed=hasInvoice(row);
        bk.total++;if(completed)bk.completed++;if(billed)bk.billed++;if(completed&&!billed)bk.pending++;
        bk.orders.push({order_id:row.order_id,container_numbers:row.container_numbers||[]});
    }
    return [...groups.values()].filter(b=>b.total>0&&b.completed===b.total&&(!b.carryover||b.pending>0));
}
module.exports={monitorPeriod,monitorBillingSql,closedBookings,hasInvoice};
