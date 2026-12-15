(function(){
    'use strict';
    const $=id=>document.getElementById(id),report=()=>TmsCustomerReport;
    const money=cents=>(cents/100).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
    const number=value=>value.toLocaleString('th-TH'),date=value=>value.split('-').reverse().join('/');
    let data,period,requestId=0,orderRequest=0,selectedCustomer,orderPage=1,returnFocus;
    const active=()=>$('dashboard-tab-customers').getAttribute('aria-selected')==='true';
    const node=(tag,text,className)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(className)element.className=className;return element;};
    const currentQuery=()=>window.TmsDashboardDate?.query()||({month:$('dashboard-month').value,as_of:$('dashboard-date').value});
    function customerButton(customer){const button=node('button',customer.name,'customer-name-button');button.type='button';button.onclick=()=>openOrders(customer,button);return button;}
    function hasPermission(permission){let user;try{user=JSON.parse(localStorage.getItem('tms_user')||'null');}catch{}return user?.permissions?.[permission]===true||user?.permissions?.admin===true||String(user?.role).toUpperCase()==='ADMIN';}
    function changeText(current,previous){const value=report().growth(current,previous);return value===null?(current>0?'ไม่มีฐานช่วงก่อนหน้า':'—'):`${value>0?'+':''}${value.toFixed(1)}%`;}
    function comparison(current,previous){const host=node('td');host.append(node('span',changeText(current.revenue_cents,previous.revenue_cents),current.revenue_cents>=previous.revenue_cents?'customer-positive':'customer-negative'));
        host.append(node('small',`เที่ยว ${changeText(current.trips,previous.trips)} · เดิม ${number(previous.trips)} เที่ยว`,'customer-change'));return host;}
    function selectedRows(){const key=$('customer-filter').value,sort=$('customer-sort').value;
        return data.customers.filter(row=>!key||row.key===key).sort((a,b)=>b.current[sort]-a.current[sort]||String(a.name).localeCompare(String(b.name),'th'));}
    function render(){
        if(!data)return;const rows=selectedRows(),total=report().sum(rows),previous=report().sum(rows.map(row=>({current:row.previous})));
        $('customer-period').textContent=`${date(period.start)} – ${date(period.as_of)} · เทียบ ${date(period.previous_start)} – ${date(period.previous_as_of)} · สถานะงาน/IV ตามข้อมูลล่าสุด`;
        $('customer-kpi-count').textContent=number(rows.filter(row=>row.current.trips>0).length);
        $('customer-kpi-trips').textContent=`${number(total.trips)} เที่ยว · จบ ${number(total.completed_trips)} · กำลังทำ ${number(total.trips-total.completed_trips)}`;
        $('customer-kpi-revenue').textContent=money(total.revenue_cents);
        $('customer-kpi-components').textContent=`ค่าขนส่ง ${money(total.base_cents)} + รายได้เพิ่ม ${money(total.extra_cents)} บาท`;
        $('customer-kpi-average').textContent=total.trips?money(total.revenue_cents/total.trips):'—';
        $('customer-kpi-pending').textContent=money(total.pending_cents);$('customer-kpi-pending-trips').textContent=`${number(total.pending_trips)} เที่ยว · บาท`;
        const host=$('customer-summary');host.replaceChildren();$('customer-total').replaceChildren();$('customer-costs').replaceChildren();
        function rowCells(row,metrics,old,isTotal=false){
            const tr=node('tr'),heading=node('th');heading.scope='row';
            if(isTotal)heading.textContent='รวมที่แสดง';else{heading.append(customerButton(row),node('small',`${row.billingName||'ยังไม่มีชื่อออกบิล'} · ${row.key==='unassigned'?'ไม่ผูกลูกค้า':'รหัส '+row.key}`));}
            tr.append(heading);
            const share=data.total.revenue_cents?`${(metrics.revenue_cents/data.total.revenue_cents*100).toFixed(1)}%`:'—';
            for(const value of [number(metrics.trips),`${number(metrics.completed_trips)} / ${number(metrics.trips-metrics.completed_trips)}`,money(metrics.base_cents),money(metrics.extra_cents),money(metrics.revenue_cents),metrics.trips?money(metrics.revenue_cents/metrics.trips):'—',share])tr.append(node('td',value));
            for(const [cents,trips]of [[metrics.pending_cents,metrics.pending_trips],[metrics.billed_cents,metrics.billed_trips]]){const cell=node('td',money(cents));cell.append(node('small',number(trips)+' เที่ยว'));tr.append(cell);}
            tr.append(comparison(metrics,old));return tr;
        }
        for(const customer of rows){
            host.append(rowCells(customer,customer.current,customer.previous));
            const tr=node('tr'),heading=node('th');heading.scope='row';heading.append(customerButton(customer));tr.append(heading);
            for(const value of [money(customer.current.cost_cents),money(customer.current.revenue_cents-customer.current.cost_cents),`${number(customer.current.cost_recorded_trips)} / ${number(customer.current.trips)}`,
                customer.routes.map(route=>`${[route.origin,route.factory,route.destination].filter(Boolean).join(' → ')||'ยังไม่ระบุเส้นทาง'} (${route.trips} เที่ยว)`).join(' · ')||'—',
                customer.vehicleTypes.map(type=>`${type.vehicle_type} (${type.trips} เที่ยว)`).join(' · ')||'—'])tr.append(node('td',value));$('customer-costs').append(tr);
        }
        if(rows.length)$('customer-total').append(rowCells(null,total,previous,true));else{const tr=node('tr'),td=node('td','ไม่พบลูกค้าในช่วงวันที่เลือก');td.colSpan=11;tr.append(td);host.append(tr);}
        $('customer-table-count').textContent=number(rows.length)+' ลูกค้า';
        const ranking=rows.filter(row=>row.current.trips>0).sort((a,b)=>b.current.revenue_cents-a.current.revenue_cents||a.key.localeCompare(b.key)).slice(0,10),max=Math.max(1,...ranking.map(row=>row.current.revenue_cents));
        $('customer-ranking').replaceChildren();
        for(const customer of ranking){const line=node('div',undefined,'customer-ranking-row'),track=node('div',undefined,'customer-track'),bar=node('div',undefined,'customer-bar');bar.style.width=Math.max(0,customer.current.revenue_cents/max*100)+'%';track.setAttribute('aria-hidden','true');track.append(bar);
            line.append(customerButton(customer),track,node('strong',money(customer.current.revenue_cents)+' บาท'));$('customer-ranking').append(line);}
        if(!ranking.length)$('customer-ranking').append(node('p','ยังไม่มีเที่ยวในช่วงวันที่เลือก','muted'));
    }
    function closeOrders(){orderRequest++;const dialog=$('customer-orders-dialog');if(dialog.open)dialog.close();returnFocus?.focus();}
    async function load(){
        if(!active()||!$('dashboard-filters').reportValidity())return;
        const id=++requestId,query=currentQuery();closeOrders();data=null;$('customer-content').hidden=true;
        $('customer-status').textContent='กำลังโหลดสรุปลูกค้า…';$('customer-reload').disabled=true;
        try{
            const result=await tmsAuthenticatedRequest('/api/analytics/customers?'+new URLSearchParams(query),{cache:'no-store'});if(id!==requestId)return;
            if(window.TmsDashboardDate?.apply(result.data,result.month))return;
            data=report().model(result.data);period=result;const selected=$('customer-filter').value;
            $('customer-filter').replaceChildren(new Option('ลูกค้าทั้งหมด',''));
            for(const row of [...data.customers].sort((a,b)=>String(a.name).localeCompare(String(b.name),'th')))$('customer-filter').append(new Option(`${row.name} · ${row.key==='unassigned'?'ยังไม่ผูกลูกค้า':'#'+row.key}`,row.key));
            if(data.customers.some(row=>row.key===selected))$('customer-filter').value=selected;
            render();$('customer-content').hidden=false;$('customer-status').textContent=data.customers.length?'':'ไม่มีเที่ยวในช่วงที่เลือกและช่วงเปรียบเทียบ';
        }catch(error){if(id===requestId){data=null;$('customer-status').textContent=error.message;}}
        finally{if(id===requestId)$('customer-reload').disabled=false;}
    }
    async function loadOrders(page){
        const id=++orderRequest;orderPage=page;$('customer-orders').replaceChildren();$('customer-orders-page').textContent='';$('customer-orders-status').textContent='กำลังโหลดเที่ยว…';
        $('customer-orders-prev').disabled=true;$('customer-orders-next').disabled=true;
        try{
            const query=new URLSearchParams({...period.kind==='range'?{from:period.start,to:period.as_of}:{month:period.month,as_of:period.as_of},customer_id:selectedCustomer.key,page:String(page)});
            const result=await tmsAuthenticatedRequest('/api/analytics/customer-orders?'+query,{cache:'no-store'});if(id!==orderRequest)return;
            for(const order of result.data){
                const tr=node('tr'),first=node('td'),booking=node(hasPermission('booking')?'a':'span',order.booking_no);
                if(booking.tagName==='A'){booking.href='/booking-manage.html?'+new URLSearchParams({select:order.booking_no,month:order.day.slice(0,7)});booking.target='_blank';booking.rel='noopener';}
                first.append(booking,node('small',order.order_id));
                if(hasPermission('billing')){const billing=node('a','ดูวางบิล');billing.href='/billing-detail.html?'+new URLSearchParams({booking:order.booking_no,month:order.day.slice(0,7)});billing.target='_blank';billing.rel='noopener';const line=node('small');line.append(billing);first.append(line);}
                tr.append(first);
                for(const value of [date(order.day),[order.origin,order.factory,order.destination].filter(Boolean).join(' → ')||'—',order.vehicle_type,money(Number(order.base_cents)),money(Number(order.extra_cents)),money(Number(order.revenue_cents)),order.completed?'จบงานแล้ว':'กำลังดำเนินการ'])tr.append(node('td',value));
                const documents=node('td',order.billed?'IV: '+order.iv_no:'ยังไม่ออก IV ที่ใช้งานอยู่');documents.append(node('small','AR: '+(order.ar_no||'—')));tr.append(documents);$('customer-orders').append(tr);
            }
            $('customer-orders-status').textContent=result.data.length?'':'ไม่มีเที่ยวในช่วงวันที่เลือก';
            $('customer-orders-page').textContent=`หน้า ${page} · ${number(result.total)} เที่ยว · หน้าละ ${result.page_size}`;
            $('customer-orders-prev').disabled=page<=1;$('customer-orders-next').disabled=page*result.page_size>=result.total;
        }catch(error){if(id===orderRequest)$('customer-orders-status').textContent=error.message;}
    }
    function openOrders(customer,button){selectedCustomer=customer;returnFocus=button;$('customer-orders-title').textContent='เที่ยวของ '+customer.name;$('customer-orders-dialog').showModal();loadOrders(1);}
    function activate(customers){
        for(const [name,selected]of [['vehicles',!customers],['customers',customers]]){const tab=$('dashboard-tab-'+name);tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;$('dashboard-'+name).hidden=!selected;}
        const heading=document.querySelector('.page-heading');heading.querySelector('.eyebrow').textContent=customers?'CUSTOMER PERFORMANCE':'FLEET PERFORMANCE';
        heading.querySelector('h1').textContent=customers?'รู้จักลูกค้า ผ่านทุกเที่ยวงาน':'ทุกเที่ยว เห็นภาพเดียวกัน';
        heading.querySelector('p:last-of-type').textContent=customers?'รายได้ งานค้าง และโอกาสเติบโตของลูกค้าแต่ละราย':'แนวโน้มจำนวนเที่ยวและรายได้ แยกตามประเภทรถในระบบ';
        heading.querySelector('.pill').textContent=customers?'ลูกค้าที่ออก INV':'ประเภทรถ · vehicle_type';
        $('dashboard-updated').textContent='';if(customers)load();else $('dashboard-filters').requestSubmit();
    }
    document.addEventListener('DOMContentLoaded',()=>{
        if(!$('dashboard-customers')||!localStorage.getItem('tms_user'))return;
        for(const [name,customers]of [['vehicles',false],['customers',true]]){
            const tab=$('dashboard-tab-'+name);tab.onclick=()=>activate(customers);
            tab.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?false:event.key==='End'?true:!customers;activate(next);$('dashboard-tab-'+(next?'customers':'vehicles')).focus();};
        }
        $('customer-filter').onchange=render;$('customer-sort').onchange=render;$('customer-reload').onclick=load;
        $('dashboard-filters').addEventListener('submit',event=>{if(active()){event.preventDefault();load();}});
        for(const id of ['dashboard-month','dashboard-date','dashboard-period-mode','dashboard-from','dashboard-to'])$(id).addEventListener('change',()=>{if(active())load();});
        document.addEventListener('tms:report-date-default',()=>{if(active())load();});
        $('customer-orders-close').onclick=closeOrders;$('customer-orders-dialog').addEventListener('cancel',event=>{event.preventDefault();closeOrders();});
        $('customer-orders-prev').onclick=()=>loadOrders(orderPage-1);$('customer-orders-next').onclick=()=>loadOrders(orderPage+1);
    });
})();
