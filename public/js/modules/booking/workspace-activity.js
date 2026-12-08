// Actual activity is independent of planned crew/appointment and of container-number entry.
function workspaceActivityButton(instance, visual, leg, value, text) {
    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    const active = row[`leg${leg}_activity`] === value;
    const button = document.createElement('button');
    button.type = 'button';button.textContent = (active ? '● ' : '○ ') + text;
    button.className = 'workspace-activity-button' + (active ? ' is-active activity-' + value : '');
    button.setAttribute('aria-pressed', String(active));
    button.onmousedown = event => {event.preventDefault();event.stopPropagation();};
    button.onclick = event => {
        event.stopPropagation();
        const current = instance.toVisualRow(instance.getSourceData().findIndex(item => item.order_id === row.order_id));
        if (current == null) return;
        instance.setDataAtRowProp(current, `leg${leg}_activity`, active ? 'waiting' : value, 'activity');
    };
    return button;
}

function workspaceActivityRenderer(instance, td, visual, col, prop) {
    td.replaceChildren();
    const leg = prop.endsWith('returns') ? 3 : prop.endsWith('delivery') ? 2 : 1;
    td.append(workspaceActivityButton(instance, visual, leg, prop.startsWith('_park_') ? 'parked' : 'travelling',
        prop.startsWith('_park_') ? 'จอดพัก' : 'เดินทาง'));
}

function workspaceCompletionRenderer(instance, td, visual, col, prop, value, properties) {
    Handsontable.renderers.CheckboxRenderer(instance, td, visual, col, prop, value, properties);
    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    if (value === true || value === 'true') return;
    const leg = Number(prop.match(/^leg([123])/)[1]);
    const caption = leg === 1 ? 'เริ่มรับตู้' : leg === 2 ? (row.mode === 'IMPORT' ? 'เริ่มลงสินค้า' : 'เริ่มบรรจุ') :
        (row.mode === 'IMPORT' ? 'เริ่มคืนตู้' : 'ถึงท่า / เริ่มส่ง');
    td.append(workspaceActivityButton(instance, visual, leg, 'working', caption));
}

function workspaceContainerStatusRenderer(instance, td, visual) {
    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    td.textContent = tmsOperationContainer(row);
    td.classList.toggle('workspace-container-known', !!String(row.container_1_no || '').trim());
}

function workspaceRefreshRowStatus(row) {
    const patch = workspaceDirty.get(row.order_id) || {};
    const preview = {...row, confirmed_stops:(row.confirmed_stops || []).map(stop => ({...stop}))};
    for (const leg of [2,3]) if (['parked','travelling','working'].includes(patch[`leg${leg}_activity`])) {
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
        const working = leg === 1 ? 'กำลังรับตู้' : leg === 2 ? (row.mode === 'IMPORT' ? 'กำลังลงสินค้า' : 'กำลังบรรจุ') :
            (row.mode === 'IMPORT' ? 'กำลังคืนตู้เปล่า' : 'กำลังส่งตู้เข้าท่า');
        select.replaceChildren(...[['','ยังไม่ได้ระบุ'],['waiting','รอเดินทาง / ยังไม่เริ่ม'],['travelling','กำลังเดินทาง'],['parked','จอดพักพร้อมตู้'],['working',working]].map(([value,label]) => new Option(label,value)));
        select.value = row[`leg${leg}_activity`] || '';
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
