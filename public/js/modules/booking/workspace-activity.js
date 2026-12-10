// Actual activity is independent of planned crew/appointment and of container-number entry.
function workspaceActivityButton(instance, visual, leg, value, text) {
    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    const active = row[`leg${leg}_activity`] === value;
    const button = document.createElement('button');
    button.type = 'button';button.textContent = (active ? '● ' : '○ ') + text;
    button.className = 'workspace-activity-button' + (active ? ' is-active activity-' + value : '');
    button.setAttribute('aria-pressed', String(active));
    button.onmousedown = event => {event.preventDefault();event.stopPropagation();};
    button.onclick = async event => {
        event.stopPropagation();
        button.disabled=true;
        try{await workspaceSetProcessActivity(instance,row.order_id,leg,active ? 'waiting' : value);}catch(error){alert('เปลี่ยนสถานะไม่สำเร็จ: '+error.message);}finally{button.disabled=false;}
    };
    return button;
}

function workspaceCompletionRenderer(instance, td, visual, col, prop, value, properties) {
    Handsontable.renderers.CheckboxRenderer(instance, td, visual, col, prop, value, properties);
    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    const leg = Number(prop.match(/^leg([123])/)[1]);
    const caption = leg === 1 ? 'รับตู้แล้ว' : leg === 2 ? (row.mode === 'IMPORT' ? 'ลงสินค้าเสร็จ' : 'บรรจุเสร็จ') :
        (row.mode === 'IMPORT' ? 'คืนตู้เสร็จ / เสร็จงาน' : 'ลงตู้เสร็จ / เสร็จงาน');
    const text=document.createElement('span');text.className='workspace-completion-label';text.textContent=caption;
    const checkbox=td.querySelector('input');checkbox?.setAttribute('aria-label',caption+' '+row.order_id);
    td.append(text);
}

function workspaceContainerStatusRenderer(instance, td, visual) {
    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    td.textContent = tmsOperationContainer(row);
    td.classList.toggle('workspace-container-known', !!String(row.container_1_no || '').trim());
}

function workspaceRefreshRowStatus(row) {
    const patch = workspaceDirty.get(row.order_id) || {};
    const preview = {...row, confirmed_stops:(row.confirmed_stops || []).map(stop => ({...stop}))};
    for (const leg of [2,3]) if (tmsOperationActualActivity(patch[`leg${leg}_activity`])) {
        const segments = leg === 2 ? ['after_pickup'] : ['after_pickup','after_delivery'];
        for (const stop of preview.confirmed_stops) if (segments.includes(stop.segment) && stop.completed) stop.released_at = 'pending';
    }
    row._stage = tmsOperationStage(preview).label;
    row._container_status = tmsOperationContainer(row);
    for (const key of Object.keys(workspaceGroups)) row['_summary_' + key] = workspaceSummary(preview, key);
}

function workspaceLoadActivityFields(row) {
    for (const leg of [1,2,3]) {
        let select = document.getElementById(`modal-leg${leg}-activity`);
        if (!select) {
            const label = document.createElement('label');label.className = 'text-xs font-bold text-slate-600 block';label.textContent = 'สถานะจริงของขานี้';
            select = document.createElement('select');select.id = `modal-leg${leg}-activity`;select.className = 'w-full border rounded px-2 py-2 mt-1 bg-white';
            label.append(select);document.getElementById(`modal-leg${leg}-driver`).parentElement.after(label);
        }
        const options=[['','ยังไม่ได้ระบุ'],['waiting','รอเดินทาง / ยังไม่เริ่ม'],['travelling','กำลังเดินทาง'],['to_yard','เดินทางไปลานฝาก'],['parked','จอดพักพร้อมตู้']];
        if(leg===2)options.push(['arrived','เช็คอินถึงโรงงาน'],['working',row.mode==='IMPORT'?'กำลังลงสินค้า':'กำลังบรรจุ']);
        else if(leg===3)options.push(['waiting_unload',row.mode==='IMPORT'?'รอคืนตู้':'รอลงตู้']);
        else options.push(['working','กำลังรับตู้']);
        const saved=row[`leg${leg}_activity`]||'';
        if(saved&&!options.some(([value])=>value===saved))options.push([saved,leg===3?(row.mode==='IMPORT'?'รอคืนตู้':'รอลงตู้'):'สถานะเดิม']);
        select.replaceChildren(...options.map(([value,label])=>new Option(label,value)));
        select.value = row[`leg${leg}_activity`] || '';
        select.onchange=()=>workspaceSuggestModalCrew(leg,select.value);
    }
}

function workspaceReadActivityFields() {
    return Object.fromEntries([1,2,3].map(leg => [`leg${leg}_activity`, document.getElementById(`modal-leg${leg}-activity`)?.value || null]));
}

function workspaceGridKeyDown(event) {
    const grid = hotGridInstance, selected = grid?.getSelectedLast?.();
    if (!selected || selected[0] < 0) return;
    const field = grid.colToProp(selected[1]);
    const fields = ['container_1_no','seal_1_no','tare_1','max_gross_1'];
    const index = fields.indexOf(field), editor = grid.getActiveEditor?.();
    if (index < 0 || !editor?.isOpened?.() || !['Tab','Enter','ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(event.key)) return;
    const input = event.target;
    if (event.key === 'ArrowRight' && typeof input.selectionEnd === 'number' && input.selectionEnd < input.value.length) return;
    if (event.key === 'ArrowLeft' && typeof input.selectionStart === 'number' && input.selectionStart > 0) return;
    let row = selected[0], next = index;
    if (event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey)) row--;
    else if (event.key === 'ArrowDown' || event.key === 'Enter') row++;
    else next += event.key === 'ArrowLeft' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    if (next < 0) {row--;next = fields.length - 1;}
    if (next >= fields.length) {row++;next = 0;}
    if (row < 0 || row >= grid.countRows()) return;
    event.preventDefault();event.stopImmediatePropagation();
    editor.finishEditing(false, false, valid => {
        if (valid === false || hotGridInstance !== grid) return;
        const col = grid.propToCol(fields[next]);
        if (col >= 0) grid.selectCell(row, col);
    });
}
