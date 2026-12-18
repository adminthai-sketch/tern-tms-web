// Creating a trip commits it first; only saved Orders are loaded into the editable grid.
const workspaceOrderRequests=new Map();
let workspaceOrderDialog=null,workspaceOrderOpening=false,workspaceOrderSubmitting=false;
function workspaceShowCreatedOrders(ids){
    requestAnimationFrame(()=>{
        const grid=hotGridInstance;if(!grid)return;
        const physical=grid.getSourceData().findIndex(row=>ids.includes(row.order_id));if(physical<0)return;
        const visual=grid.toVisualRow(physical);if(visual==null)return;
        const holder=document.querySelector('#container-grid-container .ht_master .wtHolder'),left=holder?.scrollLeft;
        grid.scrollViewportTo?.(visual,2);if(holder&&left!=null)holder.scrollLeft=left;
    });
}
async function workspaceAddBookingOrders(){
    if(workspaceOrderOpening)return;
    if(workspaceOrderSubmitting)return alert('กำลังเพิ่มเที่ยวและโหลดข้อมูล กรุณารอให้เสร็จก่อน');
    if(workspaceOrderDialog?.isConnected){workspaceOrderDialog.querySelector('input')?.focus();return;}
    workspaceOrderOpening=true;
    try{
        if(!await workspaceFinishEditing()||!workspaceReady())return;
        const raw=document.getElementById('filter-booking-no').value;
        const bookings=typeof TmsFilters==='undefined'?[raw].filter(Boolean):TmsFilters.values(raw);
        if(bookings.length!==1)return alert('เลือก Booking เดียวก่อนเพิ่มเที่ยว');
        const booking=bookings[0],template=rawShipmentList.find(row=>row.booking_no===booking&&!String(row.order_id).startsWith('ORD-ADD-'));
        if(!template)return alert('ไม่พบข้อมูล Booking นี้ กรุณาโหลดข้อมูลใหม่');
        const {dialog,close}=workspaceDialog('เพิ่มเที่ยว / ตู้เข้า Booking · '+booking,'blue');workspaceOrderDialog=dialog;
        const node=(tag,text)=>{const item=document.createElement(tag);if(text!==undefined)item.textContent=text;return item;};
        const context=node('p',[template.customer_name,template.job_owner,template.factory].filter(Boolean).join(' · '));context.className='text-sm text-slate-600 mb-3';
        const note=node('p','เพิ่มเป็นเที่ยวใหม่ใน Booking นี้ · ข้อมูลงานใช้หัว Booking เดิม ส่วนเบอร์ตู้ รถ คนขับ และสถานะเริ่มว่าง');note.className='text-xs text-slate-500 mb-4';
        const quantity=node('input');quantity.type='number';quantity.min='1';quantity.max='100';quantity.step='1';quantity.required=true;quantity.value='1';quantity.setAttribute('aria-label','จำนวนเที่ยวที่เพิ่ม');quantity.className='border rounded-lg p-2 w-full';
        const size=node('input');size.required=true;size.maxLength=50;size.value=template.container_size||'';size.setAttribute('aria-label','ขนาดตู้ของเที่ยวใหม่');size.className=quantity.className;
        const choices=node('datalist');choices.id='workspace-new-order-sizes';size.setAttribute('list',choices.id);
        const fillSizes=names=>{choices.replaceChildren(...[...new Set(names.filter(Boolean))].map(name=>{const option=node('option');option.value=name;return option;}));};
        fillSizes(rawShipmentList.filter(row=>row.booking_no===booking).map(row=>row.container_size));
        const row=node('div');row.className='grid grid-cols-2 gap-3 my-3';
        for(const [label,input]of [['จำนวนเที่ยว',quantity],['ขนาดตู้',size]]){const wrap=node('label',label);wrap.className='text-sm text-slate-700';wrap.append(input);row.append(wrap);}
        const status=node('p');status.id='workspace-create-orders-status';status.setAttribute('role','status');status.className='text-sm text-blue-800 my-3';
        const submit=node('button','เพิ่มและบันทึกเที่ยว');submit.id='workspace-create-orders-submit';submit.type='button';submit.className='w-full rounded-lg bg-blue-800 text-white font-semibold p-3';
        let request=workspaceOrderRequests.get(booking);
        if(request){quantity.value=request.body.quantity;size.value=request.body.container_size;quantity.disabled=size.disabled=true;status.textContent=request.result?'บันทึกเที่ยวแล้ว · กดเพื่อโหลดข้อมูลล่าสุด':'มีคำขอเดิมรอตรวจผล · กดอีกครั้งได้โดยไม่เพิ่มเที่ยวซ้ำ';submit.textContent=request.result?'โหลดเที่ยวที่เพิ่มแล้ว':'ตรวจผล / ลองอีกครั้ง';}
        submit.onclick=async()=>{
            if(submit.disabled)return;
            if(!quantity.reportValidity()||!size.reportValidity())return;
            if(!request){request={body:{request_id:crypto.randomUUID(),quantity:Number(quantity.value),container_size:size.value.trim().toUpperCase()},result:null};workspaceOrderRequests.set(booking,request);}
            submit.disabled=true;workspaceOrderSubmitting=true;quantity.disabled=size.disabled=true;status.textContent=request.result?'กำลังโหลดข้อมูลที่บันทึกแล้ว…':'กำลังเพิ่มและบันทึกเที่ยว…';
            try{
                if(!request.result)request.result=await tmsAuthenticatedRequest('/api/dispatch/bookings/'+encodeURIComponent(booking)+'/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request.body)});
                if(!Array.isArray(request.result.order_ids)||!request.result.order_ids.length)throw Error('ยังยืนยันรหัสเที่ยวที่เพิ่มไม่ได้ กรุณาตรวจผลด้วยคำขอเดิม');
                // A read failure must never create another trip.
                containerQuickFilter='';dispatchStage='all';document.getElementById('global-search').value='';
                if(await loadContainerGridData()===false){status.textContent='บันทึก '+request.result.order_ids.length+' เที่ยวแล้ว แต่โหลดตารางยังไม่สำเร็จ · กด “โหลดเที่ยวที่เพิ่มแล้ว” ได้โดยไม่เพิ่มซ้ำ';submit.textContent='โหลดเที่ยวที่เพิ่มแล้ว';return;}
                const ids=request.result.order_ids;workspaceOrderRequests.delete(booking);close();workspaceShowCreatedOrders(ids);
                alert('เพิ่มและบันทึก '+ids.length+' เที่ยวให้ Booking '+booking+' แล้ว\n'+ids.join(', ')+'\nข้อมูลจะยังอยู่หลังรีเฟรช');
            }catch(error){status.textContent=error.message+' · กลับมากดตรวจผลด้วยคำขอเดิมได้';submit.textContent=request.result?'โหลดเที่ยวที่เพิ่มแล้ว':'ตรวจผล / ลองอีกครั้ง';}
            finally{submit.disabled=false;workspaceOrderSubmitting=false;}
        };
        dialog.append(context,note,row,choices,status,submit);dialog.showModal();
        fetch('/api/container-sizes',{cache:'no-store'}).then(response=>response.json()).then(result=>{if(result.success&&dialog.isConnected)fillSizes([size.value,...result.data.map(item=>item.size_name)]);}).catch(()=>{});
    }finally{workspaceOrderOpening=false;}
}
