// Import booking defaults; a staff override is kept until they explicitly choose automatic dates again.
let bookingDetentionManual=false;
function bookingImportLoad(row){
    bookingDetentionManual=TmsImportDates.yes(row.detention_manual);
    document.getElementById('pReturnImp').value=String(row.import_return_actual_at||'').replace(' ','T').slice(0,16);
    document.getElementById('pDetentionImp').value=bookingDetentionManual?TmsImportDates.date(row.detention_date)||'':TmsImportDates.plusThree(row.unload_date)||'';
    bookingImportHint();
}
function bookingImportHint(){document.getElementById('detention-date-hint').textContent=bookingDetentionManual?'กำหนดเอง · เปลี่ยน UNLOAD แล้ววันที่นี้จะไม่เปลี่ยน':'อัตโนมัติ · UNLOAD DATE + 3 วัน';}
function bookingImportPayload(payload){
    if(payload.mode!=='IMPORT')return payload;
    payload.detention_manual=bookingDetentionManual;
    payload.detention_date=document.getElementById('pDetentionImp').value||null;
    // Old return_date held an appointment; never reinterpret it as an actual return.
    payload.import_return_actual_at=document.getElementById('pReturnImp').value.replace('T',' ')||null;
    delete payload.return_date;
    return payload;
}
window.addEventListener('DOMContentLoaded',()=>{
    const unload=document.getElementById('pUnloadImp'),detention=document.getElementById('pDetentionImp');
    unload.addEventListener('input',()=>{if(!bookingDetentionManual)detention.value=TmsImportDates.plusThree(unload.value)||'';});
    detention.addEventListener('input',()=>{bookingDetentionManual=true;bookingImportHint();});
    document.getElementById('detention-use-auto').onclick=()=>{bookingDetentionManual=false;detention.value=TmsImportDates.plusThree(unload.value)||'';bookingImportHint();};
    bookingImportHint();
});
