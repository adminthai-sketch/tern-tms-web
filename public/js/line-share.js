(function(){
    const embedded=window.parent!==window&&new URLSearchParams(location.search).get('embed')==='dispatch';
    const tellParent=data=>{if(embedded)window.parent.postMessage(data,location.origin);};
    if(embedded){
        document.documentElement.classList.add('line-share-embedded');
        document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.defaultPrevented)tellParent({type:'tms:line-share-close'});});
    }
    const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
    let options={customers:[],recipients:[]},bookings=[],share=null,previewed=false,version=0,selectionVersion=0,admin=false;
    const selected=()=>[...document.querySelectorAll('#line-share-bookings input:checked')].map(e=>e.value);
    let pendingRequests=0;
    async function request(url,body){
        pendingRequests++;tellParent({type:'tms:line-share-busy',busy:true});
        try{return await tmsAuthenticatedRequest(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
        finally{pendingRequests--;tellParent({type:'tms:line-share-busy',busy:pendingRequests>0});}
    }
    function status(text,bad=false){$('line-share-status').textContent=text;$('line-share-status').classList.toggle('error',bad);}
    function reset(){selectionVersion++;share=null;previewed=false;$('line-share-url').value='';$('line-share-send').textContent='ส่งทาง LINE';for(const action of ['create','copy','send','revoke'])$('line-share-'+action).disabled=true;$('line-share-card').hidden=true;$('line-share-monitor-preview').replaceChildren();$('line-share-count').textContent='เลือก '+selected().length+' / '+bookings.length+' Booking';}
    function recipients(){const customer=$('line-share-customer').value;$('line-share-recipient').replaceChildren(new Option('เลือกผู้รับที่จับคู่ไว้',''));
        options.recipients.filter(r=>String(r.customer_id)===customer).forEach(r=>$('line-share-recipient').append(new Option(r.name+' · '+r.channel_name+' · '+(r.recipient_type==='group'?'กลุ่ม':'ส่วนตัว'),r.id)));
        if($('line-share-recipient').options.length===2)$('line-share-recipient').selectedIndex=1;
    }
    async function loadBookings(){
        const current=++version;bookings=[];$('line-share-bookings').replaceChildren();reset();recipients();
        if(!$('line-share-customer').value)return;
        try{
            const result=await tmsAuthenticatedRequest('/api/line/customer-bookings?'+new URLSearchParams({customer_id:$('line-share-customer').value}),{cache:'no-store'});if(current!==version)return;
            bookings=result.data;const preset=new Set(new URLSearchParams(location.search).getAll('booking'));
            for(const b of bookings){const label=node('label');label.className='booking-option';const input=node('input');input.type='checkbox';input.value=b.booking_no;input.checked=preset.has(b.booking_no);input.onchange=reset;
                const text=node('span');text.append(node('strong',b.booking_no),node('small',b.mode+' · '+b.run_date+' · เสร็จ '+b.completed+'/'+b.total+' เที่ยว'));label.append(input,text);$('line-share-bookings').append(label);}
            reset();status(bookings.length?'เลือก Booking ที่ให้ลูกค้าเห็น แล้วกดดูตัวอย่าง':'ไม่พบ Booking ที่ยังค้างของลูกค้ารายนี้');
        }catch(e){status(e.message,true);}
    }
    function card(data){const host=$('line-share-card');host.replaceChildren();host.hidden=false;const box=node('div');box.className='card';box.append(node('h3','TERN TMS · ติดตามงาน'));
        for(const b of data.slice(0,8))box.append(node('p',b.booking_no+' · เสร็จ '+b.completed+'/'+b.total+' เที่ยว'));box.append(node('span','ดูความคืบหน้างาน →'));host.append(box);
    }
    function history(){
        const host=$('line-share-history');host.replaceChildren();
        for(const row of options.shares||[]){const tr=node('tr');for(const value of [row.customer_name,row.recipient_name,row.booking_count])tr.append(node('td',value));
            const td=node('td'),open=node('button',row.revoked_at?'ยกเลิกแล้ว':'เปิดลิงก์เดิม');open.className='secondary';open.disabled=!!row.revoked_at;
            open.onclick=async()=>{open.disabled=true;try{
                const result=await tmsAuthenticatedRequest('/api/line/shares/'+row.id,{cache:'no-store'});
                $('line-share-customer').value=String(result.customer_id);await loadBookings();$('line-share-recipient').value=String(result.recipient_id);
                const selected=new Set(result.bookings.map(b=>b.booking_no));document.querySelectorAll('#line-share-bookings input').forEach(e=>e.checked=selected.has(e.value));reset();
                TmsLineMonitorView.render($('line-share-monitor-preview'),result.bookings);card(result.bookings);share={id:row.id,url:result.url};$('line-share-url').value=result.url;
                $('line-share-copy').disabled=false;$('line-share-send').disabled=!result.send_enabled;$('line-share-revoke').disabled=false;
                $('line-share-recipient-summary').textContent='ผู้รับ: '+result.recipient;status('เปิดลิงก์เดิมแล้ว · ถ้าส่งสำเร็จไปแล้ว ระบบจะไม่ส่งซ้ำ');
            }catch(e){status(e.message,true);}finally{open.disabled=!!row.revoked_at;}};td.append(open);
            if(admin&&!row.revoked_at){const revoke=node('button','ยกเลิก');revoke.className='danger';revoke.onclick=async()=>{revoke.disabled=true;try{await request('/api/line/shares/'+row.id+'/revoke',{});row.revoked_at=true;history();if(share?.id===row.id)reset();status('ยกเลิกลิงก์แล้ว');}catch(e){status(e.message,true);revoke.disabled=false;}};td.append(document.createTextNode(' '),revoke);}
            tr.append(td);host.append(tr);
        }
    }
    async function preview(){
        reset();const values=selected(),version=selectionVersion;if(!values.length){status('เลือก Booking อย่างน้อย 1 ใบ',true);return;}
        try{const result=await request('/api/line/share-preview',{customer_id:$('line-share-customer').value,bookings:values});
            if(version!==selectionVersion)return;TmsLineMonitorView.render($('line-share-monitor-preview'),result.data);card(result.data);previewed=result.data.length>0;$('line-share-create').disabled=!previewed||!$('line-share-recipient').value;
            $('line-share-recipient-summary').textContent='ผู้รับ: '+($('line-share-recipient').selectedOptions[0]?.textContent||'ยังไม่เลือกผู้รับ');
            status($('line-share-recipient').value?'ตรวจตัวอย่างแล้วกดสร้างลิงก์ได้เลย':'ยังไม่มีผู้รับ ให้ผู้มีสิทธิ์ผูกลูกค้าในเมนูจับคู่ลูกค้า LINE ก่อน',!$('line-share-recipient').value);
        }catch(e){status(e.message,true);}
    }
    async function create(){
        if(!previewed)return;const button=$('line-share-create'),version=selectionVersion;button.disabled=true;
        try{const result=await request('/api/line/shares',{customer_id:$('line-share-customer').value,recipient_id:$('line-share-recipient').value,bookings:selected()});if(version!==selectionVersion)return;share=result;$('line-share-url').value=result.url;$('line-share-copy').disabled=false;$('line-share-send').disabled=!options.recipients.find(r=>String(r.id)===$('line-share-recipient').value)?.send_enabled;$('line-share-revoke').disabled=false;status('สร้างลิงก์แล้ว · คัดลอกได้ทันที หรือกดส่งทาง LINE');}
        catch(e){status(e.message,true);button.disabled=false;}
    }
    document.addEventListener('DOMContentLoaded',async()=>{
        const user=JSON.parse(localStorage.getItem('tms_user')||'{}');admin=user.permissions?.admin===true||String(user.role).toUpperCase()==='ADMIN';$('line-admin-link').hidden=!admin;$('line-share-revoke').hidden=!admin;
        $('line-customers-link').hidden=!(admin||user.permissions?.line_customers===true);
        $('line-share-customer').onchange=loadBookings;$('line-share-recipient').onchange=reset;$('line-share-reload').onclick=loadBookings;
        for(const [name,checked]of [['all',true],['none',false]])$('line-share-'+name).onclick=()=>{document.querySelectorAll('#line-share-bookings input').forEach(e=>e.checked=checked);reset();};
        $('line-share-preview').onclick=preview;$('line-share-create').onclick=create;
        $('line-share-copy').onclick=async()=>{try{await navigator.clipboard.writeText(share.url);status('คัดลอกลิงก์แล้ว');}catch{$('line-share-url').focus();$('line-share-url').select();status('เลือก URL แล้ว กด Ctrl+C เพื่อคัดลอก');}};
        $('line-share-send').onclick=async()=>{if(!share)return;const button=$('line-share-send');button.disabled=true;try{const result=await request('/api/line/shares/'+share.id+'/send',{});status(result.message);button.textContent='LINE รับคำขอแล้ว';}catch(e){status(e.message,true);button.disabled=false;}};
        $('line-share-revoke').onclick=async()=>{if(!share)return;try{await request('/api/line/shares/'+share.id+'/revoke',{});reset();status('ยกเลิกลิงก์แล้ว');}catch(e){status(e.message,true);}};
        try{options=await tmsAuthenticatedRequest('/api/line/sharing-options',{cache:'no-store'});history();options.customers.forEach(c=>$('line-share-customer').append(new Option((c.short_name||c.customer_name)+' · '+c.id,c.id)));
            const customer=new URLSearchParams(location.search).get('customer_id');if(customer){$('line-share-customer').value=customer;await loadBookings();}else status('เลือกลูกค้าเพื่อโหลด Booking ที่ยังค้าง');}
        catch(e){status(e.message,true);}
    });
})();
