(function(){
    const $=id=>document.getElementById(id);
    let settings,revision=0,loadedMonth='',available=false,dirty=false,requestId=0,busy=false;
    function lock(value){busy=value;$('plan-editor').disabled=value;$('plan-save').disabled=value||!available;for(const id of ['plan-month','plan-copy','plan-reload','plan-copy-month'])$(id).disabled=value;}
    const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
    function change(){dirty=true;$('plan-revision').textContent='มีการแก้ไขที่ยังไม่บันทึก';}
    function amount(value){return value===''?null:Number(value);}
    function input(label,value,onchange,kind='text',nullable=false){
        const host=node('label',label),field=node('input');field.type=kind;field.value=value??'';
        if(kind==='number'){field.min='0';field.max='999999999999';field.step='0.01';field.required=!nullable;}
        else{field.maxLength=100;field.required=true;}
        field.oninput=()=>{onchange(kind==='number'?amount(field.value):field.value);change();};host.append(field);return host;
    }
    function select(label,choices,value,onchange){
        const host=node('label',label),field=node('select');
        choices.forEach(([key,name])=>field.append(new Option(name,key)));field.value=value;
        field.onchange=()=>{onchange(field.value);change();};host.append(field);return host;
    }
    function button(label,action){const b=node('button',label);b.type='button';b.onclick=action;return b;}
    function renderGroups(){
        $('plan-groups').replaceChildren();
        settings.groups.forEach((group,index)=>{
            const card=node('article'),heading=node('div'),actions=node('div');card.className='report-group';heading.className='report-group-heading';
            const name=node('strong',`${index+1}. ${group.label}`);heading.append(name,actions);card.append(heading);
            for(const [text,direction] of [['↑',-1],['↓',1]]){
                const move=button(text,()=>{const next=index+direction;[settings.groups[index],settings.groups[next]]=[settings.groups[next],settings.groups[index]];change();renderGroups();});
                move.disabled=index+direction<0||index+direction>=settings.groups.length;move.setAttribute('aria-label',text==='↑'?'เลื่อนกลุ่มขึ้น':'เลื่อนกลุ่มลง');actions.append(move);
            }
            actions.append(button('ลบกลุ่ม',()=>{settings.groups.splice(index,1);change();renderGroups();}));
            const fields=node('div');fields.className='plan-fields';
            fields.append(input('ชื่อกลุ่มรายงาน',group.label,value=>{group.label=value;name.textContent=`${index+1}. ${value}`;}),
                select('หมวดรวม',[['container','CONTAINER'],['domestic','Domestic'],['crossborder','Crossborder'],['other','อื่น ๆ']],group.section,value=>group.section=value),
                input('เป้ารายเดือน (บาท)',group.target,value=>group.target=value,'number'),
                input('เป้ารายวันตั้งต้น (เว้นว่างให้คำนวณ)',group.daily_target,value=>group.daily_target=value,'number',true),
                input('เป้าสัดส่วนต่อรายได้รวม (%)',group.share_target,value=>group.share_target=value,'number',true));
            fields.lastChild.querySelector('input').max='100';card.append(fields);
            group.rules.forEach((rule,i)=>{
                const row=node('div');row.className='report-rule';
                row.append(select('ข้อมูลที่ตรวจ',[['vehicle_type','ประเภทรถ'],['job_type','ประเภทงาน'],['mode','MODE']],rule.field,value=>rule.field=value),
                    select('การจับคู่',[['equals','ตรงกับ'],['prefix','ขึ้นต้นด้วย']],rule.operator,value=>rule.operator=value));
                const value=input('ค่าที่ต้องตรง (ข้อใดข้อหนึ่งก็ได้)',rule.value,value=>rule.value=value);
                value.querySelector('input').setAttribute('list','plan-types');row.append(value);
                const remove=button('ลบเงื่อนไข',()=>{group.rules.splice(i,1);change();renderGroups();});remove.disabled=group.rules.length===1;row.append(remove);card.append(row);
            });
            card.append(button('＋ เพิ่มเงื่อนไข',()=>{group.rules.push({field:'vehicle_type',operator:'equals',value:''});change();renderGroups();}));
            $('plan-groups').append(card);
        });
    }
    function render(){
        $('plan-target').value=settings.target;$('plan-daily').value=settings.daily_target??'';$('plan-basis').value=settings.day_basis;
        $('plan-working').hidden=settings.day_basis!=='working';$('plan-holidays').value=settings.holidays.join('\n');
        $('plan-weekdays').replaceChildren();
        ['อา.','จ.','อ.','พ.','พฤ.','ศ.','ส.'].forEach((name,day)=>{
            const label=node('label'),check=node('input');check.type='checkbox';check.checked=settings.weekdays.includes(day);
            check.onchange=()=>{settings.weekdays=check.checked?[...settings.weekdays,day]:settings.weekdays.filter(n=>n!==day);change();};
            label.append(check,node('span',name));$('plan-weekdays').append(label);
        });
        renderGroups();$('plan-editor').disabled=false;$('plan-save').disabled=!available;
        $('plan-revision').textContent=dirty?'มีการแก้ไขที่ยังไม่บันทึก':revision?'บันทึกแล้ว · เวอร์ชัน '+revision:'ยังไม่เคยบันทึกเดือนนี้';
    }
    async function fetchSettings(month){
        const response=await fetch('/api/analytics/report-settings?'+new URLSearchParams({month}),{cache:'no-store',credentials:'same-origin'});
        const result=await response.json();if(!response.ok||!result.success)throw Error(result.message||'โหลดไม่สำเร็จ');return result;
    }
    async function load(){
        if(busy)return;
        const month=$('plan-month').value;if(!month)return;
        if(dirty&&!confirm('มีการแก้ไขที่ยังไม่บันทึก ต้องการโหลดใหม่หรือเปลี่ยนเดือนหรือไม่?')){$('plan-month').value=loadedMonth;return;}
        const id=++requestId;lock(true);$('plan-message').textContent='กำลังโหลด…';
        try{
            const result=await fetchSettings(month);if(id!==requestId)return;
            settings=TmsReport.clone(result.settings);revision=result.revision;available=result.settings_available;loadedMonth=month;dirty=false;
            $('plan-types').replaceChildren(...result.vehicle_types.map(value=>new Option(value,value)));
            render();$('plan-message').textContent=available?'':'ยังไม่ได้เปิดตารางตั้งค่า กรุณารัน sql/013-analytics-report-settings.sql บน Neon แล้วโหลดใหม่ก่อนบันทึก';
        }catch(error){if(id===requestId){available=false;$('plan-message').textContent=error.message;}}
        finally{if(id===requestId){lock(false);$('plan-editor').disabled=!available;}}
    }
    document.addEventListener('DOMContentLoaded',()=>{
        const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date());$('plan-month').value=today.slice(0,7);
        $('plan-month').onchange=load;$('plan-reload').onclick=load;
        $('plan-target').oninput=()=>{settings.target=amount($('plan-target').value);change();};
        $('plan-daily').oninput=()=>{settings.daily_target=amount($('plan-daily').value);change();};
        $('plan-basis').onchange=()=>{settings.day_basis=$('plan-basis').value;$('plan-working').hidden=settings.day_basis!=='working';change();};
        $('plan-holidays').oninput=()=>{settings.holidays=$('plan-holidays').value.split(/[\n,]+/).map(v=>v.trim()).filter(Boolean);change();};
        $('plan-add').onclick=()=>{settings.groups.push({id:'g_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6),label:'กลุ่มใหม่',section:'container',target:0,daily_target:null,share_target:null,rules:[{field:'vehicle_type',operator:'equals',value:''}]});change();renderGroups();};
        $('plan-copy').onclick=async()=>{
            if(busy||!settings||!available||!$('plan-copy-month').value)return;
            if(dirty&&!confirm('แทนที่ค่าที่กำลังแก้ด้วยการตั้งค่าจากเดือนที่เลือกหรือไม่?'))return;
            const from=$('plan-copy-month').value;lock(true);
            try{const result=await fetchSettings(from);settings=TmsReport.clone(result.settings);settings.holidays=[];change();render();$('plan-message').textContent='คัดลอกเงื่อนไขแล้ว วันหยุดถูกล้าง กรุณาตรวจและบันทึกเดือน '+loadedMonth;}
            catch(error){$('plan-message').textContent=error.message;}
            finally{lock(false);}
        };
        $('plan-form').onsubmit=async event=>{
            event.preventDefault();if(busy||!available||!$('plan-form').reportValidity())return;
            try{
                const checked=TmsReport.validateSettings(settings,loadedMonth);
                lock(true);
                const response=await fetch('/api/analytics/report-settings',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({month:loadedMonth,revision,settings:checked})});
                const result=await response.json();if(!response.ok||!result.success)throw Error(result.message||'บันทึกไม่สำเร็จ');
                settings=result.settings;revision=result.revision;dirty=false;render();$('plan-message').textContent='บันทึกการตั้งค่าเดือน '+loadedMonth+' แล้ว';
            }catch(error){$('plan-message').textContent=error.message;}
            finally{lock(false);}
        };
        window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
        load();
    });
})();
