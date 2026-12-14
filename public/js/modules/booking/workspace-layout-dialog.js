function workspaceOpenColumnLayout(){
    const previous=document.getElementById('dispatch-column-dialog');if(previous)return previous.focus();
    const schema=workspaceLayoutDialogSchema(),labels=new Map(schema),state=workspaceLayoutState;
    let draft=TmsColumnLayout.complete(JSON.parse(JSON.stringify(workspaceCurrentColumnLayout())),schema.map(([key])=>key)),dragged;
    const node=(tag,text)=>{const item=document.createElement(tag);if(text!==undefined)item.textContent=text;return item;};
    const dialog=node('dialog');dialog.id='dispatch-column-dialog';dialog.className='dispatch-column-dialog';
    delete draft.views;
    const heading=node('div'),title=node('h2','จัดคอลัมน์ · '+workspaceColumnScopeLabel()),close=node('button','✕');close.type='button';close.onclick=()=>dialog.close();heading.className='column-dialog-heading';heading.append(title,close);
    const hint=node('p','ลากหัวคอลัมน์ในตาราง หรือจัดลำดับที่นี่ได้ ช่องเลือกและจัดรถอยู่ซ้ายเสมอ ส่วน Order ID และ Booking แสดงไว้เพื่อระบุเที่ยว');hint.className='column-dialog-hint';
    const search=node('input');search.type='search';search.placeholder='ค้นหาชื่อคอลัมน์หรือหมวด…';search.setAttribute('aria-label','ค้นหาคอลัมน์');
    const list=node('div');list.className='column-dialog-list';
    const message=node('p');message.className='column-dialog-message';message.setAttribute('role','status');
    const footer=node('div');footer.className='column-dialog-footer';
    const defaults=node('button','คืนค่าเริ่มต้น'),retry=node('button','โหลดมุมมองอีกครั้ง'),apply=node('button','ใช้มุมมองนี้'),save=node('button','บันทึกมุมมองของฉัน');
    for(const button of [defaults,retry,apply,save])button.type='button';save.className='column-dialog-primary';
    function move(key,target){
        const from=draft.order.indexOf(key);if(from<2||target<2||target>=draft.order.length)return;
        draft.order.splice(from,1);draft.order.splice(target,0,key);search.value='';render();
    }
    function render(){
        list.replaceChildren();const query=search.value.trim().toLowerCase();
        draft.order.forEach((key,index)=>{
            const group=workspaceLayoutLabel(workspaceLayoutGroup(key)),label=labels.get(key);if(!label||query&&!(label+' '+group).toLowerCase().includes(query))return;
            const row=node('div');row.className='column-dialog-row';row.draggable=index>=2;
            row.ondragstart=event=>{dragged=key;event.dataTransfer.setData('text/plain',key);};row.ondragover=event=>{if(index>=2)event.preventDefault();};
            row.ondrop=event=>{event.preventDefault();if(dragged)move(dragged,index);dragged=null;};row.ondragend=()=>dragged=null;
            const visible=node('input');visible.type='checkbox';visible.checked=!draft.hidden.includes(key);visible.disabled=TmsColumnLayout.required.includes(key);visible.setAttribute('aria-label','แสดง '+group+' · '+label);
            visible.onchange=()=>{draft.hidden=visible.checked?draft.hidden.filter(k=>k!==key):[...draft.hidden,key];};
            const name=node('label'),caption=node('strong',label),category=node('small',group);name.append(caption,category);
            name.onclick=()=>{if(!visible.disabled)visible.click();};
            const width=node('input');width.type='number';width.min='45';width.max='1000';width.step='1';width.placeholder='อัตโนมัติ';width.value=draft.widths[key]??'';width.setAttribute('aria-label','ความกว้าง '+group+' · '+label);
            width.oninput=()=>{if(width.value==='')delete draft.widths[key];else draft.widths[key]=Number(width.value);};
            const up=node('button','↑'),down=node('button','↓');up.type=down.type='button';up.disabled=index<=2;down.disabled=index<2||index===draft.order.length-1;
            up.setAttribute('aria-label','เลื่อน '+label+' ขึ้น');down.setAttribute('aria-label','เลื่อน '+label+' ลง');up.onclick=()=>move(key,index-1);down.onclick=()=>move(key,index+1);
            row.append(visible,name,width,up,down);list.append(row);
        });
        if(!list.children.length)list.append(node('p','ไม่พบคอลัมน์ที่ค้นหา'));
    }
    function status(){save.disabled=state.busy||!state.loaded||!state.available;retry.disabled=state.busy;message.textContent=state.message;}
    defaults.onclick=()=>{draft=TmsColumnLayout.complete(TmsColumnLayout.empty(),schema.map(([key])=>key));draft.groups=workspaceDefaultView();search.value='';render();message.textContent='คืนค่าเริ่มต้นในหน้าต่างนี้แล้ว · กดใช้มุมมองหรือบันทึกเพื่อยืนยัน';};
    retry.onclick=async()=>{await workspaceLoadColumnLayout();status();};
    async function use(saveNow){
        for(const input of list.querySelectorAll('input[type=number]'))if(!input.reportValidity())return;
        apply.disabled=save.disabled=true;
        try{
            if(!await workspaceApplyColumnLayout(draft))return;
            if(saveNow&&!await workspaceSaveColumnLayout()){status();return;}
            dialog.close();
        }catch(error){message.textContent=error.message;}
        finally{apply.disabled=false;save.disabled=state.busy||!state.loaded||!state.available;}
    }
    apply.onclick=()=>use(false);save.onclick=()=>use(true);search.oninput=render;
    footer.append(defaults,retry,apply,save);dialog.append(heading,hint,search,list,message,footer);document.body.append(dialog);
    document.addEventListener('dispatch-layout-status',status);dialog.onclose=()=>{document.removeEventListener('dispatch-layout-status',status);dialog.remove();};
    render();status();dialog.showModal();search.focus();
}
