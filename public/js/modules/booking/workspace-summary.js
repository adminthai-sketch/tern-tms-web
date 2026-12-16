function workspaceUpdateProgress(){
    const host=document.getElementById('dispatch-progress-summary');if(!host||typeof rawShipmentList==='undefined')return;
    const rows=rawShipmentList.map(row=>({...row,...(typeof workspaceDirty==='undefined'?{}:workspaceDirty.get(row.order_id)||{})}));
    const value=id=>document.getElementById(id)?.value||'';
    const search=value('global-search').toLowerCase().trim();
    const matching=rows.filter(row=>[
        ['filter-run-date',String(row.run_date||'').slice(0,10)],
        ['filter-customer',String(row.customer_name||'').trim()],
        ['filter-booking-no',String(row.booking_no||'').trim()]
    ].every(([id,cell])=>typeof TmsFilters==='undefined'?!value(id)||value(id)===cell:TmsFilters.matches(value(id),cell))&&
        (!search||JSON.stringify(row).toLowerCase().includes(search)));
    const totals=TmsDispatchSummary.summarize(rows,matching),signature=JSON.stringify(totals);
    if(host.dataset.summary===signature)return;host.dataset.summary=signature;host.replaceChildren();
    for(const [key,title,unit]of [['bookings','Booking','ใบ'],['trips','เที่ยว','เที่ยว']]){
        const group=document.createElement('div');group.className='dispatch-progress-group';
        const label=document.createElement('strong');label.textContent=title;group.append(label);
        for(const [field,caption]of [['total','ทั้งหมด'],['pending','ค้าง'],['completed',key==='bookings'?'จบครบ':'จบ']]){
            const item=document.createElement('span');item.className='dispatch-progress-value progress-'+field;
            const count=document.createElement('b');count.textContent=totals[key][field].toLocaleString('th-TH');item.append(document.createTextNode(caption+' '),count,document.createTextNode(' '+unit));group.append(item);
        }
        group.title=key==='bookings'?'Booking จบครบเมื่อทุกเที่ยวของใบนั้นจบงาน รวมเที่ยวที่ซ่อนด้วยการค้นหา':'จำนวนเที่ยวตามตัวกรองด้านบน ก่อนเลือกเฉพาะงานค้างหรือตัวกรองด่วน';host.append(group);
    }
    const hint=document.createElement('small');hint.textContent='ตามตัวกรองที่เลือก · Booking จบเมื่อครบทุกเที่ยว';host.append(hint);
}
function workspaceMarkCompletedTrip(button,row){
    if(!TmsDispatchSummary.complete(row))return;
    const mark=document.createElement('span');mark.className='dispatch-trip-complete';mark.textContent='✓';mark.setAttribute('role','img');mark.setAttribute('aria-label','เที่ยวนี้เสร็จงานแล้ว');
    button.querySelector('i')?.replaceWith(mark);button.title='เที่ยวนี้เสร็จงานแล้ว · กดจัดรถเพื่อดูหรือแก้ไข';button.setAttribute('aria-label','จัดรถ · เที่ยวนี้เสร็จงานแล้ว');
}
window.addEventListener('DOMContentLoaded',workspaceUpdateProgress);
