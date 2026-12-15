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
    async function load(){
        try{state=await tmsAuthenticatedRequest('/api/line/admin',{cache:'no-store'});$('line-channel-cards').replaceChildren(...state.channels.map(card));if(!state.channels.length)$('line-channel-cards').append(card());status(state.configured?'พร้อมบันทึกค่าลับแบบเข้ารหัส':'ต้องตั้ง LINE_CREDENTIALS_KEY บน Vercel ก่อนบันทึกค่าลับ',!state.configured);}
        catch(e){status(e.message,true);if(!$('line-channel-cards').children.length)$('line-channel-cards').append(card());}
    }
    document.addEventListener('DOMContentLoaded',()=>{
        $('line-add-channel').onclick=()=>{$('line-channel-cards').append(card());$('line-channel-cards').lastChild.scrollIntoView({block:'nearest'});};
        $('line-reload').onclick=load;load();
    });
})();
