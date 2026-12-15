(function(){
    const $=id=>document.getElementById(id);let timer,loading=false,finished=false;
    async function load(){
        if(loading||finished)return;loading=true;$('customer-monitor-refresh').disabled=true;
        try{
            if(new URLSearchParams(location.search).get('demo')==='1'){
                $('customer-monitor-name').textContent='ลูกค้าตัวอย่าง ABC';$('customer-monitor-status').textContent='ตัวอย่างหน้าตาเท่านั้น · ไม่ใช่ข้อมูลลูกค้าจริง';
                TmsLineMonitorView.render($('customer-monitor-bookings'),[{booking_no:'BK-DEMO-001',mode:'EXPORT',run_date:'2026-12-15',origin:'ลานรับตู้',factory:'โรงงานลูกค้า',destination:'ท่าเรือ',total:15,completed:8,
                    stations:{pickup:{done:15,total:15},delivery:{done:12,total:15},return:{done:8,total:15}},orders:Array.from({length:15},(_,i)=>({order_id:'เที่ยวตัวอย่าง '+(i+1),containers:['DEMO'+String(i+1).padStart(7,'0')],status:i<8?'ลงตู้เสร็จ / เสร็จงาน':i<12?'กำลังเดินทางไปท่าเรือ':'กำลังบรรจุที่โรงงาน'}))}]);return;
            }
            const token=location.hash.slice(1);if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('กรุณาเปิดลิงก์ติดตามงานที่ได้รับจาก TERN');
            const response=await fetch('/api/public/customer-monitor',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store',credentials:'omit'});
            const data=await response.json();if(!response.ok||!data.success){if(response.status===404||response.status===410){finished=true;clearInterval(timer);}throw Error(data.message||'โหลดข้อมูลไม่สำเร็จ');}
            $('customer-monitor-name').textContent=data.customer;$('customer-monitor-status').textContent=data.bookings.length+' Booking ที่ยังดำเนินงาน';$('customer-monitor-status').classList.remove('error');
            $('customer-monitor-time').textContent='อัปเดต '+new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'}).format(new Date(data.updated_at))+' น.';
            TmsLineMonitorView.render($('customer-monitor-bookings'),data.bookings);
        }catch(e){$('customer-monitor-bookings').replaceChildren();$('customer-monitor-status').textContent=e.message;$('customer-monitor-status').classList.add('error');}
        finally{loading=false;$('customer-monitor-refresh').disabled=finished;}
    }
    document.addEventListener('DOMContentLoaded',()=>{$('customer-monitor-refresh').onclick=load;load();if(new URLSearchParams(location.search).get('demo')!=='1')timer=setInterval(load,30000);});
})();
