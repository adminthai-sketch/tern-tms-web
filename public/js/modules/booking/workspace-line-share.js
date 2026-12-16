(function(){
    let opening=false,popup=null;
    function makePopup(){
        const dialog=document.createElement('dialog');dialog.id='dispatch-line-share-dialog';dialog.className='dispatch-line-share-dialog';
        dialog.setAttribute('aria-labelledby','dispatch-line-share-title');dialog.setAttribute('aria-describedby','dispatch-line-share-hint');
        const header=document.createElement('div');header.className='dispatch-line-share-heading';
        const heading=document.createElement('div'),title=document.createElement('h2'),hint=document.createElement('p');
        title.id='dispatch-line-share-title';title.textContent='ส่งสรุปให้ลูกค้า';
        hint.id='dispatch-line-share-hint';hint.textContent='เลือกผู้รับและตรวจตัวอย่างก่อนส่ง · ปิดหน้าต่างเพื่อกลับไปจัดรถ';heading.append(title,hint);
        const actions=document.createElement('div');actions.className='dispatch-line-share-actions';
        const full=document.createElement('a');full.textContent='เปิดหน้าเต็ม ↗';full.target='_blank';full.rel='noopener';
        const close=document.createElement('button');close.type='button';close.className='dispatch-line-share-close';close.textContent='✕ ปิด';close.setAttribute('aria-label','ปิดหน้าส่งสรุป กลับไปจัดรถ');
        const frame=document.createElement('iframe');frame.className='dispatch-line-share-frame';frame.title='เลือก Booking และส่งสรุปให้ลูกค้าทาง LINE';frame.setAttribute('allow','clipboard-write');
        const state={dialog,frame,full,close,source:'',busy:false,focus:null,scroll:null};
        close.onclick=()=>dialog.close();
        dialog.addEventListener('close',()=>{
            state.focus?.focus({preventScroll:true});
            if(state.scroll&&typeof workspaceRestoreScroll==='function')workspaceRestoreScroll(state.scroll);
        });
        // Keep the frame alive when closed so an explicit send can finish and retain its result.
        window.addEventListener('message',event=>{
            if(event.origin!==location.origin||event.source!==frame.contentWindow)return;
            if(event.data?.type==='tms:line-share-busy')state.busy=event.data.busy===true;
            if(event.data?.type==='tms:line-share-close'&&dialog.open)dialog.close();
        });
        actions.append(full,close);header.append(heading,actions);dialog.append(header,frame);document.body.append(dialog);return state;
    }
    window.openCustomerLineShare=async function(){
        if(opening)return;
        if(popup?.dialog.open){popup.close.focus({preventScroll:true});return;}
        opening=true;const button=document.getElementById('btn-customer-line-share'),focus=document.activeElement;
        const scroll=typeof workspaceCaptureScroll==='function'?workspaceCaptureScroll():null;
        if(button){button.disabled=true;button.setAttribute('aria-busy','true');}
        try{
            if(await saveGridChanges()!==true)throw Error('บันทึกข้อมูลที่แก้ไขให้สำเร็จก่อนส่งสรุปให้ลูกค้า');
            const picked=workspaceExportRows(hotGridInstance,'selected',workspaceSelected),rows=picked.length?picked:workspaceExportRows(hotGridInstance,'all',workspaceSelected);
            const customers=[...new Set(rows.map(r=>r.customer_id).filter(Boolean).map(String))];
            if(!rows.length||customers.length!==1||rows.some(r=>!r.customer_id))throw Error('กรองหรือติ๊กเลือกเที่ยวของลูกค้าเดียวกันก่อนส่งสรุป');
            const bookings=[...new Set(rows.map(r=>r.booking_no))].sort();if(bookings.length>50)throw Error('เลือก Booking ไม่เกิน 50 ใบต่อหนึ่งลิงก์');
            const query=new URLSearchParams({customer_id:customers[0]});for(const booking of bookings)query.append('booking',booking);
            const source='/line-share.html?'+query;
            popup=popup||makePopup();popup.focus=focus;popup.scroll=scroll;
            if(popup.busy&&popup.source!==source){popup.dialog.showModal();popup.close.focus({preventScroll:true});throw Error('หน้าส่งสรุปเดิมกำลังดำเนินการ กรุณารอผลก่อนเปลี่ยน Booking');}
            if(popup.source!==source){popup.busy=false;popup.source=source;popup.full.href=source;popup.frame.src=source+'&embed=dispatch';}
            popup.dialog.showModal();popup.close.focus({preventScroll:true});
        }catch(e){alert(e.message);}
        finally{opening=false;if(button){button.disabled=false;button.removeAttribute('aria-busy');}}
    };
})();
