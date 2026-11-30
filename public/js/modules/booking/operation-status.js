// One display rule for Dispatch and Monitor. Does not calculate financial amounts.
function tmsOperationStage(order) {
    const yes=value=>value===true||value==='true';
    const domestic=String(order.job_type||'').toUpperCase()==='DOMESTIC';
    const shortJob=order.mode==='TRANSFER'||domestic,dropOnly=yes(order.is_drop_only);
    let key;
    if(['รอวางบิล','ปิดงาน','คืนตู้แล้ว'].includes(order.overall_status)||
        (dropOnly?(yes(order.leg1_completed)||order.actual_drop_date):shortJob?(yes(order.leg2_completed)||order.actual_load_date):(yes(order.leg3_completed)||order.actual_return_date)))key='completed';
    else if(![1,2,3].some(n=>order['leg'+n+'_plate']||order['leg'+n+'_driver'])&&![1,2,3].some(n=>yes(order['leg'+n+'_completed']))&&!order.actual_drop_date&&!order.actual_load_date)key='waiting';
    else if(!yes(order.leg1_completed)&&!order.actual_drop_date&&!order.actual_load_date&&!yes(order.leg2_completed))key='pickup';
    else if(!domestic&&!String(order.container_1_no||'').trim()&&!yes(order.leg2_completed)&&!order.actual_load_date)key='container';
    else if(!yes(order.leg2_completed)&&!order.actual_load_date)key='delivery';
    else key='return';
    const labels={waiting:'รอจัดรถ',pickup:order.mode==='IMPORT'?'PICK UP · รับตู้หนักที่ท่าเรือ':'PICK UP · รับตู้เปล่า',container:'ลงข้อมูลตู้',delivery:order.mode==='IMPORT'?'DELIVERY · โรงงานลงของ':'DELIVERY · โรงงานบรรจุ',return:order.mode==='IMPORT'?'RETURN · คืนตู้เปล่า':'RETURN · ส่งตู้หนักเข้าท่าเรือ',completed:'ปิดงาน'};
    const tones={waiting:'slate',pickup:'blue',container:'blue',delivery:'amber',return:'purple',completed:'emerald'};
    const tone=tones[key];return {key,label:labels[key],badge:`bg-${tone}-100 text-${tone}-700 border-${tone}-200`};
}
function tmsBookingSummary(orders) {
    const unique=[...new Map(orders.map(order=>[order.order_id,order])).values()];
    const counts={pickup:0,delivery:0,return:0,completed:0,waiting:0,container:0};
    let containers=0;
    for(const order of unique){
        const stage=tmsOperationStage(order).key;
        if(stage==='waiting'||stage==='container'){counts[stage]++;counts.pickup++;}else counts[stage]++;
        if(String(order.job_type||'').toUpperCase()!=='DOMESTIC')containers+=1+Number(!!(String(order.container_2_no||'').trim()||String(order.seal_2_no||'').trim()||Number(order.tare_2)>0||Number(order.max_gross_2)>0));
    }
    return {total:unique.length,containers,counts};
}
