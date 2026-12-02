// =========================================================================
// 🅿️ MODULE: MULTI-YARD DYNAMIC STOPS (รองรับลานแวะมากกว่า 1 จุด: คนเอาไปลง + คนไปรับ)
// =========================================================================

const workspaceStopsDirty = new Map(); // order_id -> array of normalized stops
const workspaceStopsBase = new Map(); // Snapshot from the first read, never from a later save.
let workspaceManualStopSlots = { after_pickup: 0, after_delivery: 0 };
let modalWorkingStops = { after_pickup: [], after_delivery: [] };

function normalizeStopItem(stop = {}, segment = 'after_pickup', index = 0) {
    return {
        stop_id: stop.stop_id || `stop_${segment}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        segment: stop.segment || segment,
        position: Number.isFinite(Number(stop.position)) ? Number(stop.position) : index + 1,
        location: stop.location || '',
        plate: stop.plate || '',
        driver: stop.driver || '',
        appointment: stop.appointment || null,
        actual_at: stop.actual_at || null,
        // 1. ฝั่งเอาตู้ไปลงลาน (Drop-off)
        drop_plate: stop.drop_plate ?? stop.in_plate ?? '',
        drop_driver: stop.drop_driver ?? stop.in_driver ?? '',
        drop_time: stop.drop_time ?? stop.dropped_at ?? '',
        // 2. ฝั่งไปรับตู้ออกจากลาน (Pick-up) — รองรับ backward-compatibility กับ plate/driver เดิม
        pickup_plate: stop.pickup_plate === undefined ? (stop.plate || '') : (stop.pickup_plate || ''),
        pickup_driver: stop.pickup_driver === undefined ? (stop.driver || '') : (stop.pickup_driver || ''),
        pickup_time: stop.pickup_time ?? stop.picked_up_at ?? '',
        completed: stop.completed === true || stop.completed === 'true'
    };
}

function getRowStops(row) {
    if (!row) return [];
    if (workspaceStopsDirty.has(row.order_id)) return workspaceStopsDirty.get(row.order_id);
    const raw = Array.isArray(row.confirmed_stops) ? row.confirmed_stops : (Array.isArray(row._dynamicStops) ? row._dynamicStops : []);
    if (!workspaceStopsBase.has(row.order_id)) workspaceStopsBase.set(row.order_id, JSON.parse(JSON.stringify(raw)));
    return raw.map((item, idx) => normalizeStopItem(item, item.segment || 'after_pickup', idx));
}

function getRowSegmentStops(row, segment) {
    return getRowStops(row)
        .filter(s => s.segment === segment)
        .sort((a, b) => a.position - b.position);
}

// คำนวณจำนวนลานแวะสูงสุดในตารางเพื่อสร้างคอลัมน์อัตโนมัติ
function getActiveStopSlotCount(segment, rows = filteredList || []) {
    let maxInRows = 0;
    for (const row of rows) {
        const count = getRowSegmentStops(row, segment).length;
        if (count > maxInRows) maxInRows = count;
    }
    return Math.max(maxInRows, workspaceManualStopSlots[segment] || 0);
}

function updateStopCountBadges(rows = filteredList || []) {
    const pBadge = document.getElementById('badge-pickup-stop-count');
    const dBadge = document.getElementById('badge-delivery-stop-count');
    if (pBadge) pBadge.textContent = String(getActiveStopSlotCount('after_pickup', rows));
    if (dBadge) dBadge.textContent = String(getActiveStopSlotCount('after_delivery', rows));
}

// ➕ ปุ่มบน Toolbar: กดเพิ่มคอลัมน์ลานแวะบนตารางหลัก
window.addGridStopColumn = function(segment) {
    const currentCount = getActiveStopSlotCount(segment, filteredList);
    workspaceManualStopSlots[segment] = currentCount + 1;
    const viewKey = segment === 'after_pickup' ? 'pickup_stops' : 'delivery_stops';
    if (typeof workspaceView !== 'undefined') workspaceView[viewKey] = true;
    if (typeof workspaceRefresh === 'function') workspaceRefresh();
    updateStopCountBadges(filteredList);
};

// ➖ ปุ่มบน Toolbar: ลดคอลัมน์ลานแวะที่ยังไม่ได้กรอกข้อมูล
window.removeGridStopColumn = function(segment) {
    const maxUsed = Math.max(0, ...(filteredList || []).map(r => getRowSegmentStops(r, segment).length));
    const current = getActiveStopSlotCount(segment, filteredList);
    if (current <= maxUsed) {
        alert('ไม่สามารถซ่อนลานแวะที่มีข้อมูลค้างอยู่ได้ (กรุณาลบข้อมูลในลานนั้นก่อน)');
        return;
    }
    workspaceManualStopSlots[segment] = Math.max(0, current - 1);
    if (typeof workspaceRefresh === 'function') workspaceRefresh();
    updateStopCountBadges(filteredList);
};

// ถมค่าลานแวะลง Virtual Properties ของแถว เพื่อให้ Handsontable แสดงและแก้ไขแบบ Excel ได้ทันที
function hydrateRowStopProps(row, pickupCount, deliveryCount) {
    const pStops = getRowSegmentStops(row, 'after_pickup');
    const dStops = getRowSegmentStops(row, 'after_delivery');

    for (let i = 1; i <= pickupCount; i++) {
        const st = pStops[i - 1] || {};
        row[`_pstop_${i}_location`] = st.location || '';
        row[`_pstop_${i}_drop_plate`] = st.drop_plate || '';
        row[`_pstop_${i}_drop_driver`] = st.drop_driver || '';
        row[`_pstop_${i}_pickup_plate`] = st.pickup_plate || '';
        row[`_pstop_${i}_pickup_driver`] = st.pickup_driver || '';
    }
    for (let i = 1; i <= deliveryCount; i++) {
        const st = dStops[i - 1] || {};
        row[`_dstop_${i}_location`] = st.location || '';
        row[`_dstop_${i}_drop_plate`] = st.drop_plate || '';
        row[`_dstop_${i}_drop_driver`] = st.drop_driver || '';
        row[`_dstop_${i}_pickup_plate`] = st.pickup_plate || '';
        row[`_dstop_${i}_pickup_driver`] = st.pickup_driver || '';
    }
}

// เมื่อแก้ค่าคอลัมน์ลานแวะบนตารางหลัก ให้อัปเดตเข้าโครงสร้าง Stops อัตโนมัติ
function handleGridStopCellEdit(row, field, value) {
    const match = String(field).match(/^_(pstop|dstop)_(\d+)_(location|drop_plate|drop_driver|pickup_plate|pickup_driver)$/);
    if (!match || !row) return false;

    const segment = match[1] === 'pstop' ? 'after_pickup' : 'after_delivery';
    const slotIndex = parseInt(match[2], 10) - 1;
    const propName = match[3];

    const allStops = getRowStops(row);
    const otherStops = allStops.filter(s => s.segment !== segment);
    const segStops = allStops.filter(s => s.segment === segment).sort((a, b) => a.position - b.position);

    while (segStops.length <= slotIndex) {
        const prevCrew = getDefaultDropCrewForNewStop(row, segment, segStops);
        segStops.push(normalizeStopItem({
            segment,
            position: segStops.length + 1,
            drop_plate: prevCrew.plate,
            drop_driver: prevCrew.driver
        }, segment, segStops.length));
    }

    segStops[slotIndex][propName] = value || '';

    // Auto-fill คนขับ <-> ทะเบียนรถในช่องลานแวะบนตาราง
    if (propName.endsWith('_plate') && value && fleetAssignments[value]) {
        const drvProp = propName.replace('_plate', '_driver');
        if (!segStops[slotIndex][drvProp]) {
            segStops[slotIndex][drvProp] = fleetAssignments[value];
            row[`_${match[1]}_${match[2]}_${drvProp}`] = fleetAssignments[value];
        }
    } else if (propName.endsWith('_driver') && value && driverAssignments[value]) {
        const pltProp = propName.replace('_driver', '_plate');
        if (!segStops[slotIndex][pltProp]) {
            segStops[slotIndex][pltProp] = driverAssignments[value];
            row[`_${match[1]}_${match[2]}_${pltProp}`] = driverAssignments[value];
        }
    }

    // เก็บเฉพาะลานที่มีข้อมูลอย่างน้อย 1 ช่อง
    const cleanedSeg = segStops
        .filter(s => s.location || s.drop_plate || s.drop_driver || s.pickup_plate || s.pickup_driver || s.drop_time || s.pickup_time || s.completed || s.appointment || s.actual_at)
        .map((s, idx) => ({ ...s, position: idx + 1 }));

    const merged = [...otherStops, ...cleanedSeg];
    row.confirmed_stops = merged;
    row._dynamicStops = merged;
    workspaceStopsDirty.set(row.order_id, merged);
    return true;
}

// หาทะเบียนรถ/คนขับต้นทางอัตโนมัติเวลาสร้างลานแวะใหม่ (คนเอาไปลง = คนที่ถือตู้มาจากจุดก่อนหน้า)
function getDefaultDropCrewForNewStop(orderRow, segment, existingSegStops) {
    if (existingSegStops.length > 0) {
        const prevStop = existingSegStops[existingSegStops.length - 1];
        return {
            plate: prevStop.pickup_plate || prevStop.drop_plate || '',
            driver: prevStop.pickup_driver || prevStop.drop_driver || ''
        };
    }
    const legPrefix = segment === 'after_pickup' ? 'leg1' : 'leg2';
    const plateEl = document.getElementById(`modal-${legPrefix}-plate`);
    const driverEl = document.getElementById(`modal-${legPrefix}-driver`);
    const modal = document.getElementById('dispatch-modal');
    const modalOpen = modal && !modal.classList.contains('hidden');

    return {
        plate: (modalOpen && plateEl ? plateEl.value : orderRow?.[legPrefix + '_plate']) || '',
        driver: (modalOpen && driverEl ? driverEl.value : orderRow?.[legPrefix + '_driver']) || ''
    };
}

// บันทึกข้อมูลลานแวะลง Backend API `/api/dispatch/stops/:order_id`
async function saveOrderStopsToAPI(orderId, stopsArray) {
    if (!workspaceStopsBase.has(orderId)) throw new Error('กรุณาโหลดข้อมูลลานแวะก่อนบันทึก');
    const payloadStops = stopsArray.map(s => ({
        ...s,
        // ส่ง plate & driver คู่กับขาไปรับออก เพื่อให้ API เดิมรองรับได้ทันทีโดยไม่พัง
        plate: s.pickup_plate || s.drop_plate || '',
        driver: s.pickup_driver || s.drop_driver || ''
    }));

    const res = await fetch('/api/dispatch/stops/' + encodeURIComponent(orderId), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base: workspaceStopsBase.get(orderId), stops: payloadStops })
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'บันทึกลานแวะไม่สำเร็จ');
    const saved = result.data || payloadStops;
    workspaceStopsBase.set(orderId, JSON.parse(JSON.stringify(saved)));
    const row = rawShipmentList.find(item => item.order_id === orderId);
    if (row) row.confirmed_stops = saved;
    return saved;
}

async function flushDirtyWorkspaceStops() {
    let savedCount = 0;
    for (const [orderId, stops] of workspaceStopsDirty.entries()) {
        try { await saveOrderStopsToAPI(orderId, stops); }
        catch(error) { if(savedCount) error.message += '\nบันทึกลานแวะสำเร็จแล้ว '+savedCount+' เที่ยว ที่เหลือยังไม่สำเร็จ'; throw error; }
        workspaceStopsDirty.delete(orderId);
        savedCount++;
    }
}

// =========================================================================
// 🎨 ส่วนแสดงผลการ์ดลานแวะใน SMART DISPATCH MODAL
// =========================================================================

window.loadStopsIntoDispatchModal = async function(orderRow) {
    modalWorkingStops = { after_pickup: [], after_delivery: [] };
    let stops = getRowStops(orderRow);

    if (!workspaceStopsDirty.has(orderRow.order_id)) try {
        const res = await fetch('/api/dispatch/stops/' + encodeURIComponent(orderRow.order_id));
        if (res.ok) {
            const result = await res.json();
            if (result.success && Array.isArray(result.data)) {
                stops = result.data.map((item, idx) => normalizeStopItem(item, item.segment, idx));
                workspaceStopsBase.set(orderRow.order_id, JSON.parse(JSON.stringify(result.data)));
                orderRow.confirmed_stops = stops;
            }
        }
    } catch (e) {}

    modalWorkingStops.after_pickup = stops.filter(s => s.segment === 'after_pickup').sort((a, b) => a.position - b.position);
    modalWorkingStops.after_delivery = stops.filter(s => s.segment === 'after_delivery').sort((a, b) => a.position - b.position);

    renderModalStopCards('after_pickup');
    renderModalStopCards('after_delivery');
};

window.addModalStopCard = function(segment) {
    syncModalStopInputs(segment);
    const list = modalWorkingStops[segment];
    const defaultCrew = getDefaultDropCrewForNewStop(currentDispatchOrder, segment, list);
    list.push(normalizeStopItem({
        segment,
        position: list.length + 1,
        drop_plate: defaultCrew.plate,
        drop_driver: defaultCrew.driver
    }, segment, list.length));
    renderModalStopCards(segment);
};

window.removeModalStopCard = function(segment, idx) {
    syncModalStopInputs(segment);
    modalWorkingStops[segment].splice(idx, 1);
    modalWorkingStops[segment].forEach((s, i) => s.position = i + 1);
    renderModalStopCards(segment);
};

window.copyPreviousToStopDrop = function(segment, idx) {
    syncModalStopInputs(segment);
    const list = modalWorkingStops[segment];
    const crew = idx === 0
        ? getDefaultDropCrewForNewStop(currentDispatchOrder, segment, [])
        : { plate: list[idx - 1].pickup_plate || list[idx - 1].drop_plate, driver: list[idx - 1].pickup_driver || list[idx - 1].drop_driver };
    list[idx].drop_plate = crew.plate || '';
    list[idx].drop_driver = crew.driver || '';
    renderModalStopCards(segment);
};

window.copyDropToStopPickup = function(segment, idx) {
    syncModalStopInputs(segment);
    const st = modalWorkingStops[segment][idx];
    st.pickup_plate = st.drop_plate || '';
    st.pickup_driver = st.drop_driver || '';
    renderModalStopCards(segment);
};

function syncModalStopInputs(segment) {
    const container = document.getElementById(`modal-stops-${segment}`);
    if (!container) return;
    container.querySelectorAll('[data-stop-idx]').forEach(card => {
        const idx = Number(card.dataset.stopIdx);
        const item = modalWorkingStops[segment][idx];
        if (!item) return;
        item.location = card.querySelector('[data-field="location"]')?.value || '';
        item.drop_plate = card.querySelector('[data-field="drop_plate"]')?.value || '';
        item.drop_driver = card.querySelector('[data-field="drop_driver"]')?.value || '';
        item.drop_time = card.querySelector('[data-field="drop_time"]')?.value || '';
        item.pickup_plate = card.querySelector('[data-field="pickup_plate"]')?.value || '';
        item.pickup_driver = card.querySelector('[data-field="pickup_driver"]')?.value || '';
        item.pickup_time = card.querySelector('[data-field="pickup_time"]')?.value || '';
    });
}

function buildFleetSelectHtml(list, selectedValue, placeholder) {
    const opts = [`<option value="">${placeholder}</option>`];
    const items = new Set(list || []);
    if (selectedValue) items.add(selectedValue);
    for (const val of items) {
        const sel = String(val) === String(selectedValue) ? 'selected' : '';
        opts.push(`<option value="${String(val).replace(/"/g, '&quot;')}" ${sel}>${val}</option>`);
    }
    return opts.join('');
}

function renderModalStopCards(segment) {
    const container = document.getElementById(`modal-stops-${segment}`);
    if (!container) return;
    const list = modalWorkingStops[segment];
    if (!list.length) {
        container.innerHTML = `<p class="text-[11px] text-slate-400 italic text-center py-1">ไม่มีจุดแวะฝากลาน (วิ่งตรง) · กด "+ เพิ่มลานแวะ" หากมีการฝากตู้</p>`;
        return;
    }

    const isPickupSeg = segment === 'after_pickup';
    const borderCls = isPickupSeg ? 'border-indigo-200' : 'border-amber-300';
    const badgeCls = isPickupSeg ? 'bg-indigo-600 text-white' : 'bg-amber-500 text-white';

    container.innerHTML = list.map((st, idx) => `
        <div data-stop-idx="${idx}" class="bg-white rounded-xl border ${borderCls} p-3 shadow-sm space-y-2.5">
            <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div class="flex items-center gap-1.5 flex-1">
                    <span class="${badgeCls} text-[10px] font-bold px-2 py-0.5 rounded-full">ลานแวะ #${idx + 1}</span>
                    <input type="text" data-field="location" value="${(st.location || '').replace(/"/g, '&quot;')}" placeholder="ระบุชื่อลานฝากตู้..." class="flex-1 text-xs font-bold border border-slate-300 rounded-lg px-2.5 py-1 outline-none focus:border-primary">
                </div>
                <button type="button" onclick="removeModalStopCard('${segment}', ${idx})" class="text-slate-400 hover:text-red-600 text-xs px-1.5 py-0.5" title="ลบลานแวะนี้"><i class="fa-solid fa-trash-can"></i></button>
            </div>

            <!-- จังหวะที่ 1: คนเอาตู้ไปลง (Drop-off) -->
            <div class="bg-slate-50 rounded-lg p-2 border border-slate-200 space-y-1.5">
                <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold text-rose-700"><i class="fa-solid fa-arrow-right-to-bracket mr-1"></i> 1. คนเอาตู้ไปลงลาน (Drop-off)</span>
                    <button type="button" onclick="copyPreviousToStopDrop('${segment}', ${idx})" class="text-[9px] font-bold bg-white hover:bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-300">↳ ใช้รถขาก่อนหน้า</button>
                </div>
                <div class="grid grid-cols-2 gap-1.5">
                    <select data-field="drop_plate" onchange="autoMatchStopModalCrew(this, 'driver')" class="text-[11px] font-bold border border-slate-300 rounded px-2 py-1 bg-white">${buildFleetSelectHtml(globalTruckList, st.drop_plate, '-- ทะเบียน (เอาลง) --')}</select>
                    <select data-field="drop_driver" onchange="autoMatchStopModalCrew(this, 'plate')" class="text-[11px] font-semibold border border-slate-300 rounded px-2 py-1 bg-white">${buildFleetSelectHtml(globalDriverList, st.drop_driver, '-- คนขับ (เอาลง) --')}</select>
                </div>
                <input type="datetime-local" data-field="drop_time" value="${convertToDatetimeLocal(st.drop_time)}" class="w-full text-[11px] border border-slate-200 rounded px-2 py-1 bg-white">
            </div>

            <!-- จังหวะที่ 2: คนไปรับตู้ออก (Pick-up) -->
            <div class="bg-emerald-50/50 rounded-lg p-2 border border-emerald-200 space-y-1.5">
                <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold text-emerald-800"><i class="fa-solid fa-arrow-right-from-bracket mr-1"></i> 2. คนไปรับตู้ออกจากลาน (Pick-up)</span>
                    <button type="button" onclick="copyDropToStopPickup('${segment}', ${idx})" class="text-[9px] font-bold bg-white hover:bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-300">↳ คันเดียวกับคนเอาลง</button>
                </div>
                <div class="grid grid-cols-2 gap-1.5">
                    <select data-field="pickup_plate" onchange="autoMatchStopModalCrew(this, 'driver')" class="text-[11px] font-bold border border-emerald-300 rounded px-2 py-1 bg-white">${buildFleetSelectHtml(globalTruckList, st.pickup_plate, '-- ทะเบียน (ไปรับ) --')}</select>
                    <select data-field="pickup_driver" onchange="autoMatchStopModalCrew(this, 'plate')" class="text-[11px] font-semibold border border-emerald-300 rounded px-2 py-1 bg-white">${buildFleetSelectHtml(globalDriverList, st.pickup_driver, '-- คนขับ (ไปรับ) --')}</select>
                </div>
                <input type="datetime-local" data-field="pickup_time" value="${convertToDatetimeLocal(st.pickup_time)}" class="w-full text-[11px] border border-emerald-200 rounded px-2 py-1 bg-white">
            </div>
        </div>
    `).join('');
}

window.autoMatchStopModalCrew = function(selectEl, targetType) {
    const val = selectEl.value;
    if (!val) return;
    const parent = selectEl.parentElement;
    if (targetType === 'driver' && fleetAssignments[val]) {
        const drvSel = parent.querySelector('select[data-field$="_driver"]');
        if (drvSel) drvSel.value = fleetAssignments[val];
    } else if (targetType === 'plate' && driverAssignments[val]) {
        const pltSel = parent.querySelector('select[data-field$="_plate"]');
        if (pltSel) pltSel.value = driverAssignments[val];
    }
};

window.collectModalStopsPayload = function() {
    syncModalStopInputs('after_pickup');
    syncModalStopInputs('after_delivery');
    const clean = list => list
        .filter(s => s.location || s.drop_plate || s.drop_driver || s.pickup_plate || s.pickup_driver || s.drop_time || s.pickup_time || s.completed || s.appointment || s.actual_at)
        .map((s, idx) => ({ ...s, position: idx + 1 }));
    return [...clean(modalWorkingStops.after_pickup), ...clean(modalWorkingStops.after_delivery)];
};

// คลิกปุ่มจุดฝากในตาราง -> เปิด Modal จัดรถและเลื่อนไปที่ลานแวะทันที
window.openWorkspaceStops = function(row) {
    if (!row || !hotGridInstance) return;
    const physicalIdx = hotGridInstance.getSourceData().findIndex(r => r.order_id === row.order_id);
    const visualIdx = physicalIdx >= 0 ? hotGridInstance.toVisualRow(physicalIdx) : 0;
    openDispatchModal(visualIdx ?? 0);
};
