let rawShipments = [];
let groupedBookings = [];
let visibleBookings = [];
let activeKpi = null;
let currentScope = 'active';
let isKpiCollapsed = false;
const expandedBookings = new Set();

function escapeHtml(val) {
    if (val === null || val === undefined) return '';
    return String(val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ดึงข้อมูลสถานที่จากฟิลด์ PICK UP (รับตู้), DELIVERY (บรรจุ), RETURN (คืนตู้)
function pickOrigin(row) {
    return (row.origin || row.pickup_yard || row.pickup_location || '').toString().trim();
}
function pickFactory(row) {
    return (row.factory || row.factory_name || row.delivery_yard || row.delivery_location || '').toString().trim();
}
function pickDestination(row) {
    return (row.destination || row.return_yard || row.return_location || '').toString().trim();
}

// หาชื่อสถานที่/ลานของสถานีปัจจุบันในแต่ละ Order
function getCurrentStageLocation(o, stage, bk) { return monitorNextLocation(o, bk); }

window.addEventListener('DOMContentLoaded', () => {
    const date = new Date();
    const yy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    document.getElementById('filter-month').value = `${yy}-${mm}`;

    // คืนค่าสถานะการพับหัวสรุปตัวเลขจากที่ผู้ใช้เลือกไว้ล่าสุด
    if (localStorage.getItem('tms_monitor_kpi_collapsed') === '1') {
        toggleKpiSection(true);
    }

    loadMonitorData();
});

function toggleKpiSection(forceCollapse) {
    isKpiCollapsed = typeof forceCollapse === 'boolean' ? forceCollapse : !isKpiCollapsed;
    const grid = document.getElementById('kpi-cards-grid');
    const miniBar = document.getElementById('kpi-mini-bar');
    const icon = document.getElementById('icon-toggle-kpi');
    const text = document.getElementById('text-toggle-kpi');
    const btn = document.getElementById('btn-toggle-kpi');

    if (isKpiCollapsed) {
        grid.classList.add('hidden');
        miniBar.classList.remove('hidden');
        miniBar.classList.add('flex');
        icon.className = 'fa-solid fa-chevron-down';
        text.innerText = 'แสดงหัวสรุป';
        btn.className = 'bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold py-1.5 px-3 rounded-lg border border-blue-300 transition-colors text-xs flex items-center gap-1.5 shrink-0';
        localStorage.setItem('tms_monitor_kpi_collapsed', '1');
    } else {
        grid.classList.remove('hidden');
        miniBar.classList.add('hidden');
        miniBar.classList.remove('flex');
        icon.className = 'fa-solid fa-chevron-up';
        text.innerText = 'พับหัวสรุป';
        btn.className = 'bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-1.5 px-3 rounded-lg border border-slate-300 transition-colors text-xs flex items-center gap-1.5 shrink-0';
        localStorage.setItem('tms_monitor_kpi_collapsed', '0');
    }
}

function setViewScope(scope) {
    currentScope = scope;
    const btnActive = document.getElementById('btn-scope-active');
    const btnAll = document.getElementById('btn-scope-all');

    if (scope === 'active') {
        btnActive.className = "px-2.5 py-1 rounded-md bg-blue-600 text-white shadow-sm transition-all flex items-center gap-1";
        btnAll.className = "px-2.5 py-1 rounded-md text-slate-600 hover:text-slate-900 transition-all";
    } else {
        btnAll.className = "px-2.5 py-1 rounded-md bg-blue-600 text-white shadow-sm transition-all";
        btnActive.className = "px-2.5 py-1 rounded-md text-slate-600 hover:text-slate-900 transition-all flex items-center gap-1";
    }
    loadMonitorData();
}

function getOrderStage(o) { return tmsMonitorStage(o); }

async function loadMonitorData() {
    document.getElementById('loading-overlay').classList.remove('hidden');
    const monthVal = document.getElementById('filter-month').value;

    if (!monthVal) {
        document.getElementById('loading-overlay').classList.add('hidden');
        return;
    }

    const [year, month] = monthVal.split('-');
    const apiUrl = `/api/shipments?year=${year}&month=${month}`;

    try {
        const res = await fetch(apiUrl);
        const result = await res.json();
        if (result.success) {
            rawShipments = result.data || [];
            const handoffResponse = await fetch('/api/dispatch/handoffs?' + new URLSearchParams({ year, month }));
            const handoffs = await handoffResponse.json();
            if (handoffResponse.ok && handoffs.success) {
                const map = new Map(handoffs.data.map(item => [item.order_id, item]));
                for (const order of rawShipments) order._confirmedCrew = map.get(order.order_id) || null;
            } else {
                alert('โหลดข้อมูลรับช่วงไม่สำเร็จ กำลังแสดงเฉพาะข้อมูลเดิมที่ทำงานแล้ว');
            }
            processAndGroupData();
        } else {
            alert('โหลดข้อมูลล้มเหลว: ' + result.message);
        }
    } catch (e) {
        console.error(e);
    } finally {
        document.getElementById('loading-overlay').classList.add('hidden');
    }
}

function processAndGroupData() {
    const map = {};
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    let kpi = { today: 0, waiting: 0, progress: 0, urgent: 0, completed: 0 };

    const allByBooking = new Map();
    for (const row of rawShipments) {
        if (!allByBooking.has(row.booking_no)) allByBooking.set(row.booking_no, []);
        allByBooking.get(row.booking_no).push(row);
    }

    rawShipments.forEach(s => {
        const stage = getOrderStage(s);
        const runDateStr = s.run_date ? String(s.run_date).split('T')[0] : '';
        const isTodayJob = (runDateStr === todayStr);

        // หาก Scope เป็น Active ให้ตัดตู้ที่ "ปิดงานแล้ว" ออก (ยกเว้นงานของวันนี้)
        if (currentScope === 'active' && stage.key === 'completed' && !isTodayJob) {
            return;
        }

        const originVal = pickOrigin(s);
        const factoryVal = pickFactory(s);
        const destVal = pickDestination(s);

        if (!map[s.booking_no]) {
            map[s.booking_no] = {
                booking_no: s.booking_no,
                mode: s.mode,
                run_date: s.run_date,
                customer_name: s.customer_name,
                job_name: s.job_name || s.job_owner || '',
                origin: originVal,
                factory: factoryVal,
                destination: destVal,
                container_count: 0,
                physical_container_count: 0,
                orders: [],
                stageCount: { pickup: 0, delivery: 0, return: 0, waiting: 0, container: 0, completed: 0 },
                nextDeadline: null
            };
        } else {
            if (!map[s.booking_no].origin && originVal) map[s.booking_no].origin = originVal;
            if (!map[s.booking_no].factory && factoryVal) map[s.booking_no].factory = factoryVal;
            if (!map[s.booking_no].destination && destVal) map[s.booking_no].destination = destVal;
        }

        map[s.booking_no].orders.push(s);
        map[s.booking_no].container_count++;
        map[s.booking_no].stageCount[stage.key]++;

        if (isTodayJob) kpi.today++;
        if (stage.key === 'waiting') kpi.waiting++;
        else if (stage.key === 'completed') kpi.completed++;
        else kpi.progress++;

        const isUrgent = s.vgm_cutoff && (new Date(s.vgm_cutoff) - new Date() <= 24 * 60 * 60 * 1000);
        if (isUrgent && stage.key !== 'completed') kpi.urgent++;
    });

    groupedBookings = Object.values(map);

    groupedBookings.forEach(bk => {
        const allRows = allByBooking.get(bk.booking_no) || [];
        for (const r of allRows) {
            if (!bk.origin && pickOrigin(r)) bk.origin = pickOrigin(r);
            if (!bk.factory && pickFactory(r)) bk.factory = pickFactory(r);
            if (!bk.destination && pickDestination(r)) bk.destination = pickDestination(r);
        }
        const summary = tmsMonitorSummary(allRows);
        bk.container_count = summary.total;
        bk.physical_container_count = summary.containers;
        bk.stageCount = summary.counts;
        bk.nextDeadline = calculateNextDeadline(bk);
    });

    // อัปเดตตัวเลขทั้งการ์ดใหญ่และแถบย่อ
    ['today', 'waiting', 'progress', 'urgent', 'completed'].forEach(key => {
        document.getElementById(`kpi-${key}`).innerText = kpi[key];
        const miniEl = document.getElementById(`kpi-mini-${key}`);
        if (miniEl) miniEl.innerText = kpi[key];
    });

    groupedBookings.sort((a, b) => {
        if (a.nextDeadline.isOverdue !== b.nextDeadline.isOverdue) return a.nextDeadline.isOverdue ? -1 : 1;
        if (a.nextDeadline.isNear !== b.nextDeadline.isNear) return a.nextDeadline.isNear ? -1 : 1;
        const dateA = new Date(a.run_date || 0);
        const dateB = new Date(b.run_date || 0);
        return dateA - dateB;
    });

    renderTable();
}

function calculateNextDeadline(bk) {
    // หากบุคกิ้งนี้ปิดงานครบทุกเที่ยวแล้ว ไม่ต้องขึ้นเตือนสีแดงเลยกำหนด
    if (bk.container_count > 0 && bk.stageCount.completed === bk.container_count) {
        return {
            text: `<span class="text-emerald-600 font-bold text-[11px]"><i class="fa-solid fa-circle-check mr-1"></i>ปิดงานครบทุกเที่ยว</span>`,
            isOverdue: false,
            isNear: false
        };
    }

    const now = new Date();
    const deadlines = [];
    const add = (name, val) => {
        if (val && String(val).trim() !== '' && String(val).trim() !== 'null') {
            const parsed = new Date(val);
            if (!isNaN(parsed.getTime())) deadlines.push({ name, time: parsed });
        }
    };

    const ord = bk.orders[0];
    if (!ord) return { text: '<span class="text-slate-400 text-[11px]">- ไม่มีระบุ -</span>', isOverdue: false, isNear: false };

    if (bk.mode === 'EXPORT') {
        add('Load', ord.load_date);
        add('VGM Cutoff', ord.vgm_cutoff);
        add('Cutoff', ord.cutoff_time);
    } else if (bk.mode === 'IMPORT') {
        add('Unload', ord.unload_date);
        add('Demurrage', ord.demurrage);
        add('Return', ord.return_date);
    } else {
        add('Load', ord.load_date);
        add('Unload', ord.unload_date);
    }

    if (deadlines.length === 0) return { text: '<span class="text-slate-400 text-[11px]">- ไม่มีระบุ -</span>', isOverdue: false, isNear: false };

    deadlines.sort((a, b) => a.time - b.time);
    let next = deadlines.find(d => d.time > now);

    if (!next) {
        const last = deadlines[deadlines.length - 1];
        const timeStr = last.time.toLocaleString('th-TH', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
        return {
            text: `<i class="fa-solid fa-triangle-exclamation text-red-500 mr-1"></i><span class="text-red-600 font-bold text-[11px]">เลยกำหนด: ${escapeHtml(last.name)}</span><br><span class="text-[10px] text-red-500">${timeStr}</span>`,
            isOverdue: true,
            isNear: false
        };
    }

    const diffHours = (next.time - now) / (1000 * 60 * 60);
    const isNear = diffHours <= 24;
    const timeStr = next.time.toLocaleString('th-TH', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

    if (isNear) {
        return {
            text: `<i class="fa-regular fa-clock text-amber-500 mr-1"></i><span class="text-amber-700 font-bold text-[11px]">ใกล้ถึง: ${escapeHtml(next.name)}</span><br><span class="text-[10px] text-amber-600">${timeStr}</span>`,
            isOverdue: false,
            isNear: true
        };
    } else {
        return {
            text: `<i class="fa-regular fa-clock text-slate-400 mr-1"></i><span class="text-slate-700 text-[11px] font-medium">${escapeHtml(next.name)}</span><br><span class="text-[10px] text-slate-500">${timeStr}</span>`,
            isOverdue: false,
            isNear: false
        };
    }
}

function syncKpiActiveHighlight() {
    document.querySelectorAll('[data-kpi]').forEach(el => {
        const match = el.getAttribute('data-kpi') === activeKpi;
        el.classList.toggle('ring-2', match);
        el.classList.toggle('ring-offset-2', match);
        el.classList.toggle('ring-blue-500', match);
    });
    document.querySelectorAll('[data-kpi-mini]').forEach(el => {
        const match = el.getAttribute('data-kpi-mini') === activeKpi;
        el.classList.toggle('ring-2', match);
        el.classList.toggle('ring-blue-500', match);
    });
}

function setKpiFilter(type) {
    activeKpi = activeKpi === type ? null : type;
    syncKpiActiveHighlight();
    renderTable();
}

function clearFilters() {
    document.getElementById('filter-run-date').value = '';
    document.getElementById('filter-mode').value = '';
    document.getElementById('filter-customer').value = '';
    document.getElementById('filter-search').value = '';
    activeKpi = null;
    syncKpiActiveHighlight();

    if (currentScope !== 'active') setViewScope('active');
    else renderTable();
}

function updateFilterStatus() {
    const statusDiv = document.getElementById('filter-status-text');
    let txts = [];
    if (currentScope === 'active') txts.push('วันนี้ + งานค้าง');
    if (activeKpi) {
        const labels = { today: 'งานวิ่งวันนี้', waiting: 'รอจัดรถ', progress: 'กำลังดำเนินการ', urgent: 'ค้าง/เลยกำหนด', completed: 'เสร็จสิ้นแล้ว' };
        txts.push(labels[activeKpi]);
    }
    if (document.getElementById('filter-run-date').value) txts.push('กรองวันที่วิ่ง');
    if (document.getElementById('filter-mode').value) txts.push(document.getElementById('filter-mode').value);

    if (txts.length > 0) {
        statusDiv.innerHTML = `<i class="fa-solid fa-filter mr-1"></i>${txts.join(' · ')}`;
        statusDiv.classList.remove('hidden');
    } else {
        statusDiv.classList.add('hidden');
    }
}

function renderStageCell(count, activeBg, activeText, extraSubHtml = '') {
    if (!count || count <= 0) {
        return `<td class="py-2 px-2.5 text-center text-slate-300 text-xs font-normal">${extraSubHtml ? extraSubHtml : '-'}</td>`;
    }
    return `<td class="py-2 px-2.5 text-center ${activeBg} ${activeText} font-bold text-sm">${count}${extraSubHtml}</td>`;
}

function renderTable() {
    updateFilterStatus();
    const fDate = document.getElementById('filter-run-date').value;
    const fMode = document.getElementById('filter-mode').value;
    const fCust = document.getElementById('filter-customer').value.toLowerCase().trim();
    const fSearch = document.getElementById('filter-search').value.toLowerCase().trim();
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const firstDayOfMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;

    let html = '';
    const tbody = document.getElementById('monitor-tbody');
    visibleBookings = [];

    let totals = {
        bookings: 0,
        containers: 0,
        trips: 0,
        pickup: 0,
        delivery: 0,
        return: 0,
        completed: 0
    };

    groupedBookings.forEach((bk, idx) => {
        const runDateStr = bk.run_date ? String(bk.run_date).split('T')[0] : '';
        const isCompletedAll = (bk.container_count > 0 && bk.stageCount.completed === bk.container_count);

        if (fDate && runDateStr !== fDate) return;
        if (fMode && bk.mode !== fMode) return;
        if (fCust && (!bk.customer_name || !bk.customer_name.toLowerCase().includes(fCust))) return;

        if (activeKpi === 'today' && runDateStr !== todayStr) return;
        if (activeKpi === 'waiting' && bk.stageCount.waiting === 0) return;
        if (activeKpi === 'progress' && bk.container_count - bk.stageCount.waiting - bk.stageCount.completed <= 0) return;
        if (activeKpi === 'urgent' && !bk.nextDeadline.isOverdue && !bk.nextDeadline.isNear) return;
        if (activeKpi === 'completed' && !isCompletedAll) return;

        if (fSearch) {
            const matchHeader = [bk.booking_no, bk.job_name, bk.customer_name, bk.origin, bk.factory, bk.destination]
                .some(val => (val || '').toLowerCase().includes(fSearch));
            const matchOrder = bk.orders.some(o =>
                (o.order_id || '').toLowerCase().includes(fSearch) ||
                (o.container_1_no || '').toLowerCase().includes(fSearch) ||
                (o.container_2_no || '').toLowerCase().includes(fSearch) ||
                (o.leg1_plate || '').toLowerCase().includes(fSearch) ||
                (o.drop1_location || '').toLowerCase().includes(fSearch) ||
                (o.drop2_location || '').toLowerCase().includes(fSearch)
            );
            if (!matchHeader && !matchOrder) return;
        }

        visibleBookings.push({ idx, booking_no: bk.booking_no });

        // สะสมยอดรวมด้านบนคอลัมน์ตามรายการที่แสดงจริง
        totals.bookings++;
        totals.containers += Number(bk.physical_container_count || 0);
        totals.trips += Number(bk.container_count || 0);
        totals.pickup += Number(bk.stageCount.pickup || 0);
        totals.delivery += Number(bk.stageCount.delivery || 0);
        totals.return += Number(bk.stageCount.return || 0);
        totals.completed += Number(bk.stageCount.completed || 0);

        const dateDisplay = runDateStr ? runDateStr.split('-').reverse().join('/') : '-';
        const isTodayJob = (runDateStr === todayStr);
        const isOldPending = (!isCompletedAll && runDateStr < firstDayOfMonth && runDateStr !== '');
        const isExpanded = expandedBookings.has(bk.booking_no);

        const borderAlert = bk.nextDeadline.isOverdue
            ? 'border-l-4 border-l-red-500'
            : (bk.nextDeadline.isNear ? 'border-l-4 border-l-amber-400' : 'border-l-4 border-l-transparent');

        const modeColor = bk.mode === 'EXPORT'
            ? 'bg-amber-100 text-amber-800'
            : (bk.mode === 'IMPORT' ? 'bg-blue-100 text-blue-800' : 'bg-orange-100 text-orange-800');

        const manageUrl = `/booking-manage.html?select=${encodeURIComponent(bk.booking_no)}&month=${encodeURIComponent(String(bk.run_date || '').slice(0, 7))}`;

        // รายละเอียดรอจัดรถ / รอลงตู้ ในช่อง PICK UP (แสดงเฉพาะเมื่อมีตัวเลข > 0)
        let pickupSubParts = [];
        if (bk.stageCount.waiting > 0) pickupSubParts.push(`รอจัดรถ ${bk.stageCount.waiting}`);
        if (bk.stageCount.container > 0) pickupSubParts.push(`รอลงตู้ ${bk.stageCount.container}`);
        const pickupSubHtml = pickupSubParts.length > 0
            ? `<div class="font-normal text-[9px] text-blue-700 mt-0.5 leading-tight">${pickupSubParts.join(' · ')}</div>`
            : '';

        html += `
            <tr class="hover:bg-slate-50 transition-colors border-b border-slate-200 ${borderAlert} ${isTodayJob ? 'bg-blue-50/20' : 'bg-white'}">
                <td class="py-2 px-2.5 text-center">
                    <button type="button" id="btn-row-${idx}" data-bk="${escapeHtml(bk.booking_no)}" onclick="toggleChild(${idx})" class="${isExpanded ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-600'} hover:bg-slate-200 w-7 h-7 rounded-full transition-colors focus:outline-none shadow-sm">
                        <i class="fa-solid ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}"></i>
                    </button>
                </td>
                <td class="py-2 px-3">
                    <div class="flex items-center gap-1.5">
                        <span class="font-bold text-slate-800 text-xs">${escapeHtml(bk.booking_no)}</span>
                        <a href="${manageUrl}" class="text-blue-600 hover:text-blue-800 text-[11px]" title="ไปหน้าจัดรถของ Booking นี้">
                            <i class="fa-solid fa-up-right-from-square"></i>
                        </a>
                    </div>
                    <span class="text-[9px] font-bold px-1.5 py-0.5 rounded ${modeColor} mt-1 inline-block">${escapeHtml(bk.mode || '-')}</span>
                </td>
                <td class="py-2 px-3 text-[11px] font-semibold text-slate-600">
                    ${dateDisplay}
                    ${isTodayJob ? '<br><span class="text-[9px] font-bold bg-blue-100 text-blue-700 px-1.5 py-0.2 rounded inline-block mt-0.5">วันนี้</span>' : ''}
                    ${isOldPending ? '<br><span class="text-[9px] font-bold bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded border border-rose-200 inline-block mt-0.5"><i class="fa-solid fa-triangle-exclamation"></i> ค้างข้ามเดือน</span>' : ''}
                </td>
                <td class="py-2 px-3">
                    <div class="font-bold text-slate-800 text-[11px] truncate w-40" title="${escapeHtml(bk.customer_name || '-')}">${escapeHtml(bk.customer_name || '-')}</div>
                    <div class="text-[10px] text-slate-500 truncate w-40" title="${escapeHtml(bk.job_name || '-')}">${escapeHtml(bk.job_name || '-')}</div>
                </td>
                <td class="py-2 px-3 text-center text-xs">
                    <div class="font-bold text-slate-800">${bk.physical_container_count} ตู้ <span class="text-slate-400 font-normal">/</span> <span class="text-blue-700">${bk.container_count} เที่ยว</span></div>
                    ${bk.orders.length !== bk.container_count ? `<div class="text-[9px] text-amber-700 mt-0.5">แสดงค้าง ${bk.orders.length} เที่ยว</div>` : ''}
                </td>
                <td class="py-2 px-3 text-[10px]">
                    <div class="flex flex-wrap items-center gap-1 leading-tight">
                        <span class="inline-flex items-center gap-1 bg-blue-50 text-blue-800 px-1.5 py-0.5 rounded border border-blue-200 max-w-[125px]" title="PICK UP: ${escapeHtml(bk.origin || 'ยังไม่ระบุ')}">
                            <b class="text-[9px] text-blue-600 shrink-0">รับตู้:</b>
                            <span class="truncate font-medium">${escapeHtml(bk.origin || '-')}</span>
                        </span>
                        <i class="fa-solid fa-arrow-right text-slate-300 text-[8px]"></i>
                        <span class="inline-flex items-center gap-1 bg-amber-50 text-amber-900 px-1.5 py-0.5 rounded border border-amber-200 max-w-[135px]" title="DELIVERY: ${escapeHtml(bk.factory || 'ยังไม่ระบุ')}">
                            <b class="text-[9px] text-amber-700 shrink-0">บรรจุ:</b>
                            <span class="truncate font-medium">${escapeHtml(bk.factory || '-')}</span>
                        </span>
                        <i class="fa-solid fa-arrow-right text-slate-300 text-[8px]"></i>
                        <span class="inline-flex items-center gap-1 bg-purple-50 text-purple-800 px-1.5 py-0.5 rounded border border-purple-200 max-w-[125px]" title="RETURN: ${escapeHtml(bk.destination || 'ยังไม่ระบุ')}">
                            <b class="text-[9px] text-purple-600 shrink-0">คืนตู้:</b>
                            <span class="truncate font-medium">${escapeHtml(bk.destination || '-')}</span>
                        </span>
                    </div>
                </td>
                ${renderStageCell(bk.stageCount.pickup, 'bg-blue-50/80', 'text-blue-800', pickupSubHtml)}
                ${renderStageCell(bk.stageCount.delivery, 'bg-amber-50/80', 'text-amber-800')}
                ${renderStageCell(bk.stageCount.return, 'bg-purple-50/80', 'text-purple-800')}
                ${renderStageCell(bk.stageCount.completed, 'bg-emerald-50/80', 'text-emerald-800')}
                <td class="py-2 px-3 leading-tight">${bk.nextDeadline.text}</td>
            </tr>
        `;

        // Sub-Table รายการตู้ย่อย
        html += `<tr id="child-row-${idx}" class="${isExpanded ? '' : 'hidden'} sub-table-row bg-slate-50/80"><td colspan="11" class="p-3.5 border-b border-slate-200">`;
        html += `<div class="bg-white rounded-lg border border-slate-300 shadow-sm overflow-hidden">
                    <table class="w-full text-left">
                        <thead class="bg-slate-200/60">
                            <tr>
                                <th class="py-1.5 px-3 text-[10px] font-bold text-slate-600 border-b">Order ID</th>
                                <th class="py-1.5 px-3 text-[10px] font-bold text-slate-600 border-b">เบอร์ตู้ / ขนาด / ซีล</th>
                                <th class="py-1.5 px-3 text-[10px] font-bold text-slate-600 border-b">รถรับช่วงล่าสุด</th>
                                <th class="py-1.5 px-3 text-[10px] font-bold text-slate-600 border-b">คนขับรับช่วงล่าสุด</th>
                                <th class="py-1.5 px-3 text-[10px] font-bold text-slate-600 border-b">สถานีปัจจุบัน (สถานที่ลาน)</th>
                                <th class="py-1.5 px-3 text-[10px] font-bold text-slate-600 border-b text-center">จัดการ</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">`;

        bk.orders.forEach(o => {
            const stage = getOrderStage(o);
            const crew = monitorAssignedCrew(o);
            const locInfo = getCurrentStageLocation(o, stage, bk);
            const listUrl = `/booking-list.html?select=${encodeURIComponent(bk.booking_no)}&month=${encodeURIComponent(String(bk.run_date || '').slice(0, 7))}`;
            const containersText = [o.container_1_no, o.container_2_no].filter(Boolean).map(c => escapeHtml(c)).join(' / ');
            const sizeBadge = o.container_size ? `<span class="ml-1 bg-slate-100 text-slate-600 border border-slate-200 px-1 py-0.2 rounded text-[9px] font-semibold">${escapeHtml(o.container_size)}</span>` : '';
            const sealsText = [o.seal_1_no, o.seal_2_no].filter(Boolean).map(s => escapeHtml(s)).join(' / ') || '-';

            html += `
                <tr class="hover:bg-slate-50">
                    <td class="py-2 px-3 font-mono text-[10px] text-slate-500">${escapeHtml(o.order_id)}</td>
                    <td class="py-2 px-3 text-[11px] font-bold text-slate-700">
                        ${containersText ? `<a class="text-blue-700 underline" href="${listUrl}">${containersText}</a>` : '<span class="text-slate-300 font-normal">ยังไม่ลงเบอร์ตู้</span>'}
                        ${sizeBadge}
                        <br><span class="text-[9px] text-slate-400 font-normal">ซีล: ${sealsText}</span>
                    </td>
                    <td class="py-2 px-3 text-[11px] font-bold text-blue-800">${monitorCrewText(crew.plate) || '<span class="text-slate-300">-</span>'}</td>
                    <td class="py-2 px-3 text-[11px] text-slate-600">${monitorCrewText(crew.driver) || '<span class="text-slate-300">-</span>'}<br><small class="text-slate-400">${monitorCrewText(crew.label)}</small></td>
                    <td class="py-2 px-3">
                        <div class="inline-flex items-center gap-1.5 bg-slate-100 text-slate-800 border border-slate-300 px-2 py-0.5 rounded text-[11px] font-bold" title="${escapeHtml(stage.label)} — ${escapeHtml(locInfo.yard)}">
                            <i class="fa-solid fa-location-dot text-rose-600 text-[10px]"></i>
                            <span>${escapeHtml(locInfo.yard)}</span>
                        </div>
                        <div class="text-[9px] text-slate-500 mt-0.5">
                            <span class="font-semibold text-slate-600">${escapeHtml(locInfo.prefix)}</span> · สถานี: <span class="font-semibold">${escapeHtml(stage.label)}</span>
                        </div>
                    </td>
                    <td class="py-2 px-3 text-center">
                        <a href="${manageUrl}" class="bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white px-2.5 py-1 rounded text-[10px] font-bold transition-colors border border-blue-200 inline-block shadow-sm">
                            <i class="fa-solid fa-truck-arrow-right"></i> จัดรถ
                        </a>
                    </td>
                </tr>
            `;
        });

        html += `       </tbody>
                    </table>
                </div></td></tr>`;
    });

    if (visibleBookings.length === 0) {
        html = `<tr><td colspan="11" class="text-center py-10 text-slate-500 font-medium"><i class="fa-solid fa-box-open text-3xl mb-3 block text-slate-300"></i>ไม่มีงานวิ่งของวันนี้ หรือไม่มีงานค้างตามเงื่อนไขที่กรอง</td></tr>`;
    }

    tbody.innerHTML = html;

    // อัปเดตตัวเลขสรุปด้านบนตารางและหัวคอลัมน์ทั้งหมด
    document.getElementById('sum-bookings').innerText = totals.bookings;
    document.getElementById('sum-containers').innerText = totals.containers;
    document.getElementById('sum-trips').innerText = totals.trips;

    document.getElementById('th-bookings').innerText = `${totals.bookings} Booking`;
    document.getElementById('th-bk-cnt').innerText = `${totals.bookings} บุค / ${totals.containers} ตู้`;
    document.getElementById('th-trips').innerText = `(${totals.trips} เที่ยววิ่ง)`;
    document.getElementById('th-pickup').innerText = `${totals.pickup} เที่ยว`;
    document.getElementById('th-delivery').innerText = `${totals.delivery} เที่ยว`;
    document.getElementById('th-return').innerText = `${totals.return} เที่ยว`;
    document.getElementById('th-completed').innerText = `${totals.completed} เที่ยว`;

    updateExpandAllBtnLabel();
}

function toggleChild(idx) {
    const el = document.getElementById(`child-row-${idx}`);
    const btn = document.getElementById(`btn-row-${idx}`);
    if (!el || !btn) return;

    const bookingNo = btn.getAttribute('data-bk');
    const icon = btn.querySelector('i');

    if (el.classList.contains('hidden')) {
        el.classList.remove('hidden');
        icon.classList.replace('fa-chevron-down', 'fa-chevron-up');
        btn.classList.remove('bg-slate-100', 'text-slate-600');
        btn.classList.add('bg-blue-100', 'text-blue-600');
        if (bookingNo) expandedBookings.add(bookingNo);
    } else {
        el.classList.add('hidden');
        icon.classList.replace('fa-chevron-up', 'fa-chevron-down');
        btn.classList.remove('bg-blue-100', 'text-blue-600');
        btn.classList.add('bg-slate-100', 'text-slate-600');
        if (bookingNo) expandedBookings.delete(bookingNo);
    }
    updateExpandAllBtnLabel();
}

function toggleAllBookings() {
    if (visibleBookings.length === 0) return;
    const allExpanded = visibleBookings.every(item => expandedBookings.has(item.booking_no));

    visibleBookings.forEach(({ idx, booking_no }) => {
        const el = document.getElementById(`child-row-${idx}`);
        const btn = document.getElementById(`btn-row-${idx}`);
        if (!el || !btn) return;
        const icon = btn.querySelector('i');

        if (allExpanded) {
            el.classList.add('hidden');
            icon.classList.replace('fa-chevron-up', 'fa-chevron-down');
            btn.classList.remove('bg-blue-100', 'text-blue-600');
            btn.classList.add('bg-slate-100', 'text-slate-600');
            expandedBookings.delete(booking_no);
        } else {
            el.classList.remove('hidden');
            icon.classList.replace('fa-chevron-down', 'fa-chevron-up');
            btn.classList.remove('bg-slate-100', 'text-slate-600');
            btn.classList.add('bg-blue-100', 'text-blue-600');
            expandedBookings.add(booking_no);
        }
    });
    updateExpandAllBtnLabel();
}

function updateExpandAllBtnLabel() {
    const btn = document.getElementById('btn-expand-all');
    if (!btn) return;
    const allExpanded = visibleBookings.length > 0 && visibleBookings.every(item => expandedBookings.has(item.booking_no));
    btn.innerHTML = allExpanded
        ? '<i class="fa-solid fa-angles-up mr-1"></i>พับเก็บตู้ทั้งหมด'
        : '<i class="fa-solid fa-angles-down mr-1"></i>กางดูตู้ทั้งหมด';
}
