const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function validate(input){
    if(!input||typeof input.request_id!=='string'||!/^[-a-zA-Z0-9]{16,80}$/.test(input.request_id))throw fail('รหัสคำขอเพิ่มเที่ยวไม่ถูกต้อง');
    if(!Number.isSafeInteger(input.quantity)||input.quantity<1||input.quantity>100)throw fail('เพิ่มได้ครั้งละ 1–100 เที่ยว');
    if(typeof input.container_size!=='string'||!input.container_size.trim()||input.container_size.length>50)throw fail('กรุณาระบุขนาดตู้');
    return {request_id:input.request_id,quantity:input.quantity,container_size:input.container_size.trim().toUpperCase()};
}
function sizesAfterAdd(booking,request){
    const list=Array.isArray(booking.container_list)?booking.container_list.map(row=>({qty:Number(row.qty),size:String(row.size).trim().toUpperCase()})):booking.container_size?[{qty:Number(booking.container_count||0),size:String(booking.container_size).trim().toUpperCase()}]:null;
    if(!list)return null;
    const existing=list.find(row=>row.size===request.container_size);
    if(existing)existing.qty+=request.quantity;else list.push({qty:request.quantity,size:request.container_size});
    return list;
}
async function createBookingOrders(client,bookingNo,input,actor){
    const request=validate(input);
    if(typeof bookingNo!=='string'||!bookingNo.trim()||bookingNo.length>200)throw fail('เลือก Booking ให้ถูกต้อง');
    // The request lock and audit record make retries safe even if the first response was lost.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['dispatch-create:'+bookingNo+':'+request.request_id]);
    const previous=await client.query(`SELECT a.order_id,a.after_data,s.booking_no FROM dispatch_document_audit a
        LEFT JOIN shipment_operations s ON s.order_id=a.order_id
        WHERE a.action='create-order' AND a.after_data->>'request_id'=$1 AND a.after_data->>'booking_no'=$2 ORDER BY a.id`,[request.request_id,bookingNo]);
    if(previous.rows.length){
        if(previous.rows.length!==request.quantity||previous.rows.some(row=>row.after_data.container_size!==request.container_size))throw fail('คำขอนี้เพิ่มเที่ยวไปแล้วด้วยจำนวนหรือขนาดอื่น กรุณาโหลดข้อมูลก่อนเพิ่มใหม่',409);
        if(previous.rows.some(row=>row.booking_no!==bookingNo))throw fail('เที่ยวจากคำขอนี้ถูกลบหรือเปลี่ยนแปลงไปแล้ว กรุณาโหลดข้อมูลก่อน',409);
        return {order_ids:previous.rows.map(row=>row.order_id),replayed:true};
    }
    const selected=await client.query('SELECT * FROM bookings WHERE booking_no=$1 FOR UPDATE',[bookingNo]);
    const booking=selected.rows[0];if(!booking)throw fail('ไม่พบ Booking ที่ต้องการเพิ่มเที่ยว',404);
    const date=String(booking.run_date||'').slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw fail('Booking นี้ยังไม่มีวันที่วิ่งงานที่ถูกต้อง');
    const prefix='ORD-'+date.replace(/-/g,'').slice(2)+'-';
    await client.query('SELECT pg_advisory_xact_lock(718204)');
    const last=await client.query('SELECT order_id FROM shipment_operations WHERE order_id LIKE $1 ORDER BY length(order_id) DESC,order_id DESC LIMIT 1',[prefix+'%']);
    const tail=last.rows[0]?.order_id?.slice(prefix.length),start=tail&&/^\d+$/.test(tail)?Number(tail)+1:1;
    const ids=[];
    for(let n=0;n<request.quantity;n++){
        const id=prefix+String(start+n).padStart(3,'0');ids.push(id);
        await client.query("INSERT INTO shipment_operations(order_id,booking_no,overall_status,order_container_size) VALUES($1,$2,'รอจัดรถ',$3)",[id,bookingNo,request.container_size]);
        await client.query('INSERT INTO financials(order_id,trip_fee,trans_fee) VALUES($1,$2,$3)',[id,booking.trip_fee??0,booking.trans_fee??0]);
        await client.query("INSERT INTO dispatch_document_audit(order_id,actor,action,after_data) VALUES($1,$2,'create-order',$3::jsonb)",[id,String(actor),JSON.stringify({...request,booking_no:bookingNo})]);
    }
    const list=sizesAfterAdd(booking,request),count=Number(booking.container_count||0)+request.quantity;
    if(list)await client.query('UPDATE bookings SET container_count=$1,container_list=$2::jsonb,container_size=$3,updated_at=CURRENT_TIMESTAMP WHERE id=$4',[count,JSON.stringify(list),list.length===1?list[0].size:null,booking.id]);
    else await client.query('UPDATE bookings SET container_count=$1,updated_at=CURRENT_TIMESTAMP WHERE id=$2',[count,booking.id]);
    return {order_ids:ids,replayed:false};
}
module.exports={createBookingOrders,validate,sizesAfterAdd};
