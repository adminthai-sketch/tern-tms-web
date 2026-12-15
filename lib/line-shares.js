const crypto=require('node:crypto');
const {error,encrypt,decrypt,hashToken,shareUrl}=require('./line-core');
const {loadBookings,bookingList,flexMessage}=require('./line-monitor');
async function target(client,recipient,customer){
    const ref=(await client.query('SELECT channel_id FROM line_recipients WHERE id=$1',[recipient])).rows[0];if(!ref)throw error('ไม่พบผู้รับ',404);
    const channel=(await client.query(`SELECT c.*,x.send_enabled,x.token_ciphertext FROM line_channels c JOIN line_connections x ON x.channel_id=c.id WHERE c.id=$1 FOR SHARE OF c,x`,[ref.channel_id])).rows[0];
    const r=(await client.query('SELECT * FROM line_recipients WHERE id=$1 FOR SHARE',[recipient])).rows[0];
    if(!channel?.is_active||!r.is_enabled||r.connection_status!=='active'||r.audience!=='customer'||String(r.customer_id)!==String(customer))throw error('ผู้รับยังไม่พร้อมใช้งาน หรือไม่ได้จับคู่กับลูกค้าที่เลือก',409);
    return {recipient:r,channel};
}
async function createShare(client,customer,recipient,bookings,actor){
    bookingList(bookings);await target(client,recipient,customer);const data=await loadBookings(client,customer,bookings);
    const active=data.filter(b=>!b.closed&&b.total>0);if(!active.length)throw error('Booking ที่เลือกจบครบแล้ว หรือยังไม่มีเที่ยว',410);
    const share=crypto.randomUUID(),token=crypto.randomBytes(32).toString('base64url');
    await client.query(`INSERT INTO line_customer_shares(id,customer_id,recipient_id,token_hash,token_ciphertext,created_by) VALUES($1,$2,$3,$4,$5,$6)`,[share,customer,recipient,hashToken(token),encrypt(token,share+':share'),actor]);
    for(const b of active)await client.query('INSERT INTO line_share_bookings(share_id,booking_no) VALUES($1,$2)',[share,b.booking_no]);
    return {id:share,url:shareUrl(token),bookings:active};
}
async function readShare(client,reference,byToken=false){
    const found=(await client.query('SELECT * FROM line_customer_shares WHERE '+(byToken?'token_hash':'id')+'=$1',[reference])).rows[0];
    if(!found)throw error('ไม่พบลิงก์ติดตามงาน',404);
    const context=await target(client,found.recipient_id,found.customer_id).catch(e=>{if(e.status===409||e.status===404)throw error('ลิงก์นี้หมดอายุหรือถูกยกเลิกแล้ว',410);throw e;});
    const share=(await client.query('SELECT * FROM line_customer_shares WHERE id=$1 FOR UPDATE',[found.id])).rows[0];
    if(share.revoked_at)throw error('ลิงก์นี้หมดอายุหรือถูกยกเลิกแล้ว',410);
    const scope=(await client.query('SELECT booking_no FROM line_share_bookings WHERE share_id=$1 AND closed_at IS NULL',[share.id])).rows.map(r=>r.booking_no);
    const data=scope.length?await loadBookings(client,share.customer_id,scope).catch(e=>{if(e.status===409)throw error('ลิงก์นี้หมดอายุหรือถูกยกเลิกแล้ว',410);throw e;}):[];
    for(const b of data.filter(b=>b.closed))await client.query('UPDATE line_share_bookings SET closed_at=now() WHERE share_id=$1 AND booking_no=$2 AND closed_at IS NULL',[share.id,b.booking_no]);
    const active=data.filter(b=>!b.closed&&b.total>0),customer=(await client.query('SELECT COALESCE(NULLIF(short_name,\'\'),customer_name) AS name FROM customers WHERE id=$1',[share.customer_id])).rows[0]?.name||'ลูกค้า';
    // Return expired instead of throwing: persist the per-Booking expiry even if the last Booking just finished.
    return {share,...context,customer,bookings:active,expired:!active.length};
}
function shareMessage(data){
    if(data.expired)throw error('งานเสร็จสิ้นแล้ว ลิงก์นี้หมดอายุ',410);
    const url=shareUrl(decrypt(data.share.token_ciphertext,data.share.id+':share'));
    return {url,messages:flexMessage(data.customer,data.bookings,url)};
}
module.exports={target,createShare,readShare,shareMessage};
