let currentDispatchOrder = null;
let dispatchModalBaseline = {};

const dispatchContainerFields = [
    ['container', 'เบอร์ตู้'], ['seal', 'SEAL'], ['tare', 'TARE'],
    ['max_gross', 'MAX GROSS'], ['pop', 'POP']
];
const dispatchContainerKey = (field, position) => field + '_' + position +
    (['container', 'seal', 'pop'].includes(field) ? '_no' : '');

function addDispatchContainer(position) {
    const card = document.createElement('fieldset');
    card.dataset.position = position;
    card.className = 'grid grid-cols-2 sm:grid-cols-4 gap-2 border border-blue-200 bg-white rounded-lg p-2.5';
    const legend = document.createElement('legend');
    legend.className = 'text-[11px] font-bold text-blue-800 px-1.5';
    legend.textContent = 'ตู้ ' + position;
    card.append(legend);

    if (position === 2) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'text-[10px] font-bold text-rose-600 hover:underline justify-self-end col-span-full';
        remove.textContent = '✖ นำตู้ 2 ออก';
        remove.onclick = () => {
            if (!confirm('ล้างข้อมูลตู้ 2 ของเที่ยวนี้เมื่อบันทึก?')) return;
            for (const element of card.querySelectorAll('input')) element.value = '';
            card.hidden = true;
            document.getElementById('dispatch-add-container').hidden = false;
            document.getElementById('dispatch-add-container').textContent = '＋ เพิ่มตู้ 2';
        };
        card.append(remove);
    }

    for (const [field, caption] of dispatchContainerFields.filter(([field])=>field !== 'pop')) {
        const label = document.createElement('label');
        label.className = 'text-[11px] font-semibold text-slate-600';
        label.textContent = caption;
        const input = document.createElement('input');
        const key = dispatchContainerKey(field, position);
        input.name = key;
        input.value = currentDispatchOrder[key] ?? '';
        input.className = 'block w-full border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-800 mt-0.5';
        if (field === 'tare' || field === 'max_gross') {
            input.type = 'number'; input.step = 'any'; input.min = '0';
        }
        label.append(input);
        card.append(label);
    }
    document.getElementById('dispatch-containers').append(card);
}

window.addDispatchSecondContainer = function() {
    const existing = document.querySelector('#dispatch-containers [data-position="2"]');
    if (existing && !existing.hidden) {
        existing.hidden = true;
        document.getElementById('dispatch-add-container').textContent = '▸ ดูตู้ 2';
        return;
    }
    if (existing) existing.hidden = false;
    else addDispatchContainer(2);
    document.getElementById('dispatch-add-container').hidden = false;
    document.getElementById('dispatch-add-container').textContent = '▾ พับตู้ 2';
    const second = document.querySelector('#dispatch-containers [data-position="2"]');
    second.scrollIntoView({block:'nearest'});
    second.querySelector('input')?.focus({preventScroll:true});
};

window.handleModalTruckChange = function(legNum) {
    const plate = document.getElementById(`modal-leg${legNum}-plate`)?.value;
    if (plate && fleetAssignments[plate]) {
        fillFleetOptions(document.getElementById(`modal-leg${legNum}-driver`), globalDriverList, fleetAssignments[plate], '-- เลือกคนขับ --');
    }
};

window.handleModalDriverChange = function(legNum) {
    const driver = document.getElementById(`modal-leg${legNum}-driver`)?.value;
    if (driver && driverAssignments[driver]) {
        fillFleetOptions(document.getElementById(`modal-leg${legNum}-plate`), globalTruckList, driverAssignments[driver], '-- เลือกรถ --');
    }
};

window.openDispatchModal = async function(rowVisualIndex) {
    if (!hotGridInstance) return;
    if (editedRowIndices.size) {
        alert('กรุณาบันทึกข้อมูลในตารางก่อนเปิดหน้าจัดรถ');
        return;
    }
    
    const physicalRow = hotGridInstance.toPhysicalRow(rowVisualIndex);
    const rData = hotGridInstance.getSourceDataAtRow(physicalRow);
    if (!rData) return;

    currentDispatchOrder = rData;
    document.getElementById('dispatch-copy-source').textContent = '';
    document.getElementById('dispatch-containers').replaceChildren();
    document.getElementById('dispatch-add-container').hidden = false;
    document.getElementById('dispatch-add-container').textContent = '＋ เพิ่มตู้ 2';
    addDispatchContainer(1);
    if (workspaceHasSecondContainer(rData)) {
        addDispatchContainer(2);
        document.querySelector('#dispatch-containers [data-position="2"]').hidden = true;
        document.getElementById('dispatch-add-container').textContent = '▸ ดูตู้ 2';
    }

    const orderId = rData.order_id || 'Order';
    const bookingNo = rData.booking_no || '';
    const customer = rData.customer_name || 'ไม่ระบุลูกค้า';
    document.getElementById('modal-row-display').innerText = `${orderId} (${bookingNo} - ${customer})`;

    ['leg1', 'leg2', 'leg3'].forEach(leg => {
        fillFleetOptions(document.getElementById(`modal-${leg}-plate`), globalTruckList, rData[leg+'_plate'], '-- เลือกรถ --');
        fillFleetOptions(document.getElementById(`modal-${leg}-driver`), globalDriverList, rData[leg+'_driver'], '-- เลือกคนขับ --');
    });

    const parentRow = rawShipmentList.find(r => r.booking_no === bookingNo && r.order_id && !String(r.order_id).includes('ORD-ADD'));
    const planCy = rData.leg1_appointment || rData.cy_date;
    const planVgm = rData.order_vgm_cutoff || rData.vgm_cutoff;
    const planLoad = rData.leg2_appointment || (rData.mode === 'IMPORT' ? rData.unload_date : rData.load_date);
    const planCutoff = rData.order_return_cutoff || rData.cutoff_time;

    document.getElementById('ref-vgm-time').innerText = formatDateTimeForModal(parentRow?.vgm_cutoff || rData.vgm_cutoff) || '-';
    document.getElementById('ref-cutoff-time').innerText = formatDateTimeForModal(parentRow?.cutoff_time || rData.cutoff_time) || '-';

    document.getElementById('modal-leg1-plate').value = rData.leg1_plate || '';
    document.getElementById('modal-leg1-driver').value = rData.leg1_driver || '';
    document.getElementById('modal-leg1-time').value = convertToDatetimeLocal(planCy); 
    document.getElementById('modal-leg1-actual').value = convertToDatetimeLocal(rData.actual_drop_date);
    document.getElementById('modal-leg1-vgm').value = convertToDatetimeLocal(planVgm); 

    document.getElementById('modal-leg2-plate').value = rData.leg2_plate || '';
    document.getElementById('modal-leg2-driver').value = rData.leg2_driver || '';
    document.getElementById('modal-leg2-time').value = convertToDatetimeLocal(planLoad); 
    document.getElementById('modal-leg2-actual').value = convertToDatetimeLocal(rData.actual_load_date);

    document.getElementById('modal-leg3-plate').value = rData.leg3_plate || '';
    document.getElementById('modal-leg3-driver').value = rData.leg3_driver || '';
    document.getElementById('modal-leg3-actual').value = convertToDatetimeLocal(rData.actual_return_date);
    document.getElementById('modal-leg3-cutoff').value = convertToDatetimeLocal(planCutoff); 

    currentJobMode = rData.mode ? String(rData.mode).trim().toUpperCase() : 'EXPORT';
    const jobType = rData.job_type ? String(rData.job_type).trim().toUpperCase() : '';
    document.getElementById('is-drop-only').checked = (rData.is_drop_only === true || rData.is_drop_only === 'true');

    renderDispatchEndpoint(currentJobMode, jobType);

    // โหลดการ์ดลานแวะทั้งฝั่ง PICK UP และ DELIVERY
    if (typeof loadStopsIntoDispatchModal === 'function') {
        await loadStopsIntoDispatchModal(rData);
    }

    const modal = document.getElementById('dispatch-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    checkVGMAlert();
    dispatchModalBaseline = readDispatchModalFields();
};

function renderDispatchEndpoint(mode, jobType) {
    for (const id of ['endpoint-leg1', 'endpoint-leg2', 'endpoint-leg3', 'overlay-leg3']) {
        document.getElementById(id).classList.add('hidden');
    }
    const badge = document.getElementById('endpoint-badge');
    
    if (document.getElementById('is-drop-only').checked) {
        badge.innerHTML = `<i class="fa-solid fa-anchor"></i> <span>ฝากลาน (Drop Only)</span>`;
        badge.className = "bg-amber-100 text-amber-800 font-bold px-3 py-1 rounded-lg text-xs shadow-md flex items-center gap-2 border border-amber-300";
        document.getElementById('endpoint-leg1').classList.remove('hidden');
        document.getElementById('overlay-leg3').classList.remove('hidden'); 
    } else if (mode === 'TRANSFER' || jobType === 'DOMESTIC') {
        badge.innerHTML = `<i class="fa-solid fa-industry"></i> <span>ส่งมอบ (DELIVERY)</span>`;
        badge.className = "bg-orange-100 text-orange-800 font-bold px-3 py-1 rounded-lg text-xs shadow-md flex items-center gap-2 border border-orange-300";
        document.getElementById('endpoint-leg2').classList.remove('hidden');
        document.getElementById('overlay-leg3').classList.remove('hidden'); 
    } else {
        badge.innerHTML = `<i class="fa-solid fa-ship"></i> <span>คืนตู้ (RETURN)</span>`;
        badge.className = "bg-purple-100 text-purple-800 font-bold px-3 py-1 rounded-lg text-xs shadow-md flex items-center gap-2 border border-purple-300";
        document.getElementById('endpoint-leg3').classList.remove('hidden');
    }
}

window.toggleDropOnlyMode = function() {
    if (currentDispatchOrder) renderDispatchEndpoint(currentJobMode, String(currentDispatchOrder.job_type || '').trim().toUpperCase());
};

window.stampCurrentTime = function(inputId) {
    const parts = new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Bangkok', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).format(new Date());
    document.getElementById(inputId).value = parts.replace(' ', 'T');
};

function checkVGMAlert() {
    const vgmInput = document.getElementById('modal-leg1-vgm');
    const message = document.getElementById('vgm-alert-msg');
    message.classList.add('hidden');
    vgmInput.classList.remove('bg-rose-100', 'text-rose-700', 'bg-red-100', 'text-red-700', 'vgm-text-blink', 'bg-yellow-100', 'text-yellow-700', 'ring-2', 'ring-red-500', 'ring-yellow-500', 'ring-rose-500');
    if (!vgmInput.value) return;
    
    const vgmTime = new Date(vgmInput.value + '+07:00');
    const now = new Date();
    const diffHours = (vgmTime - now) / (1000 * 60 * 60);
    if (diffHours <= 3) {
        message.textContent = (diffHours <= 0 ? 'เลย VGM ' : 'เหลือ ') + workspaceDuration(Math.ceil(Math.abs(diffHours) * 60));
        message.classList.remove('hidden');
    }
    if (diffHours < 0) vgmInput.classList.add('bg-rose-100', 'text-rose-700', 'ring-2', 'ring-rose-500', 'vgm-text-blink');
    else if (diffHours <= 2) vgmInput.classList.add('bg-red-100', 'text-red-700', 'vgm-text-blink', 'ring-2', 'ring-red-500');
    else if (diffHours <= 3) vgmInput.classList.add('bg-yellow-100', 'text-yellow-700', 'ring-2', 'ring-yellow-500');
}

window.copyTruck = async function(fromLegStr, toLegNum) {
    try {
        const order = currentDispatchOrder;
        const formOrder = { ...order };
        for (const leg of [1,2,3]) for (const field of ['plate','driver']) formOrder[`leg${leg}_${field}`] = document.getElementById(`modal-leg${leg}-${field}`).value;
        const source = await workspacePreviousCrew(formOrder, toLegNum);
        if (currentDispatchOrder !== order) return;
        if (!source.plate && !source.driver) return alert('ขาก่อนหน้าหรือลานแวะยังไม่มีรถและคนขับ');
        fillFleetOptions(document.getElementById(`modal-leg${toLegNum}-plate`), globalTruckList, source.plate, '-- เลือกรถ --');
        fillFleetOptions(document.getElementById(`modal-leg${toLegNum}-driver`), globalDriverList, source.driver, '-- เลือกคนขับ --');
        document.getElementById('dispatch-copy-source').textContent = '✓ ดึงรถจาก ' + source.label + ' แล้ว · กรุณากดบันทึก';
    } catch (error) { alert(error.message); }
};

function readDispatchModalFields() {
    return {
        order_id: currentDispatchOrder.order_id,
        booking_no: currentDispatchOrder.booking_no,
        is_drop_only: document.getElementById('is-drop-only').checked,
        
        leg1_plate: document.getElementById('modal-leg1-plate').value,
        leg1_driver: document.getElementById('modal-leg1-driver').value,
        leg1_appointment: formatDatetimeForDB(document.getElementById('modal-leg1-time').value),
        actual_drop_date: formatDatetimeForDB(document.getElementById('modal-leg1-actual').value),
        order_vgm_cutoff: formatDatetimeForDB(document.getElementById('modal-leg1-vgm').value),

        leg2_plate: document.getElementById('modal-leg2-plate').value,
        leg2_driver: document.getElementById('modal-leg2-driver').value,
        leg2_appointment: formatDatetimeForDB(document.getElementById('modal-leg2-time').value),
        actual_load_date: formatDatetimeForDB(document.getElementById('modal-leg2-actual').value),

        leg3_plate: document.getElementById('modal-leg3-plate').value,
        leg3_driver: document.getElementById('modal-leg3-driver').value,
        actual_return_date: formatDatetimeForDB(document.getElementById('modal-leg3-actual').value),
        order_return_cutoff: formatDatetimeForDB(document.getElementById('modal-leg3-cutoff').value),
    };
}

window.saveDispatchModal = async function(btnElement) {
    if (!currentDispatchOrder) return;
    const orgText = btnElement.innerHTML;
    btnElement.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึก...';
    btnElement.disabled = true;

    const updateData = readDispatchModalFields();
    for (const key of Object.keys(updateData)) {
        if (!['order_id','booking_no'].includes(key) && updateData[key] === dispatchModalBaseline[key]) delete updateData[key];
    }

    for (const input of document.querySelectorAll('#dispatch-containers input')) {
        if (!input.reportValidity()) {
            btnElement.innerHTML = orgText;
            btnElement.disabled = false;
            return;
        }
        if (input.value !== String(currentDispatchOrder[input.name] ?? '')) updateData[input.name] = input.value;
    }

    let stopsSaved = false;
    try {
        // 1. บันทึกลานแวะทั้งหมดของ Order นี้ (ทั้ง PICK UP และ DELIVERY)
        if (typeof collectModalStopsPayload === 'function' && typeof saveOrderStopsToAPI === 'function') {
            const modalStops = collectModalStopsPayload();
            await saveOrderStopsToAPI(currentDispatchOrder.order_id, modalStops);
            workspaceStopsDirty.delete(currentDispatchOrder.order_id);
            stopsSaved = true;
        }

        // 2. บันทึกข้อมูลจัดรถหลักและข้อมูลตู้ (ถ้ามีการแก้ไข)
        let statusMsg = '';
        if (Object.keys(updateData).length > 2) {
            const res = await fetch('/api/shipments', {
                method: 'POST', 
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dispatch_patch: true, data: [updateData] })
            });
            const result = await res.json();
            if (!res.ok || !result.success) throw new Error(result.message || 'บันทึกข้อมูลเที่ยววิ่งไม่สำเร็จ');
            statusMsg = result.overall_status ? ` (สถานะ: ${result.overall_status})` : '';
        }

        document.getElementById('dispatch-modal').classList.add('hidden');
        alert(`✅ บันทึกข้อมูลจัดรถและลานแวะเรียบร้อยแล้ว!${statusMsg}`);
        await loadContainerGridData();
    } catch (err) {
        alert('❌ ' + (err.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้') + (stopsSaved ? '\nลานแวะบันทึกแล้ว แต่ขั้นตอนถัดไปยังไม่สำเร็จ กรุณาตรวจและลองอีกครั้ง' : ''));
    } finally {
        btnElement.innerHTML = orgText;
        btnElement.disabled = false;
    }
};

function convertToDatetimeLocal(dtStr) {
    if (!dtStr || String(dtStr).trim() === 'NaN' || String(dtStr).trim() === 'null') return '';
    let clean = String(dtStr).trim().replace(' ', 'T');
    if (clean.length === 10) clean += 'T00:00';
    return clean.substring(0, 16);
}
function formatDatetimeForDB(dtStr) {
    if (!dtStr) return null;
    return dtStr.replace('T', ' ') + ':00'; 
}
function formatDateTimeForModal(dtStr) {
    if (!dtStr || String(dtStr).trim() === 'NaN' || String(dtStr).trim() === 'null') return '';
    return workspaceFormatDateTime(dtStr);
}
