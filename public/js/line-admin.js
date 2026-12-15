(function(){
    const $=id=>document.getElementById(id);let state={channels:[],recipients:[],customers:[]};
    const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
    function status(text,bad=false){$('line-admin-status').textContent=text;$('line-admin-status').classList.toggle('error',bad);}
    async function request(url,body,method='POST'){return tmsAuthenticatedRequest(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
    function field(form,label,name,type='text',value=''){const host=node('label',label),input=node('input');input.name=name;input.type=type;input.value=value;host.append(input);form.append(host);return input;}
    function check(form,label,name,value){const host=node('label');host.className='check';const input=node('input');input.name=name;input.type='checkbox';input.checked=!!value;host.append(input,document.createTextNode(label));form.append(host);return input;}
    function card(data={}){
        const form=node('form');form.className='card';form.append(node('h2',data.name||'เพิ่มช่องทาง LINE ใหม่'));
        form.append(node('p',data.bot_user_id?'บัญชีที่ตรวจสอบแล้ว: '+(data.basic_id||data.bot_user_id):'กรอกข้อมูล Messaging API Channel ของ OA ที่ต้องการเชื่อมต่อ'));
        const name=field(form,'ชื่อช่องทาง / สาขา','name','text',data.name||'');name.required=true;name.maxLength=200;
        const channel=field(form,'Channel ID (ดูใน Basic settings ของ LINE Developers)','channel_id','text',data.channel_id||'');channel.required=true;channel.pattern='[0-9]{1,30}';channel.readOnly=!!data.id;
        const token=field(form,'Channel access token','token','password');token.autocomplete='new-password';token.placeholder=data.has_token?'บันทึกแล้ว · เว้นว่างเพื่อใช้ค่าเดิม':'วาง Channel access token';token.required=!data.has_token;
        const secret=field(form,'Channel secret','secret','password');secret.autocomplete='new-password';secret.placeholder=data.has_secret?'บันทึกแล้ว · เว้นว่างเพื่อใช้ค่าเดิม':'วาง Channel secret';secret.required=!data.has_secret;
        const webhook=field(form,'Webhook URL สำหรับตั้งใน LINE Developers','webhook','text',data.webhook_url||'บันทึกช่องทางก่อน ระบบจะสร้าง URL ให้');webhook.readOnly=true;
        const copy=node('button','คัดลอก Webhook URL');copy.type='button';copy.className='secondary';copy.disabled=!data.webhook_url;copy.onclick=()=>navigator.clipboard.writeText(data.webhook_url).then(()=>status('คัดลอก Webhook URL แล้ว')).catch(()=>{webhook.focus();webhook.select();status('เลือก URL แล้ว กด Ctrl+C เพื่อคัดลอก');});form.append(copy,node('p',''));
        const active=check(form,'เปิดใช้งานช่องทางนี้','is_active',data.id?data.is_active:true),receive=check(form,'เปิดรับรายชื่อผู้ติดต่อใหม่','receive_enabled',data.id?data.receive_enabled:true),send=check(form,'เปิดปุ่มส่งข้อความหาลูกค้าจริง','send_enabled',data.send_enabled);
        const save=node('button','บันทึกและตรวจสอบบัญชี OA');save.type='submit';save.className='primary';form.append(save);
        form.onsubmit=async event=>{event.preventDefault();save.disabled=true;
            try{await request('/api/line/channels',{id:data.id,channel_id:channel.value,name:name.value,token:token.value,secret:secret.value,is_active:active.checked,receive_enabled:receive.checked,send_enabled:send.checked});token.value='';secret.value='';await load();status('บันทึกและตรวจสอบบัญชี OA สำเร็จ · ยังไม่มีการส่งข้อความ');}
            catch(e){status(e.message,true);}finally{save.disabled=false;}
        };return form;
    }
    function recipients(){
        const body=$('line-recipients-body'),search=$('line-recipient-search').value.trim().toLowerCase();body.replaceChildren();
        for(const r of state.recipients){
            const customer=state.customers.find(c=>String(c.id)===String(r.customer_id));
            if(search&&![r.label,r.display_name,r.external_id,customer?.short_name,customer?.customer_name].join(' ').toLowerCase().includes(search))continue;
            const tr=node('tr'),append=content=>{const td=node('td');td.append(content);tr.append(td);};
            const first=node('div',r.display_name||r.label||'ยังไม่ระบุชื่อ');first.append(node('p',r.channel_name+' · '+(r.recipient_type==='group'?'กลุ่ม':'ส่วนตัว')),node('code',r.external_id));
            const refresh=node('button','ดึงชื่อจาก LINE');refresh.className='secondary';refresh.onclick=async()=>{refresh.disabled=true;try{await request('/api/line/recipients/'+r.id+'/name',{});await load();}catch(e){status(e.message,true);}finally{refresh.disabled=false;}};first.append(node('p',''),refresh);append(first);
            append(node('span',({active:'เชื่อมต่อแล้ว',pending:'รอเชื่อมต่อ',blocked:'บล็อกแล้ว',left:'ออกจากกลุ่มแล้ว'})[r.connection_status]||r.connection_status));
            const label=node('input');label.value=r.label;label.maxLength=200;label.setAttribute('aria-label','ชื่อเรียกผู้รับ');append(label);
            const audience=node('select');for(const [value,text]of [['unassigned','ยังไม่จับคู่'],['customer','ลูกค้า'],['internal','กลุ่มภายใน']])audience.append(new Option(text,value));audience.value=r.audience;append(audience);
            const select=node('select');select.append(new Option('เลือกลูกค้า',''));state.customers.forEach(c=>select.append(new Option((c.short_name||c.customer_name)+' · '+c.id,c.id)));select.value=String(r.customer_id||'');select.disabled=audience.value!=='customer';audience.onchange=()=>{select.disabled=audience.value!=='customer';enabled.checked=false;};append(select);
            const enabled=node('input');enabled.type='checkbox';enabled.checked=r.is_enabled;enabled.setAttribute('aria-label','เปิดใช้งานผู้รับ');append(enabled);
            const save=node('button','บันทึก');save.className='primary';save.onclick=async()=>{save.disabled=true;try{await request('/api/line/recipients/'+r.id,{label:label.value,audience:audience.value,customer_id:select.value,is_enabled:enabled.checked},'PUT');await load();status('บันทึกการจับคู่แล้ว');}catch(e){status(e.message,true);}finally{save.disabled=false;}};append(save);body.append(tr);
        }
        if(!body.children.length){const tr=node('tr'),td=node('td','ยังไม่พบผู้รับที่ตรงกับการค้นหา · ตั้ง Webhook และให้ลูกค้าทัก OA ก่อน');td.colSpan=7;tr.append(td);body.append(tr);}
    }
    async function load(){
        try{state=await tmsAuthenticatedRequest('/api/line/admin',{cache:'no-store'});$('line-channel-cards').replaceChildren(...state.channels.map(card));if(!state.channels.length)$('line-channel-cards').append(card());recipients();status(state.configured?'พร้อมบันทึกค่าลับแบบเข้ารหัส':'ต้องตั้ง LINE_CREDENTIALS_KEY บน Vercel ก่อนบันทึกค่าลับ',!state.configured);}
        catch(e){status(e.message,true);if(!$('line-channel-cards').children.length)$('line-channel-cards').append(card());}
    }
    document.addEventListener('DOMContentLoaded',()=>{
        for(const name of ['channels','recipients'])$('line-tab-'+name).onclick=()=>{for(const other of ['channels','recipients']){$('line-tab-'+other).setAttribute('aria-selected',String(other===name));$('line-'+other+'-panel').hidden=other!==name;}};
        $('line-add-channel').onclick=()=>{$('line-channel-cards').append(card());$('line-channel-cards').lastChild.scrollIntoView({block:'nearest'});};
        $('line-reload').onclick=load;$('line-reload-recipients').onclick=load;$('line-recipient-search').oninput=recipients;load();
    });
})();
