window.openCustomerLineShare=async function(){
    try{
        if(await saveGridChanges()!==true)throw Error('บันทึกข้อมูลที่แก้ไขให้สำเร็จก่อนส่งสรุปให้ลูกค้า');
        const picked=workspaceExportRows(hotGridInstance,'selected',workspaceSelected),rows=picked.length?picked:workspaceExportRows(hotGridInstance,'all',workspaceSelected);
        const customers=[...new Set(rows.map(r=>r.customer_id).filter(Boolean).map(String))];
        if(!rows.length||customers.length!==1||rows.some(r=>!r.customer_id))throw Error('กรองหรือติ๊กเลือกเที่ยวของลูกค้าเดียวกันก่อนส่งสรุป');
        const bookings=[...new Set(rows.map(r=>r.booking_no))];if(bookings.length>50)throw Error('เลือก Booking ไม่เกิน 50 ใบต่อหนึ่งลิงก์');
        const query=new URLSearchParams({customer_id:customers[0]});for(const booking of bookings)query.append('booking',booking);
        location.href='/line-share.html?'+query;
    }catch(e){alert(e.message);}
};
