const {error,id,transaction,decrypt,lineRequest}=require('./line-core');
async function bindRecipient(pool,recipient,b,actor,customerOnly=false){
    id(recipient);const audience=b.audience,customer=audience==='customer'?id(b.customer_id):null;
    if(!(customerOnly?['customer','unassigned']:['customer','internal','unassigned']).includes(audience)||typeof b.is_enabled!=='boolean'||typeof b.label!=='string'||b.label.length>200)throw error('ระบุลูกค้าและชื่อผู้รับให้ถูกต้อง');
    await transaction(pool,async client=>{
        const target=(await client.query('SELECT channel_id FROM line_recipients WHERE id=$1',[recipient])).rows[0];if(!target)throw error('ไม่พบผู้รับ',404);
        await client.query('SELECT id FROM line_channels WHERE id=$1 FOR UPDATE',[target.channel_id]);
        const row=(await client.query('SELECT * FROM line_recipients WHERE id=$1 FOR UPDATE',[recipient])).rows[0];
        if(customerOnly&&row.audience==='internal')throw error('เมนูนี้จัดการได้เฉพาะผู้รับของลูกค้า',403);
        if(b.is_enabled&&(row.connection_status!=='active'||audience==='unassigned'))throw error('ผู้รับต้องเชื่อมต่ออยู่และจับคู่ก่อนเปิดใช้งาน');
        await client.query('UPDATE line_recipients SET audience=$1,customer_id=$2,label=$3 WHERE id=$4',[audience,customer,b.label.trim(),recipient]);
        await client.query('UPDATE line_recipients SET is_enabled=$1,approved_by=$2,approved_at=CASE WHEN $1 THEN now() ELSE NULL END WHERE id=$3',[b.is_enabled,b.is_enabled?actor:null,recipient]);
        if(String(row.customer_id)!==String(customer)||audience!=='customer'||!b.is_enabled)await client.query('UPDATE line_customer_shares SET revoked_at=COALESCE(revoked_at,now()) WHERE recipient_id=$1',[recipient]);
    });
}
async function refreshName(pool,recipient,customerOnly=false){
    id(recipient);const row=(await pool.query(`SELECT r.*,c.channel_id AS external_channel,x.token_ciphertext FROM line_recipients r
        JOIN line_channels c ON c.id=r.channel_id JOIN line_connections x ON x.channel_id=c.id WHERE r.id=$1`,[recipient])).rows[0];
    if(!row)throw error('ไม่พบผู้รับ',404);if(customerOnly&&row.audience==='internal')throw error('เมนูนี้จัดการได้เฉพาะผู้รับของลูกค้า',403);
    const path=row.recipient_type==='user'?'/v2/bot/profile/'+row.external_id:'/v2/bot/group/'+row.external_id+'/summary';
    const result=await lineRequest(path,decrypt(row.token_ciphertext,row.external_channel+':token'));
    if(!result.ok)throw error('ดึงชื่อจาก LINE ไม่สำเร็จ สามารถตั้งชื่อผู้รับเองได้');
    const data=await result.json(),name=String(data.displayName||data.groupName||'').slice(0,200);
    await pool.query('UPDATE line_recipients SET display_name=$1 WHERE id=$2',[name,recipient]);return name;
}
module.exports={bindRecipient,refreshName};
