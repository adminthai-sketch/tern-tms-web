const textFields=['location','plate','driver','drop_plate','drop_driver','pickup_plate','pickup_driver'];
const timeFields=['appointment','actual_at','drop_time','pickup_time'];
const bad=message=>Object.assign(new Error(message),{status:400});
function normalizeStops(stops){
    if(!Array.isArray(stops)||stops.length>200)throw bad('จำนวนลานแวะไม่ถูกต้อง');
    const ids=new Set();
    return stops.map(stop=>{
        if(!stop||typeof stop.stop_id!=='string'||!/^\w[\w-]{0,99}$/.test(stop.stop_id)||ids.has(stop.stop_id))throw bad('รหัสลานแวะซ้ำหรือไม่ถูกต้อง');
        ids.add(stop.stop_id);
        if(!['after_pickup','after_delivery'].includes(stop.segment)||!Number.isInteger(stop.position)||stop.position<0||typeof stop.completed!=='boolean')throw bad('ลำดับลานแวะไม่ถูกต้อง');
        const result={stop_id:stop.stop_id,segment:stop.segment,position:stop.position,completed:stop.completed};
        for(const key of textFields){
            if(stop[key]!=null&&(typeof stop[key]!=='string'||stop[key].length>1000))throw bad('ข้อมูลลานแวะไม่ถูกต้อง');
            result[key]=stop[key]?.trim()||null;
        }
        for(const key of timeFields){
            const value=stop[key]||null;
            if(value&&(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(value)||!Number.isFinite(Date.parse(value.replace(' ','T')+'+07:00'))))throw bad('วันเวลาลานแวะไม่ถูกต้อง');
            result[key]=value?value.replace(' ','T')+(value.length===16?':00':''):null;
        }
        // Legacy readers use the crew that takes the container out of the yard.
        result.pickup_plate=stop.pickup_plate===undefined?result.plate:result.pickup_plate;
        result.pickup_driver=stop.pickup_driver===undefined?result.driver:result.pickup_driver;
        result.plate=result.pickup_plate||result.drop_plate;
        result.driver=result.pickup_driver||result.drop_driver;
        return result;
    });
}
function stopSignature(stops){return JSON.stringify(normalizeStops(stops).sort((a,b)=>a.stop_id.localeCompare(b.stop_id)));}
module.exports={normalizeStops,stopSignature};
