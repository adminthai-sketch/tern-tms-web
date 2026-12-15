(function(){
const $=id=>document.getElementById(id);let state={recipients:[],customers:[]};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
function status(text,bad=false){$('line-recipient-status').textContent=text;$('line-recipient-status').classList.toggle('error',bad);}
async function request(url,body,method='POST'){return tmsAuthenticatedRequest(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
    function recipients(){
        const body=$('line-recipients-body'),search=$('line-recipient-search').value.trim().toLowerCase();body.replaceChildren();
        for(const r of state.recipients){
            const customer=state.customers.find(c=>String(c.id)===String(r.customer_id));
            if(search&&![r.label,r.display_name,r.external_id,customer?.short_name,customer?.customer_name].join(' ').toLowerCase().includes(search))continue;
            const tr=node('tr'),append=content=>{const td=node('td');td.append(content);tr.append(td);};
            const first=node('div',r.display_name||r.label||'ยังไม่ระบุชื่อ');first.append(node('p',r.channel_name+' · '+(r.recipient_type==='group'?'กลุ่ม':'ส่วนตัว')),node('code',r.external_id));
            const refresh=node('button','ดึงชื่อจาก LINE');refresh.className='secondary';refresh.onclick=async()=>{refresh.disabled=true;try{await request('/api/line/customer-recipients/'+r.id+'/name',{});await load();}catch(e){status(e.message,true);}finally{refresh.disabled=false;}};first.append(node('p',''),refresh);append(first);
            append(node('span',({active:'เชื่อมต่อแล้ว',pending:'รอเชื่อมต่อ',blocked:'บล็อกแล้ว',left:'ออกจากกลุ่มแล้ว'})[r.connection_status]||r.connection_status));
            const label=node('input');label.value=r.label;label.maxLength=200;label.setAttribute('aria-label','ชื่อเรียกผู้รับ');append(label);
            const audience=node('select');for(const [value,text]of [['unassigned','ยังไม่จับคู่'],['customer','ลูกค้า']])audience.append(new Option(text,value));audience.value=r.audience;append(audience);
            const select=node('select');select.append(new Option('เลือกลูกค้า',''));state.customers.forEach(c=>select.append(new Option((c.short_name||c.customer_name)+' · '+c.id,c.id)));select.value=String(r.customer_id||'');select.disabled=audience.value!=='customer';audience.onchange=()=>{select.disabled=audience.value!=='customer';enabled.checked=false;};append(select);
            const enabled=node('input');enabled.type='checkbox';enabled.checked=r.is_enabled;enabled.setAttribute('aria-label','เปิดใช้งานผู้รับ');append(enabled);
            const save=node('button','บันทึก');save.className='primary';save.onclick=async()=>{save.disabled=true;try{await request('/api/line/customer-recipients/'+r.id,{label:label.value,audience:audience.value,customer_id:select.value,is_enabled:enabled.checked},'PUT');await load();status('บันทึกการจับคู่แล้ว');}catch(e){status(e.message,true);}finally{save.disabled=false;}};append(save);body.append(tr);
        }
        if(!body.children.length){const tr=node('tr'),td=node('td','ยังไม่พบผู้รับที่ตรงกับการค้นหา · ตั้ง Webhook และให้ลูกค้าทัก OA ก่อน');td.colSpan=7;tr.append(td);body.append(tr);}
    }
async function load(){try{state=await tmsAuthenticatedRequest('/api/line/customer-recipients',{cache:'no-store'});recipients();status('เลือกผู้รับ ตั้งชื่อ และจับคู่ลูกค้า แล้วกดบันทึก');}catch(e){status(e.message,true);}}
document.addEventListener('DOMContentLoaded',()=>{$('line-reload-recipients').onclick=load;$('line-recipient-search').oninput=recipients;load();});
})();
