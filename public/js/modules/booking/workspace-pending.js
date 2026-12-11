function workspaceFieldPending(orderId, field) {
    const patch=workspaceDirty.get(orderId);
    if(!patch)return false;
    const own=key=>Object.prototype.hasOwnProperty.call(patch,key);
    if(field==='order_id')return Object.keys(patch).some(key=>key!=='order_id');
    if(field==='_container2')return ['container_2_no','seal_2_no','tare_2','max_gross_2','pop_2_no'].some(own);
    if(field==='_stage')return Object.keys(patch).some(key=>/^leg[123]_|^actual_/.test(key));
    if(/^_(movement|arrival|working|waiting)_/.test(field)){
        const leg=field.endsWith('returns')?3:2;
        return own(`leg${leg}_activity`)||own(`leg${leg}_completed`)||own(leg===3?'actual_return_date':'actual_load_date');
    }
    return own(field);
}
function workspaceMarkPendingCell(instance,td,visual,prop) {
    const row=instance?.getSourceDataAtRow?.(instance.toPhysicalRow(visual));
    const pending=!!row&&workspaceFieldPending(row.order_id,prop);
    td.classList.toggle('workspace-unsaved-cell',pending);
    if(pending)td.setAttribute('aria-description','มีข้อมูลที่ยังไม่ได้บันทึก');
    else td.removeAttribute('aria-description');
}
