// A null-crew event retracts that target's acceptance; previous events remain as audit history.
const {tmsOperationActualActivity,tmsOperationDone}=require('../public/js/modules/booking/operation-status');
const {saveDispatchActivity}=require('./dispatch-activity');
const actualFields=['actual_drop_date','actual_load_date','actual_return_date'];
function summarizeHandoffs(events) {
    const orders=new Map();
    for(const event of events){
        if(!orders.has(event.order_id))orders.set(event.order_id,[]);
        orders.get(event.order_id).push(event);
    }
    return [...orders.values()].map(items=>{
        items.sort((a,b)=>Number(b.id)-Number(a.id));
        const seen=new Set(),targets=[];
        for(const item of items){
            const key=item.stop_id?'stop:'+item.stop_id:'leg:'+item.leg_no;
            if(seen.has(key))continue;seen.add(key);
            if(item.plate||item.driver)targets.push(item);
        }
        return {...(targets[0]||items[0]),targets,no_active:targets.length===0};
    });
}
async function acceptCompletedLegs(client,before,after,patch,actor=null) {
    for(let leg=1;leg<=3;leg++){
        const flag='leg'+leg+'_completed',actual=actualFields[leg-1];
        const completed=patch[flag]===true&&before[flag]!==true;
        const finished=patch[actual]&&!before[actual];
        const field='leg'+leg+'_activity';
        const started=tmsOperationActualActivity(patch[field]) &&
            (patch[field]!==before[field] || patch['leg'+leg+'_plate']!==undefined || patch['leg'+leg+'_driver']!==undefined);
        if(!completed&&!finished&&!started)continue;
        const plate=after['leg'+leg+'_plate']||null,driver=after['leg'+leg+'_driver']||null;
        // Preserve legacy jobs that were completed before crew details were entered.
        if(!plate&&!driver)continue;
        const last=await client.query('SELECT * FROM shipment_handoffs WHERE order_id=$1 AND leg_no=$2 AND stop_id IS NULL ORDER BY id DESC LIMIT 1',[after.order_id,leg]);
        if(last.rows[0]?.plate===plate&&last.rows[0]?.driver===driver)continue;
        await client.query(`INSERT INTO shipment_handoffs(order_id,leg_no,stop_id,plate,driver,accepted_by)
            VALUES($1,$2,NULL,$3,$4,$5)`,[after.order_id,leg,plate,driver,actor]);
    }
}
async function acceptCompletedStops(client,orderId,before,after,actor=null) {
    const old=new Map(before.map(stop=>[stop.stop_id,stop]));
    for(const stop of after){
        const previous=old.get(stop.stop_id)||{};
        if(!((stop.completed&&!previous.completed)||(stop.actual_at&&!previous.actual_at))||(!stop.plate&&!stop.driver))continue;
        const last=await client.query('SELECT * FROM shipment_handoffs WHERE order_id=$1 AND stop_id=$2 ORDER BY id DESC LIMIT 1',[orderId,stop.stop_id]);
        if(last.rows[0]?.plate===(stop.plate||null)&&last.rows[0]?.driver===(stop.driver||null))continue;
        await client.query(`INSERT INTO shipment_handoffs(order_id,leg_no,stop_id,plate,driver,accepted_by) VALUES($1,NULL,$2,$3,$4,$5)`,[orderId,stop.stop_id,stop.plate||null,stop.driver||null,actor]);
    }
}
async function startAcceptedTravel(client,order,crew,target){
    const leg=target.leg_no;if(![2,3].includes(leg)||target.stop_id)return {};
    const prefix='leg'+leg,state=crew.activity_status||null,base={...order,[prefix+'_completed']:crew.completed??order[prefix+'_completed'],
        [prefix+'_plate']:crew.plate,[prefix+'_driver']:crew.driver,[prefix+'_appointment']:crew.appointment??order[prefix+'_appointment']};
    if(tmsOperationDone(base,leg)||tmsOperationDone(base,3)||['arrived','working','waiting_unload'].includes(state))return {};
    if(state!=='travelling'){
        // Updating only status avoids the legacy UPDATE OF crew/completion trigger.
        // Child assignments and historical vehicle types remain authoritative.
        await client.query('UPDATE shipment_operations SET overall_status=$1,updated_at=CURRENT_TIMESTAMP WHERE order_id=$2',['กำลังเดินทาง',order.order_id]);
        await saveDispatchActivity(client,order.order_id,{[prefix+'_activity']:'travelling'},base);
    }
    const segments=leg===2?['after_pickup']:['after_pickup','after_delivery'];
    const released=await client.query('SELECT stop_id,released_at FROM shipment_stops WHERE order_id=$1 AND segment=ANY($2::text[]) AND released_at IS NOT NULL',[order.order_id,segments]);
    return {activities:{[prefix+'_activity']:'travelling'},overall_status:'กำลังเดินทาง',released_stops:released.rows};
}
module.exports={summarizeHandoffs,acceptCompletedLegs,acceptCompletedStops,startAcceptedTravel,actualFields};
