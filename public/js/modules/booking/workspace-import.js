function workspaceImportField(field){return ['order_rent_date','order_demurrage','order_detention_date'].includes(field);}
function workspaceImportOnly(field){return workspaceImportField(field);}
function workspaceFieldApplies(row,field){
    if(workspaceImportOnly(field))return row.mode==='IMPORT';
    if(['order_vgm_cutoff','order_return_cutoff'].includes(field))return row.mode!=='IMPORT';
    return true;
}
function workspaceStationFields(key,all=false){
    const mode=workspaceMode,fields=workspaceGroups[key].fields;
    return fields.filter(([field])=>all||(mode==='MIXED'||(mode==='IMPORT'?!['order_vgm_cutoff','order_return_cutoff'].includes(field):!workspaceImportOnly(field)&&field!=='actual_return_date'))).map(([field,label])=>{
        if(field==='leg2_appointment')label=mode==='IMPORT'?'IM · UNLOAD DATE & TIME':mode==='EXPORT'?'EX · LOAD DATE & TIME':'EX LOAD / IM UNLOAD DATE & TIME';
        if(field==='actual_return_date')label=mode==='IMPORT'?'IM · RETURN DATE & TIME · คืนตู้จริง':'EX ส่งตู้จริง / IM RETURN DATE & TIME';
        if(field==='order_vgm_cutoff')label='EX · VGM Cutoff';
        if(field==='order_return_cutoff')label='EX · Cutoff Time';
        if(mode==='IMPORT'&&field==='_waiting_returns')label='IM · รอคืนตู้เปล่า';
        if(mode==='IMPORT'&&field==='leg3_completed')label='IM · คืนตู้เสร็จ / เสร็จงาน';
        if(mode==='EXPORT'&&field==='_waiting_returns')label='EX · รอลงตู้ที่ท่าเรือ';
        if(mode==='EXPORT'&&field==='leg3_completed')label='EX · ลงตู้เสร็จ / เสร็จงาน';
        if(['EXPORT','IMPORT'].includes(mode)&&field==='leg2_completed')label=mode==='IMPORT'?'IM · ลงสินค้าเสร็จ':'EX · บรรจุเสร็จ';
        return [field,label];
    });
}
function workspacePrepareImport(row){
    if(row.mode!=='IMPORT')return;
    row.order_rent_date=TmsImportDates.date(row.order_rent_date??row.rent_cutoff);
    row.order_demurrage=row.order_demurrage??row.demurrage??null;
    row.order_detention_date=TmsImportDates.detention(row);
}
function workspaceImportTimeField(field){return workspaceImportField(field)||field==='actual_return_date';}
function workspaceImportDateOnly(field){return ['order_rent_date','order_detention_date'].includes(field);}
function workspaceImportRenderer(instance,td,visual,col,field,value,properties){
    const row=instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    td.classList.remove('deadline-yellow','deadline-red','deadline-overdue');
    if(!workspaceFieldApplies(row,field)){Handsontable.renderers.TextRenderer(instance,td,visual,col,field,'—',properties);td.title='ใช้กับอีกโหมดงาน';return;}
    if(field==='order_detention_date')value=TmsImportDates.detention(row);
    if(workspaceImportDateOnly(field)){
        Handsontable.renderers.TextRenderer(instance,td,visual,col,field,workspaceFormatDateTime(value)||'＋ ระบุวันที่',properties);
        td.title=field==='order_detention_date'?(TmsImportDates.yes(row.order_detention_manual)?'กำหนดเองรายเที่ยว':'ค่าเริ่มต้นจาก Booking / UNLOAD + 3 วัน'):'ดับเบิลคลิกเพื่อเลือกวันที่';
    }else workspaceTimeRenderer(instance,td,visual,col,field,value,properties);
    if(field==='order_detention_date'&&!tmsOperationDone(row,3)&&value){
        const warning=workspaceDeadline(value+'T23:59:59');td.classList.remove('deadline-yellow','deadline-red','deadline-overdue');
        if(warning&&warning.level!=='normal'){td.classList.add('deadline-'+warning.level);td.append(document.createElement('br'),document.createTextNode(warning.text));}
    }
}
