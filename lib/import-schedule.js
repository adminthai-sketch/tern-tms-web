const dates=require('../public/js/import-dates');
const own=(row,key)=>Object.prototype.hasOwnProperty.call(row,key);
const fail=message=>Object.assign(new Error(message),{status:400});
function dateInput(value){if(value===null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!dates.date(value))throw fail('วันที่ต้องเป็น YYYY-MM-DD');return value;}
function timeInput(value){
    if(value===null||value==='')return null;
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(value)||!dates.date(value)||!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value.slice(11)))throw fail('รูปแบบวันเวลาไม่ถูกต้อง');
    return value.replace('T',' ');
}
function migrationError(error){
    if(error.code==='42703'&&/detention|order_rent_date|order_demurrage|import_return_actual_at/i.test(error.message||''))return Object.assign(new Error('กรุณารัน sql/017-import-detention.sql บนฐาน TMS ก่อนบันทึกข้อมูล IMPORT ชุดใหม่'),{status:503});
    return error;
}
async function saveHeader(client,input,saved,before){
    if(String(saved.mode).toUpperCase()!=='IMPORT')return saved;
    if(own(input,'import_return_actual_at')){
        const result=await client.query('UPDATE bookings SET import_return_actual_at = $1 WHERE id = $2 RETURNING *',[timeInput(input.import_return_actual_at),saved.id]);saved=result.rows[0];
    }
    if(!['detention_date','detention_manual','unload_date'].some(key=>own(input,key)))return saved;
    let manual=dates.yes(before?.detention_manual),value=before?.detention_date??null;
    if(own(input,'detention_manual')){if(typeof input.detention_manual!=='boolean')throw fail('รูปแบบกำหนดคืนตู้ไม่ถูกต้อง');manual=input.detention_manual;}
    else if(own(input,'detention_date'))manual=true;
    if(manual&&own(input,'detention_date'))value=dateInput(input.detention_date);
    if(!manual)value=dates.plusThree(saved.unload_date);
    const result=await client.query('UPDATE bookings SET detention_date = $1, detention_manual = $2 WHERE id = $3 RETURNING *',[value,manual,saved.id]);
    return result.rows[0];
}
function orderPatch(input,before){
    const fields=['order_rent_date','order_demurrage','order_detention_date','order_detention_manual'];
    const supplied=fields.filter(key=>own(input,key));if(!supplied.length)return {};
    if(String(before.mode).toUpperCase()!=='IMPORT')throw fail('ช่อง RENT / DEMURRAGE / DETENTION ใช้สำหรับ IMPORT เท่านั้น');
    const patch={};for(const field of supplied){
        if(field==='order_detention_manual'){if(typeof input[field]!=='boolean')throw fail('รูปแบบกำหนดคืนตู้ไม่ถูกต้อง');patch[field]=input[field];}
        else patch[field]=field==='order_demurrage'?timeInput(input[field]):dateInput(input[field]);
    }
    if(own(patch,'order_detention_date')&&!own(patch,'order_detention_manual'))patch.order_detention_manual=true;
    if(patch.order_detention_manual===false)patch.order_detention_date=null;
    return patch;
}
module.exports={saveHeader,orderPatch,dateInput,timeInput,migrationError};
