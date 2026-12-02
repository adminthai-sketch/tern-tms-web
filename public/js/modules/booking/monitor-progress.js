// Monitor distinguishes confirmed milestones from the station planned next.
function monitorLegDone(order,leg){
    const actual=['actual_drop_date','actual_load_date','actual_return_date'][leg-1];
    return order['leg'+leg+'_completed']===true||order['leg'+leg+'_completed']==='true'||!!order[actual];
}
function monitorNextLocation(order,booking={}){
    const read=(key)=>String(order[key]||booking[key]||'').trim();
    if(monitorLegDone(order,3)||tmsOperationStage(order).key==='completed')return {yard:read('destination')||read('factory')||'ปลายทาง',prefix:'เสร็จงานที่',moving:false};
    const deliveryDone=monitorLegDone(order,2),pickupDone=monitorLegDone(order,1);
    if(pickupDone||deliveryDone){
        const segment=deliveryDone?'after_delivery':'after_pickup';
        const stop=(order.confirmed_stops||[]).filter(s=>s.segment===segment&&s.completed!==true&&s.completed!=='true'&&!s.actual_at&&!s.pickup_time).sort((a,b)=>a.position-b.position).find(s=>s.location);
        const yard=stop?.location||(deliveryDone?read('destination'):read('factory')||read('destination'))||(deliveryDone?'ปลายทาง':'โรงงาน');
        return {yard,prefix:'อยู่ระหว่างไป',moving:true};
    }
    return {yard:read('origin')||'จุดรับตู้',prefix:'รอรับตู้ที่',moving:false};
}
function tmsMonitorStage(order){
    const stage=tmsOperationStage(order),next=monitorNextLocation(order);
    if(next.moving)return {...stage,label:next.prefix+' '+next.yard,moving:true};
    return stage;
}
function tmsMonitorSummary(orders){
    const unique=[...new Map(orders.map(order=>[order.order_id,order])).values()];
    const summary=tmsBookingSummary(unique);
    const counts={pickup:0,delivery:0,return:0,completed:0,waiting:0,container:0};
    for(const order of unique){
        for(const [index,key]of ['pickup','delivery','return'].entries())if(monitorLegDone(order,index+1))counts[key]++;
        const stage=tmsOperationStage(order).key;
        if(['waiting','container','completed'].includes(stage))counts[stage]++;
    }
    return {...summary,counts};
}
