// Shared master-data writes. One client owns validation, writes and rollback for the whole request.
const failure=(message,status=400)=>Object.assign(new Error(message),{status});
const blank=value=>value==null||String(value).trim()==='';
function text(value,label,max=1000){
    if(value==null)return '';
    if(!['string','number'].includes(typeof value)||String(value).trim().length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(String(value)))throw failure(label+' ไม่ถูกต้องหรือยาวเกินกำหนด');
    return String(value).trim();
}
function idOf(value){
    if(blank(value))return null;
    const id=Number(value);if(!Number.isSafeInteger(id)||id<=0||id>2147483647)throw failure('รหัสรายการไม่ถูกต้อง');
    return id;
}
function requestRows(body,width){
    if(!body||!Array.isArray(body.data)||body.data.length>10000)throw failure('รายการที่ส่งมาบันทึกไม่ถูกต้อง');
    if(body.deletedIds!=null&&!Array.isArray(body.deletedIds))throw failure('รายการที่ต้องการลบไม่ถูกต้อง');
    const deletedIds=[...new Set((body.deletedIds||[]).map(idOf))];
    if(deletedIds.includes(null))throw failure('รหัสรายการลบไม่ถูกต้อง');
    const rows=[],ids=new Set();
    for(const input of body.data){
        if(!Array.isArray(input))throw failure('รูปแบบแถวข้อมูลไม่ถูกต้อง');
        const row=Array.from({length:width},(_,i)=>input[i]??null),id=idOf(row[0]);
        if(!id&&row.slice(1).every(blank))continue;
        if(id&&ids.has(id))throw failure('มีรหัสรายการซ้ำในข้อมูลที่บันทึก');
        if(id&&deletedIds.includes(id))throw failure('รายการเดียวกันถูกสั่งแก้ไขและลบ');
        if(id)ids.add(id);row[0]=id;rows.push(row);
    }
    return {rows,deletedIds};
}
function errorResult(error){
    if(error.status)return {status:error.status,message:error.message};
    if(error.code==='23505')return {status:409,message:'ข้อมูลซ้ำกับรายการที่มีอยู่ กรุณาตรวจทะเบียน ชื่อ หรือรหัสแล้วลองใหม่'};
    if(error.code==='23503')return {status:409,message:'รายการนี้มีข้อมูลอื่นอ้างอิงอยู่ กรุณาปิดใช้งานแทนการลบ หรือตรวจข้อมูลที่เลือก'};
    if(['42P01','42703'].includes(error.code))return {status:503,message:'โครงสร้างฐานข้อมูลไม่ตรงกับระบบ ('+error.code+') กรุณาตรวจตารางและคอลัมน์'};
    if(['23502','23514','22001','22P02'].includes(error.code))return {status:400,message:'ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง ('+error.code+') กรุณาตรวจช่องที่กรอก'};
    return {status:503,message:'บันทึกไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วลองใหม่ ข้อมูลทั้งชุดยังไม่ถูกบันทึก'};
}
async function transaction(pool,res,work,message){
    let client,begun=false;
    try{
        client=await pool.connect();await client.query('BEGIN');begun=true;
        const extra=await work(client);
        await client.query('COMMIT');begun=false;
        res.json({success:true,message,...extra});
    }catch(error){
        if(client&&begun)try{await client.query('ROLLBACK');}catch{}
        const result=errorResult(error);res.status(result.status).json({success:false,message:result.message});
    }finally{if(client)client.release();}
}
async function timestampTables(client,tables){
    const result=await client.query("SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='updated_at' AND table_name=ANY($1::text[])",[tables]);
    return new Set(result.rows.map(row=>row.table_name));
}
async function update(client,table,id,fields,values,stamped){
    const setters=fields.map((field,i)=>field+'=$'+(i+1));
    if(stamped?.has(table))setters.push('updated_at=CURRENT_TIMESTAMP');
    const result=await client.query(`UPDATE ${table} SET ${setters.join(',')} WHERE id=$${values.length+1} RETURNING id`,[...values,id]);
    if(!result.rows.length)throw failure('รายการถูกลบหรือเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่',409);
    return id;
}
async function insert(client,table,fields,values){
    const result=await client.query(`INSERT INTO ${table} (${fields.join(',')}) VALUES (${values.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,values);
    return result.rows[0]?.id;
}
async function remove(client,table,ids){if(ids.length)await client.query(`DELETE FROM ${table} WHERE id=ANY($1::int[])`,[ids]);}
function number(value,label,fallback=0){
    if(blank(value))return fallback;
    const result=Number(String(value).replace(/,/g,''));
    if(!Number.isFinite(result)||result<0)throw failure(label+' ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    return result;
}
function required(value,label,max){const result=text(value,label,max);if(!result)throw failure('กรุณากรอก'+label+'ให้ครบทุกแถว');return result;}
function status(value,choices){const result=blank(value)?'ACTIVE':text(value,'สถานะ');if(!choices.includes(result))throw failure('สถานะไม่ถูกต้อง: '+result);return result;}
module.exports={failure,blank,text,idOf,requestRows,errorResult,transaction,timestampTables,update,insert,remove,number,required,status};
