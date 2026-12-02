const workspaceDirty = new Map();
const workspaceSelected = new Set();
const workspaceUser = JSON.parse(localStorage.getItem('tms_user') || '{}');
const workspaceViewKey = 'dispatch-view-v4-' + (workspaceUser.id || 'local');
let workspaceView;
const workspaceDefaultView = () => ({
    job: false,
    pickup: true,
    pickup_stops: true,
    container: true,
    delivery: true,
    delivery_stops: true,
    returns: true,
    revenue: false,
    expense: false
});
try { workspaceView = { ...workspaceDefaultView(), ...(JSON.parse(localStorage.getItem(workspaceViewKey)) || {}) }; } catch { workspaceView = workspaceDefaultView(); }
let workspacePendingOnly = false;
let workspaceMode = '';
let workspaceColumns = [];

// 🎨 1. ตั้งค่าหมวดหมู่ตารางและสี (เพิ่มหมวดลานแวะฝั่ง PICK UP และ DELIVERY แบบ Dynamic)
const workspaceGroups = {
    job: { label: 'ข้อมูลงาน', fields: [['_stage','สถานีปัจจุบัน'],['mode','MODE'],['customer_name','ลูกค้า'],['job_owner','เจ้าของงาน'],['origin','ต้นทาง'],['factory','โรงงาน'],['destination','ปลายทาง'],['container_size','ขนาดตู้']] },
    pickup: { label: 'PICK UP', fields: [['leg1_plate','ทะเบียนรถ'],['leg1_driver','คนขับ'],['_accept_pickup','รับช่วงงาน'],['leg1_appointment','CY DATE'],['leg1_completed','สถานะรับตู้'],['order_vgm_cutoff','VGM Cutoff']] },
    container: { label: 'ข้อมูลตู้', fields: [['container_1_no','เบอร์ตู้'],['seal_1_no','SEAL'],['tare_1','TARE'],['max_gross_1','MAX GROSS'],['_container2','ตู้ 2 · รายเที่ยว']] },
    pickup_stops: { label: 'ลานแวะ (PICK UP)', dynamicSegment: 'after_pickup', fields: [] },
    delivery: { label: 'DELIVERY', fields: [['_copy_delivery','ใช้รถเดิม'],['leg2_plate','ทะเบียนรถ'],['leg2_driver','คนขับ'],['_accept_delivery','รับช่วงงาน'],['leg2_appointment','เวลาเข้าโรงงาน'],['_stop_action','สรุปลานแวะ'],['leg2_completed','สถานะส่งมอบ']] },
    delivery_stops: { label: 'ลานแวะ (DELIVERY)', dynamicSegment: 'after_delivery', fields: [] },
    returns: { label: 'RETURN', fields: [['_copy_returns','ใช้รถเดิม'],['leg3_plate','ทะเบียนรถ'],['leg3_driver','คนขับ'],['_accept_returns','รับช่วงงาน'],['order_return_cutoff','Cutoff Time'],['leg3_completed','สถานะคืนตู้']] },
    revenue: { label: 'รายได้ (ลูกค้า)', fields: [['trans_fee','ค่าขนส่ง'],['additional_total','รายได้อื่นรวม'],['additional_notes','หมายเหตุรายได้เพิ่ม'],['iv_no','IV']] },
    expense: { label: 'ค่าใช้จ่าย (ต้นทุน)', fields: [['trip_fee','ค่าเที่ยว'],['port_pass_fee','ค่าผ่านท่า'],['shore_fee','ชอร์'],['lift_fee','ยกตู้'],['deposit_fee','ฝากตู้'],['other_expense','ค่าใช้จ่ายอื่น'],['ar_no','AR']] }
};

const workspaceColors = {
    job: 'slate',
    pickup: 'sky',
    pickup_stops: 'indigo',
    container: 'blue',
    delivery: 'orange',
    delivery_stops: 'amber',
    returns: 'purple',
    revenue: 'emerald',
    expense: 'rose'
};

const workspaceMoney = ['trip_fee','trans_fee','port_pass_fee','shore_fee','lift_fee','deposit_fee','other_expense'];
const workspaceReadOnly = new Set([...workspaceGroups.job.fields.map(([key])=>key), 'iv_no','ar_no','additional_total','additional_notes']);

function buildDynamicStopFields(segment, slotCount) {
    const prefix = segment === 'after_pickup' ? '_pstop' : '_dstop';
    const result = [];
    for (let i = 1; i <= slotCount; i++) {
        result.push(
            [`${prefix}_${i}_location`, `ลานแวะ #${i} (ชื่อลาน)`],
            [`${prefix}_${i}_drop_plate`, `#${i} ทะเบียน (เอาลง)`],
            [`${prefix}_${i}_drop_driver`, `#${i} คนขับ (เอาลง)`],
            [`${prefix}_${i}_pickup_plate`, `#${i} ทะเบียน (ไปรับ)`],
            [`${prefix}_${i}_pickup_driver`, `#${i} คนขับ (ไปรับ)`]
        );
    }
    return result;
}

function workspaceGroupLabel(key) {
    const isImport = workspaceMode === 'IMPORT';
    const dynamicLabels = {
        pickup: isImport ? '1. PICK UP · รับตู้หนักท่าเรือ' : '1. PICK UP · รับตู้เปล่าที่ลาน',
        pickup_stops: '🅿️ ลานแวะฝั่ง PICK UP (เอาลง / ไปรับ)',
        container: isImport ? 'ข้อมูลตู้ · ตรวจเบอร์ตู้' : 'ข้อมูลตู้ · ลงเบอร์ตู้',
        delivery: isImport ? '2. DELIVERY · โรงงานลงของ' : '2. DELIVERY · โรงงานบรรจุ',
        delivery_stops: '🅿️ ลานแวะฝั่ง DELIVERY (เอาลง / ไปรับ)',
        returns: isImport ? '3. RETURN · คืนตู้เปล่าที่ลาน' : '3. RETURN · คืนตู้หนักท่าเรือ'
    };
    return dynamicLabels[key] || workspaceGroups[key].label;
}

function workspaceDeadline(value, now = Date.now()) {
    if (!value) return null;
    const text = String(value).replace(' ','T');
    const deadline = Date.parse(/[zZ]$|[+-]\d{2}:\d{2}$/.test(text) ? text : text+'+07:00');
    if(!Number.isFinite(deadline)) return null;
    const minutes = Math.ceil((deadline - now)/60000);
    
    if (minutes <= 0) return { level: 'overdue', text: 'เลยเวลา '+workspaceDuration(minutes) };
    if (minutes <= 120) return { level: 'red', text: 'เหลือ '+workspaceDuration(minutes) };
    if (minutes <= 180) return { level: 'yellow', text: 'เหลือ '+workspaceDuration(minutes) };
    return { level: 'normal', text: '' };
}

function workspaceReady() {
    if (!workspaceDirty.size && (!typeof workspaceStopsDirty !== 'undefined' || !workspaceStopsDirty.size)) return true;
    alert('⚠️ กรุณาบันทึกช่องที่แก้ไขก่อนเปลี่ยนมุมมองตัวกรอง');
    return false;
}

async function workspaceRequest(url, body) {
    const response = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({user_id:workspaceUser.id, ...body}) });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'บันทึกไม่สำเร็จ');
    return result;
}

function workspaceBuildColumns(rows = []) {
    const pCount = typeof getActiveStopSlotCount === 'function' ? getActiveStopSlotCount('after_pickup', rows) : 0;
    const dCount = typeof getActiveStopSlotCount === 'function' ? getActiveStopSlotCount('after_delivery', rows) : 0;

    workspaceGroups.pickup_stops.fields = buildDynamicStopFields('after_pickup', pCount);
    workspaceGroups.delivery_stops.fields = buildDynamicStopFields('after_delivery', dCount);

    const fields = [['_checkbox','เลือก'],['_action','จัดรถ'],['order_id','Order ID'],['booking_no','Booking']];
    const groups = [{label:'จัดการ',colspan:2},{label:'เลขอ้างอิง',colspan:2}];

    for (const [key, group] of Object.entries(workspaceGroups)) {
        // ซ่อนหมวดลานแวะอัตโนมัติถ้ายังไม่มีลานแวะเลยและยังไม่ได้กด + เพิ่มลานแวะ
        if (group.dynamicSegment && group.fields.length === 0) continue;

        if (workspaceView[key] === false) {
            fields.push(['_summary_'+key,'สรุปสถานี · กดเพื่อกาง']);
            groups.push(workspaceGroupLabel(key));
        } else {
            const selected = group.fields;
            fields.push(...selected);
            groups.push({label:workspaceGroupLabel(key), colspan:selected.length});
        }
    }
    workspaceColumns = fields;
    return { fields, groups, pCount, dCount };
}

function workspaceSummary(row, key) {
    if (key === 'job') return [tmsOperationStage(row).label,row.mode,row.customer_name].filter(Boolean).join(' · ');
    if (key === 'pickup_stops' || key === 'delivery_stops') {
        const seg = key === 'pickup_stops' ? 'after_pickup' : 'after_delivery';
        const stops = typeof getRowSegmentStops === 'function' ? getRowSegmentStops(row, seg) : [];
        return stops.length ? `${stops.length} ลาน (${stops.map(s => s.location || 'ไม่ระบุ').join(' → ')})` : 'ไม่มีลานแวะ';
    }
    if (key === 'revenue') return [row.iv_no, 'รายได้: ฿'+(row.trans_fee||0)].filter(Boolean).join(' · ');
    if (key === 'expense') return [row.ar_no, 'คชจ: ฿'+(row.trip_fee||0)].filter(Boolean).join(' · ');
    if (key === 'container') return [row.container_1_no, row.container_2_no].filter(Boolean).join(' / ');
    const prefix = {pickup:'leg1', delivery:'leg2', returns:'leg3'}[key];
    if (prefix) return [row[prefix+'_plate'] || 'รอจัดรถ', row[prefix+'_driver'], key==='returns' ? '' : workspaceFormatDateTime(row[prefix+'_appointment']) || 'ยังไม่ระบุ'].filter(Boolean).join(' · ');
    return workspaceGroups[key].fields.map(([field])=>row[field]).filter(Boolean).slice(0,3).join(' · ');
}

initContainerHandsontable = function(data) {
    const modes = [...new Set(data.map(row=>row.mode))];
    workspaceMode = modes.length === 1 ? modes[0] : 'EXPORT';
    if (hotGridInstance) hotGridInstance.destroy();
    
    const { fields, groups, pCount, dCount } = workspaceBuildColumns(data);
    if (typeof updateStopCountBadges === 'function') updateStopCountBadges(data);

    for (const row of data) {
        row._checkbox = workspaceSelected.has(row.order_id);
        row._stage = tmsOperationStage(row).label;
        row.additional_total = (row.additional_revenue || []).reduce((sum,item)=>sum+Math.round(Number(item.amount||0)*100),0)/100;
        row.additional_notes = (row.additional_revenue || []).map(item=>[item.type,item.note].filter(Boolean).join(': ')).join(' · ');
        for (const [field, fallback] of [['leg1_appointment','cy_date'],['leg2_appointment',row.mode==='IMPORT'?'unload_date':'load_date'],['order_vgm_cutoff','vgm_cutoff'],['order_return_cutoff','cutoff_time']]) {
            if (row[field] == null) row[field] = row[fallback] || null;
        }
        if (typeof hydrateRowStopProps === 'function') hydrateRowStopProps(row, pCount, dCount);
        for (const key of Object.keys(workspaceGroups)) row['_summary_'+key] = workspaceSummary(row,key);
    }
    
    let renderedGrid;
    hotGridInstance = new Handsontable(document.getElementById('container-grid-container'), {
        data, 
        columns: fields.map(([field]) => {
            const column = { data: field, readOnly: workspaceReadOnly.has(field) || field.startsWith('_summary') || ['_action','order_id','booking_no'].includes(field) };
            const groupKey = field.startsWith('_summary_') ? field.slice(9) : Object.keys(workspaceGroups).find(key => workspaceGroups[key].fields.some(([prop])=>prop===field));
            column.className = 'workspace-zone-' + (workspaceColors[groupKey] || 'slate');
            const groupFields = fields.filter(([prop]) => prop === '_summary_'+groupKey || workspaceGroups[groupKey]?.fields.some(([key])=>key===prop));
            if (groupFields[0]?.[0] === field) column.className += ' workspace-station-start';

            if (field.includes('appointment')) {
                column.className += ' workspace-time-cell';
                column.renderer = workspaceTimeRenderer;
            }
            if (field.startsWith('_copy_')) {
                column.readOnly = true;
                column.renderer = workspaceCopyRenderer;
            }
            if (field === 'additional_total') column.renderer = workspaceRevenueRenderer;
            if (field === 'additional_notes') column.renderer=(instance,td,r,c,p,value,properties)=>{Handsontable.renderers.TextRenderer(instance,td,r,c,p,value,properties);td.title=value||'';};
            if (field === '_container2') { column.readOnly=true; column.renderer=workspaceSecondContainerRenderer; }
            if (field.startsWith('_accept_')) { column.readOnly=true; column.renderer=workspaceHandoffRenderer; }
            
            if (field === 'order_vgm_cutoff' || field === 'order_return_cutoff') {
                column.renderer = (instance, td, r, c, p, value, properties) => {
                    Handsontable.renderers.TextRenderer(instance, td, r, c, p, workspaceFormatDateTime(value), properties);
                    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(r));
                    td.classList.remove('deadline-yellow','deadline-red','deadline-overdue');
                    const isFinished = field === 'order_vgm_cutoff' ? row.leg1_completed : row.leg3_completed || row.actual_return_date;
                    const warning = isFinished ? null : workspaceDeadline(value);
                    if (warning && warning.level !== 'normal') {
                        td.classList.add('deadline-' + warning.level);
                        td.append(document.createElement('br'), document.createTextNode(warning.text));
                        td.title = field === 'order_vgm_cutoff' ? '🚨 VGM Cutoff' : '🚨 Port Cutoff';
                    }
                };
            }
            if (field === '_checkbox' || field.endsWith('_completed') || field.endsWith('_is_drop') || field === 'is_drop_only') column.type = 'checkbox';
            if (workspaceMoney.includes(field) || /^(tare|max_gross)_/.test(field)) { column.type = 'numeric'; column.numericFormat = {pattern:'0,0.00'}; }
            if (field.endsWith('_plate') || field.endsWith('_driver')) {
                column.type = 'autocomplete';
                column.source = field.endsWith('_plate') ? globalTruckList : globalDriverList;
                column.strict = false;
            }
            if (field === '_stop_action') {
                column.readOnly = true;
                column.renderer = (instance,td,r) => {
                    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(r));
                    td.innerHTML = `<button type="button" class="workspace-copy-button w-full truncate">${workspaceStopLabel(row)}</button>`;
                    td.title = workspaceStopLabel(row);
                    td.className = 'workspace-zone-orange htCenter htMiddle';
                };
            }
            if (field === '_action') {
                column.renderer = (instance, td, r) => {
                    td.replaceChildren(); 
                    const btn = document.createElement('button');
                    btn.innerHTML = '<i class="fa-solid fa-route"></i> จัดรถ';
                    btn.className = 'w-full bg-primary hover:bg-blue-900 text-white px-2 py-1 rounded-md shadow-sm text-[10px] font-bold transition-all';
                    btn.onclick = () => openDispatchModal(r);
                    btn.onmousedown = event => { event.preventDefault(); event.stopPropagation(); };
                    td.append(btn);
                };
            }
            return column;
        }), 
        nestedHeaders: [groups, fields.map(([,label])=>label)],
        rowHeaders: true,
        fixedColumnsLeft: 2,
        width: '100%',
        height: '100%',
        colWidths: fields.map(([field]) =>
            field==='_container2'||field==='additional_notes'?230 :
            field==='_checkbox'?45 :
            field==='_action'?85 :
            field==='_stop_action'?155 :
            field==='additional_total'?165 :
            field.startsWith('_summary')?210 :
            field==='order_id'||field==='booking_no'?135 :
            field.endsWith('_driver')||field.endsWith('_location')?135 :
            field.includes('appointment')||field.includes('cutoff')?160 :
            field.endsWith('_completed')?80 : 115
        ),
        rowHeights: index => workspaceContainerRowHeight(renderedGrid,data,index),
        columnHeaderHeight: [34, 30],
        wordWrap: false,
        manualColumnResize: true,
        columnSorting: true,
        filters: true,
        dropdownMenu: true,
        afterGetColHeader: workspaceStationHeader,
        afterRenderer(td,visual) {workspaceStripeCell(td,visual);},
        afterOnCellMouseOver(event,coords) {workspaceHighlightRow(coords.row);},
        afterOnCellMouseOut() {workspaceHighlightRow(-1);},
        afterOnCellMouseDown(event, coords) {
            if (coords.row < 0) return;
            const field = hotGridInstance.colToProp(coords.col);
            const item = hotGridInstance.getSourceDataAtRow(hotGridInstance.toPhysicalRow(coords.row));
            if (field === '_stop_action') { openWorkspaceStops(item); return; }
            if (event.detail === 2 && /(_appointment|_cutoff|actual_.*_date)$/.test(field)) { workspaceEditTime(coords.row,field); return; }
            if (String(field).startsWith('_summary_') && workspaceReady()) { workspaceView[field.slice(9)] = true; workspaceRefresh(); }
        },
        licenseKey: 'non-commercial-and-evaluation',
        afterChange(changes, source) {
            if (!changes || source === 'loadData') return;
            const suggestions = workspaceFleetSuggestions(changes, hotGridInstance, source);
            let needRenderStops = false;

            for (const [visual, field, old, value] of changes) {
                const row = hotGridInstance.getSourceDataAtRow(hotGridInstance.toPhysicalRow(visual));
                if (!row || old === value) continue;
                if (field === '_checkbox') { if(value) workspaceSelected.add(row.order_id); else workspaceSelected.delete(row.order_id); continue; }

                // หากเป็นการแก้ไขช่องลานแวะ Dynamic บนตาราง
                if (/^_(pstop|dstop)_/.test(String(field)) && typeof handleGridStopCellEdit === 'function') {
                    handleGridStopCellEdit(row, field, value);
                    needRenderStops = true;
                    continue;
                }

                const patch = workspaceDirty.get(row.order_id) || { order_id: row.order_id };
                patch[field] = value === '' ? null : value;
                workspaceDirty.set(row.order_id, patch);
            }
            if (suggestions.length) hotGridInstance.setDataAtRowProp(suggestions,'fleet-auto');
            if (typeof workspaceOfferNewFleet === 'function') workspaceOfferNewFleet(changes,source);
            if (needRenderStops) hotGridInstance.render();
            editedRowIndices = new Set([...workspaceDirty.keys(), ...(typeof workspaceStopsDirty !== 'undefined' ? workspaceStopsDirty.keys() : [])]);
            updateSaveStatusBadge();
        }
    });
    renderedGrid = hotGridInstance;
    renderDispatchStages(document.getElementById('filter-booking-no').value, data);
};

focusDispatchColumns = function() {};

renderDispatchStages = function(booking, rows) {
    const host = document.getElementById('dispatch-station-controls'); host.replaceChildren();
    const bookings = typeof TmsFilters === 'undefined' ? [booking].filter(Boolean) : TmsFilters.values(booking);
    const bookingLabel = bookings.length > 1 ? bookings.length+' Booking' : booking;
    document.getElementById('dispatch-booking-summary').textContent = booking ? `${bookingLabel} · ${rows.length} เที่ยว · ${[...new Set(rows.map(row=>row.customer_name).filter(Boolean))].join(', ')}` : 'เลือก Booking จากตัวกรองด้านบนเพื่อจัดรถและลานแวะหลายเที่ยวพร้อมกัน';
    
    for (const [key, group] of Object.entries(workspaceGroups)) {
        if (group.dynamicSegment && group.fields.length === 0) continue;
        const isCollapsed = workspaceView[key] === false;
        const btn = document.createElement('button');
        btn.type = 'button';
        const icon = document.createElement('span');
        icon.textContent = isCollapsed ? '▸' : '▾';
        const label = document.createElement('span'); label.textContent = group.label;
        btn.append(icon, label);
        btn.title = workspaceGroupLabel(key) + (isCollapsed ? ' (คลิกเพื่อกาง)' : ' (คลิกเพื่อพับ)');
        btn.className = `workspace-group workspace-zone-${workspaceColors[key]} ${isCollapsed ? 'is-collapsed' : 'is-expanded'}`;
        btn.onclick = () => { if(workspaceReady()){ workspaceView[key] = isCollapsed; workspaceRefresh(); } };
        host.append(btn);
    }
};

function workspaceRefresh() {
    const scroll = workspaceCaptureScroll();
    localStorage.setItem(workspaceViewKey, JSON.stringify(workspaceView));
    applyFilters();
    workspaceRestoreScroll(scroll);
}
const workspaceOldApply = applyFilters;

applyFilters = function() {
    if (workspaceDirty.size || (typeof workspaceStopsDirty !== 'undefined' && workspaceStopsDirty.size)) return;
    dispatchStage = 'all'; 
    workspaceOldApply();
    if (workspacePendingOnly) {
        filteredList = filteredList.filter(row => getDispatchStage(row) !== 'done');
        initContainerHandsontable(filteredList);
    }
};

saveGridChanges = async function() {
    if (!await workspaceFinishEditing()) { alert('กรุณาตรวจข้อมูลในช่องที่กำลังแก้ไข'); return false; }
    if (typeof workspaceFleetOffers !== 'undefined') await workspaceFleetOffers;
    for (const input of document.querySelectorAll('.workspace-second-card input')) if(!input.reportValidity()) return false;
    const hasStopChanges = typeof workspaceStopsDirty !== 'undefined' && workspaceStopsDirty.size > 0;
    if (!workspaceDirty.size && !hasStopChanges) return true;

    const btn = document.getElementById('btn-save-grid'); btn.disabled = true;
    const savedParts = [];
    try {
        // 1. บันทึกลานแวะที่แก้ไขบนตาราง
        if (hasStopChanges && typeof flushDirtyWorkspaceStops === 'function') {
            await flushDirtyWorkspaceStops();
            savedParts.push('ลานแวะที่สำเร็จ');
        }

        // 2. บันทึกข้อมูลตารางและค่าใช้จ่าย
        const operations = [], finances = [];
        for (const patch of workspaceDirty.values()) {
            const op = {order_id: patch.order_id}, finance = {order_id: patch.order_id};
            for (const [key, value] of Object.entries(patch)) if(key !== 'order_id') (workspaceMoney.includes(key) ? finance : op)[key] = value;
            if (Object.keys(op).length > 1) operations.push(op);
            if (Object.keys(finance).length > 1) finances.push(finance);
        }
        if (finances.length) await workspaceRequest('/api/dispatch/finance', { data: finances });
        if (finances.length) savedParts.push('การเงิน');
        if (finances.length) for (const patch of workspaceDirty.values()) for(const key of workspaceMoney) delete patch[key];
        if (operations.length) await workspaceRequest('/api/shipments', { dispatch_patch: true, data: operations });
        
        workspaceDirty.clear(); editedRowIndices.clear(); await loadContainerGridData(); return true;
    } catch(err) { alert('❌ ' + err.message + (savedParts.length ? '\nบันทึกแล้ว: '+savedParts.join(', ')+' ส่วนที่เหลือยังไม่สำเร็จ' : '\nข้อมูลที่แก้ยังคงอยู่ กรุณาตรวจและลองบันทึกอีกครั้ง')); return false; }
    finally { btn.disabled = false; }
};

handleCrossFilter = function(event) {
    if(!workspaceReady()) return;
    const ids = ['filter-run-date', 'filter-customer', 'filter-booking-no'];
    const props = ['run_date', 'customer_name', 'booking_no'];
    const changedIndex = ids.indexOf(event?.target?.id || document.activeElement?.id);
    const priority = [changedIndex, ...ids.map((_,i)=>i)].filter((item, i, arr) => item >= 0 && arr.indexOf(item) === i);
    
    let available = rawShipmentList;
    const cleared = [];
    
    for (const idx of priority) {
        const input = document.getElementById(ids[idx]);
        if (!input.value) continue;
        const val = input.value.trim();
        const matching = available.filter(row => (idx === 0 ? String(row[props[0]]||'').slice(0,10) : String(row[props[idx]]||'').trim()) === val);
        if (matching.length > 0) available = matching;
        else { input.value = ''; cleared.push(['วันที่','ลูกค้า','Booking'][idx]); }
    }
    
    updateDropdownOptions(); applyFilters();
    if (cleared.length) document.getElementById('dispatch-stage-help').innerHTML = `<span class="text-rose-600 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> ล้างค่าตัวกรองที่ไม่สัมพันธ์กัน: ${cleared.join(', ')}</span>`;
    else document.getElementById('dispatch-stage-help').textContent = 'กดปุ่ม + ลานแวะด้านบนเพื่องอกคอลัมน์ หรือกดปุ่ม "จัดรถ" เพื่อจัดการแบบการ์ด';
};

window.addEventListener('DOMContentLoaded', () => {
    const host = document.getElementById('dispatch-primary-views');
    const tools = document.createElement('div'); tools.className = 'flex items-center gap-1.5 ml-auto';
    
    const presets = [
        ['มุมมองมาตรฐาน', () => workspaceView = workspaceDefaultView()],
        ['▾ กางทั้งหมด', () => { Object.keys(workspaceGroups).forEach(k => workspaceView[k] = true); }],
        ['▸ พับย่อทั้งหมด', () => { Object.keys(workspaceGroups).forEach(k => workspaceView[k] = false); }]
    ];
    
    for (const [label, action] of presets) {
        const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = label;
        btn.className = 'border border-slate-300 rounded-lg px-2.5 py-1 text-[11px] font-bold bg-white text-slate-600 hover:bg-slate-100 hover:text-primary transition-colors shadow-sm';
        btn.onclick = () => { if(workspaceReady()){ action(); workspaceRefresh(); } };
        tools.append(btn);
    }
    
    const pendingLabel = document.createElement('label'); pendingLabel.className = 'flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 cursor-pointer';
    const pendingCb = document.createElement('input'); pendingCb.type = 'checkbox'; pendingCb.className = 'accent-amber-600';
    pendingCb.onchange = () => { if(!workspaceReady()){ pendingCb.checked = !pendingCb.checked; return; } workspacePendingOnly = pendingCb.checked; containerQuickFilter = ''; applyFilters(); };
    pendingLabel.append(pendingCb, document.createTextNode('เฉพาะงานค้าง')); tools.append(pendingLabel);
    host.append(tools);
});
