let workspaceModalDetentionManual=false;
function workspaceLoadImportModal(row){
    const imported=row.mode==='IMPORT',cutoff=document.getElementById('modal-leg3-cutoff'),vgm=document.getElementById('modal-leg1-vgm');
    const title=(input,text)=>{const label=input.parentElement.querySelector('label');if(label)label.textContent=text;};
    vgm.parentElement.hidden=imported;
    document.getElementById('ref-vgm-time').parentElement.hidden=imported;
    const ref=document.getElementById('ref-cutoff-time');ref.parentElement.firstChild.textContent=imported?'DETENTION DATE: ':'CUTOFF TIME: ';
    ref.textContent=workspaceFormatDateTime(imported?TmsImportDates.detention(row):row.cutoff_time)||'-';
    cutoff.type=imported?'date':'datetime-local';
    title(cutoff,imported?'IM · DETENTION DATE — กำหนดคืนตู้เปล่า':'EX · CUTOFF TIME');
    cutoff.value=imported?TmsImportDates.detention(row)||'':convertToDatetimeLocal(row.order_return_cutoff??row.cutoff_time);
    title(document.getElementById('modal-leg2-time'),imported?'IM · UNLOAD DATE & TIME':'EX · LOAD DATE & TIME');
    let box=document.getElementById('modal-import-pickup');
    if(!box){
        box=document.createElement('div');box.id='modal-import-pickup';box.className='space-y-3';
        for(const [id,label,type]of [['modal-import-rent','IM · RENT DATE','date'],['modal-import-demurrage','IM · DEMURRAGE (Time)','datetime-local']]){
            const wrap=document.createElement('label');wrap.className='text-xs text-slate-600 block';wrap.textContent=label;
            const input=document.createElement('input');input.id=id;input.type=type;input.className='w-full border rounded px-2 py-2 mt-1';wrap.append(input);box.append(wrap);
        }
        vgm.parentElement.after(box);
    }
    box.hidden=!imported;
    document.getElementById('modal-import-rent').value=imported?TmsImportDates.date(row.order_rent_date??row.rent_cutoff)||'':'';
    document.getElementById('modal-import-demurrage').value=imported?convertToDatetimeLocal(row.order_demurrage??row.demurrage):'';
    let auto=document.getElementById('modal-import-auto');
    if(!auto){auto=document.createElement('button');auto.type='button';auto.id='modal-import-auto';auto.className='text-xs text-purple-700 underline mt-1';auto.textContent='กลับไปใช้วันอัตโนมัติ';cutoff.after(auto);}
    auto.hidden=!imported;workspaceModalDetentionManual=TmsImportDates.yes(row.order_detention_manual);
    const update=()=>{if(imported&&!workspaceModalDetentionManual)cutoff.value=TmsImportDates.detention({...row,order_detention_manual:false,leg2_appointment:document.getElementById('modal-leg2-time').value||null})||'';};
    cutoff.oninput=()=>{workspaceModalDetentionManual=true;};
    document.getElementById('modal-leg2-time').oninput=update;
    auto.onclick=()=>{workspaceModalDetentionManual=false;update();};
}
function workspaceReadImportModal(row){
    if(row.mode!=='IMPORT')return {};
    return {order_rent_date:document.getElementById('modal-import-rent').value||null,
        order_demurrage:formatDatetimeForDB(document.getElementById('modal-import-demurrage').value),
        order_detention_date:workspaceModalDetentionManual?document.getElementById('modal-leg3-cutoff').value||null:null,
        order_detention_manual:workspaceModalDetentionManual};
}
