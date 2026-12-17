function workspaceEditTime(visual,field) {
    if (!hotGridInstance) return;
    const physical=hotGridInstance.toPhysicalRow(visual);
    const row=hotGridInstance.getSourceDataAtRow(physical);
    if(typeof workspaceFieldApplies==='function'&&!workspaceFieldApplies(row,field))return;
    const dateOnly=typeof workspaceImportDateOnly==='function'&&workspaceImportDateOnly(field);
    const {dialog,close}=workspaceDialog('วันเวลา · '+row.order_id+' · '+field);
    const input=document.createElement('input');input.type=dateOnly?'date':'datetime-local';input.className='border rounded p-3';input.value=String(row[field]||'').replace(' ','T').slice(0,dateOnly?10:16);
    const now=document.createElement('button');now.textContent=dateOnly?'ใช้วันที่วันนี้':'ลงเวลาตอนนี้';now.onclick=()=>{input.value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T').slice(0,dateOnly?10:16);};
    const clear=document.createElement('button');clear.textContent='ล้างเวลา';clear.onclick=()=>{input.value='';};
    const save=document.createElement('button');save.textContent='ใช้เวลานี้';save.className='bg-blue-800 text-white p-2 rounded';save.onclick=()=>{
        if(!input.reportValidity())return;
        const current=hotGridInstance.getSourceData().findIndex(item=>item.order_id===row.order_id);
        const target=hotGridInstance.toVisualRow(current);if(target==null)return;
        const value=input.value?(dateOnly?input.value:input.value.replace('T',' ')+':00'):null;
        if(field==='order_detention_date')workspaceTrackChanges(hotGridInstance,[[target,field,row[field],value],[target,'order_detention_manual',row.order_detention_manual??false,true]],'detention-manual');
        else hotGridInstance.setDataAtRowProp(target,field,value);
        dialog.close();
    };
    dialog.append(input,now,clear,save,close);
    if(field==='order_detention_date'){
        const auto=document.createElement('button');auto.textContent='กลับไปใช้วันอัตโนมัติ';auto.onclick=()=>{
            const current=hotGridInstance.getSourceData().findIndex(item=>item.order_id===row.order_id),target=hotGridInstance.toVisualRow(current);if(target==null)return;
            workspaceTrackChanges(hotGridInstance,[[target,'order_detention_date',row.order_detention_date,null],[target,'order_detention_manual',row.order_detention_manual??false,false]],'detention-auto');dialog.close();
        };dialog.append(auto);
    }
    dialog.showModal();
}
