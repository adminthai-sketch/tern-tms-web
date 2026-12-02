let hotDetailInstance = null;
let allRawShipments = [];       
let filteredShipments = [];     

window.addEventListener('DOMContentLoaded', async () => {
    const savedUser = localStorage.getItem('tms_user');
    if (savedUser) {
        const u = JSON.parse(savedUser);
        document.getElementById('user-fullname').innerText = u.fullName || u.username || 'Admin';
    }

    const urlParams = new URLSearchParams(window.location.search);
    const initialBooking = urlParams.get('booking') || localStorage.getItem('billing_active_booking');
    const urlMonth = urlParams.get('month');

    if (urlMonth) {
        document.getElementById('filter-month').value = urlMonth;
    } else {
        const today = new Date();
        document.getElementById('filter-month').value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    }

    await loadDetailData();

    if (initialBooking) {
        document.getElementById('select-booking-no').value = initialBooking;
        handleCrossFilterDetail();
    }
    const section = urlParams.get('section');
    if (section === 'revenue') document.getElementById('billing-revenue-panel').open = true;
    if (section === 'costs') document.getElementById('billing-cost-section').scrollIntoView({ block: 'start' });
});

// ดึงข้อมูลสดใหม่
window.loadDetailData = async function() {
    const [year, month] = document.getElementById('filter-month').value.split('-');
    const overlay = document.getElementById('detail-loading-overlay');
    if (overlay) overlay.classList.remove('hidden');

    try {
        const res = await fetch(`/api/billing/shipments?year=${year}&month=${month}&_t=${Date.now()}`);
        const result = await res.json();
        if (!res.ok || !result.success || !Array.isArray(result.data)) throw new Error(result.message || 'โหลดข้อมูลวางบิลไม่สำเร็จ กรุณาลองใหม่');
        
        if (result.success && result.data) {
            allRawShipments = result.data.filter(i => i.order_id).map(item => {
                if (item.iv_no && String(item.iv_no).toLowerCase() === 'null') item.iv_no = '';
                if (item.ar_no && String(item.ar_no).toLowerCase() === 'null') item.ar_no = '';
                
                const hasRealIv = (item.iv_no && String(item.iv_no).trim() !== '');
                item._selected = hasRealIv; 
                return item;
            });
            updateDetailFilterDropdowns();
            handleCrossFilterDetail();
        } else {
            allRawShipments = [];
            initDetailGrid([]);
        }
    } catch(e) { 
        alert('❌ โหลดข้อมูลวางบิลไม่สำเร็จ: ' + e.message);
        initDetailGrid([]);
    } finally { 
        if (overlay) overlay.classList.add('hidden'); 
    }
};

window.handleCrossFilterDetail = function() {
    refreshBillingRevenueOrders();
    updateDetailFilterDropdowns();
    applyDetailFilter();
};

function refreshBillingRevenueOrders() {
    const select = document.getElementById('billing-revenue-order');
    if (!select) return;
    const booking = document.getElementById('select-booking-no').value.trim();
    const previous = select.value;
    select.replaceChildren(new Option('เลือกเที่ยว', ''));
    for (const row of allRawShipments) {
        if (!booking || row.booking_no !== booking) continue;
        if (!['รอวางบิล', 'ปิดงาน', 'คืนตู้แล้ว'].includes(row.overall_status)) continue;
        if ((row.iv_no && row.iv_no !== 'รอออก IV') || row.ar_no) continue;
        select.add(new Option([row.order_id, row.container_1_no].filter(Boolean).join(' · '), row.order_id));
    }
    if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
    selectBillingRevenueOrder();
}

window.selectBillingRevenueOrder = function() {
    const select = document.getElementById('billing-revenue-order');
    const row = allRawShipments.find(item => item.order_id === select.value);
    document.getElementById('billing-revenue-rows').replaceChildren();
    document.getElementById('billing-revenue-actions').hidden = !row;
    document.getElementById('billing-revenue-message').textContent = row ? '' :
        (select.options.length > 1 ? 'เลือกเที่ยวเพื่อดูหรือแก้ไขรายการ' : 'เลือก Booking ที่มีเที่ยวจบงานและยังไม่มีเลข IV/AR');
    if (Array.isArray(row?.additional_revenue)) row.additional_revenue.forEach(addBillingRevenueRow);
    updateBillingRevenueTotal();
};

window.addBillingRevenueRow = function(item = {}) {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-2 gap-2 sm:grid-cols-[1fr_9rem_1fr_auto]';
    for (const [field, label, placeholder] of [
        ['type', 'ประเภทรายได้', 'เช่น ค่า OT หรือค่ารอ'],
        ['amount', 'จำนวนเงิน', 'บาท'],
        ['note', 'หมายเหตุ', 'รายละเอียด (ถ้ามี)']
    ]) {
        const input = document.createElement('input');
        input.name = field;
        input.value = item?.[field] ?? '';
        input.placeholder = placeholder;
        input.setAttribute('aria-label', label);
        input.className = 'min-w-0 rounded border px-2 py-1.5 text-sm';
        if (field === 'amount') {
            input.type = 'number'; input.step = '0.01'; input.min = '0.01'; input.max = '99999999';
            input.oninput = updateBillingRevenueTotal;
        } else input.maxLength = field === 'type' ? 100 : 500;
        input.required = field !== 'note';
        row.append(input);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'ลบ';
    remove.onclick = () => { row.remove(); updateBillingRevenueTotal(); };
    row.append(remove);
    document.getElementById('billing-revenue-rows').append(row);
    updateBillingRevenueTotal();
};

function updateBillingRevenueTotal() {
    const cents = Array.from(document.querySelectorAll('#billing-revenue-rows input[name="amount"]'))
        .reduce((sum, input) => sum + Math.round((Number(input.value) || 0) * 100), 0);
    document.getElementById('billing-revenue-total').textContent = 'รวม ' +
        (cents / 100).toLocaleString('th-TH', { style: 'currency', currency: 'THB' });
}

window.saveBillingRevenue = async function(button) {
    const order = allRawShipments.find(item => item.order_id === document.getElementById('billing-revenue-order').value);
    if (!order) return;
    for (const input of document.querySelectorAll('#billing-revenue-rows input')) if (!input.reportValidity()) return;
    const items = Array.from(document.getElementById('billing-revenue-rows').children, row => ({
        type: row.querySelector('[name="type"]').value.trim(),
        amount: Number(row.querySelector('[name="amount"]').value),
        note: row.querySelector('[name="note"]').value.trim()
    }));
    const message = document.getElementById('billing-revenue-message');
    button.disabled = true;
    try {
        const response = await fetch('/api/billing/additional-revenue', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ order_id: order.order_id, booking_no: order.booking_no, items })
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || 'บันทึกไม่สำเร็จ');
        order.additional_revenue = items;
        message.textContent = 'บันทึกรายได้ของ ' + order.order_id + ' แล้ว';
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
};

function updateDetailFilterDropdowns() {
    const dVal = (document.getElementById('filter-run-date')?.value || '').trim();
    const cVal = (document.getElementById('filter-customer')?.value || '').trim();
    const bVal = (document.getElementById('select-booking-no')?.value || '').trim();

    const dates = new Set(), custs = new Set(), books = new Set();

    allRawShipments.forEach(item => {
        const iD = item.run_date ? String(item.run_date).split('T')[0] : '';
        const iC = item.customer_name ? String(item.customer_name).trim() : '';
        const iB = item.booking_no ? String(item.booking_no).trim() : '';

        if ((!cVal || iC === cVal) && (!bVal || iB === bVal) && iD) dates.add(iD);
        if ((!dVal || iD === dVal) && (!bVal || iB === bVal) && iC && iC !== '-') custs.add(iC);
        if ((!dVal || iD === dVal) && (!cVal || iC === cVal) && iB) books.add(iB);
    });

    const dlDate = document.getElementById('dl-run-date');
    const dlCust = document.getElementById('dl-customer');
    const dlBook = document.getElementById('dl-booking-no');

    if (dlDate) { dlDate.innerHTML = ''; Array.from(dates).sort().forEach(v => dlDate.innerHTML += `<option value="${v}">`); }
    if (dlCust) { dlCust.innerHTML = ''; Array.from(custs).sort().forEach(v => dlCust.innerHTML += `<option value="${v}">`); }
    if (dlBook) { dlBook.innerHTML = ''; Array.from(books).sort().forEach(v => dlBook.innerHTML += `<option value="${v}">`); }
}

function applyDetailFilter() {
    const d = document.getElementById('filter-run-date')?.value || '';
    const c = document.getElementById('filter-customer')?.value || '';
    const b = document.getElementById('select-booking-no')?.value || '';

    if (b) {
        localStorage.setItem('billing_active_booking', b);
        window.history.replaceState(null, '', `?booking=${encodeURIComponent(b)}`);
    }

    filteredShipments = allRawShipments.filter(item => {
        const iD = item.run_date ? String(item.run_date).split('T')[0] : '';
        const iC = item.customer_name ? String(item.customer_name).trim() : '';
        const iB = item.booking_no ? String(item.booking_no).trim() : '';
        return (!d || iD === d) && (!c || iC === c) && (!b || iB === b);
    });

    initDetailGrid(filteredShipments);
    calculateDetailSummary();
}

window.clearDetailFilters = function() {
    ['filter-run-date', 'filter-customer', 'select-booking-no'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    localStorage.removeItem('billing_active_booking');
    window.history.replaceState(null, '', window.location.pathname);
    updateDetailFilterDropdowns();
    applyDetailFilter();
};

window.toggleSelectAll = function(isChecked) {
    if (!hotDetailInstance) return;
    const data = hotDetailInstance.getSourceData();
    data.forEach(r => r._selected = isChecked);
    hotDetailInstance.render();
    calculateDetailSummary();
};

window.calculateDetailSummary = function() {
    if (!hotDetailInstance) return;
    let selectedCount = 0;
    let sumTrip = 0;
    let sumOther = 0;

    hotDetailInstance.getSourceData().forEach(row => {
        if (row._selected === true || row._selected === 'true' || row._selected == 1) { 
            selectedCount += 1; 
            sumTrip += (Number(row.trip_fee) || 0);
            sumOther += (Number(row.port_pass_fee) || 0) + 
                        (Number(row.deposit_fee) || 0) + 
                        (Number(row.lift_fee) || 0) + 
                        (Number(row.shore_fee) || 0) +
                        (Number(row.other_expense) || 0);
        }
    });

    const grandTotal = sumTrip + sumOther;

    const elBadge = document.getElementById('selected-containers-badge');
    if (elBadge) elBadge.innerText = `เลือกอยู่ ${selectedCount} ตู้`;

    const elQty = document.getElementById('sum-qty');
    if (elQty) elQty.innerText = selectedCount.toLocaleString();

    const elTrip = document.getElementById('sum-trip-fee');
    if (elTrip) elTrip.innerText = sumTrip.toLocaleString('en-US', {minimumFractionDigits: 2});

    const elOther = document.getElementById('sum-other-fee');
    if (elOther) elOther.innerText = sumOther.toLocaleString('en-US', {minimumFractionDigits: 2});

    const elGrand = document.getElementById('sum-grand-total');
    if (elGrand) elGrand.innerText = grandTotal.toLocaleString('en-US', {minimumFractionDigits: 2});
};

function initDetailGrid(data) {
    const container = document.getElementById('detail-grid-container');
    if (!container) return;
    if (hotDetailInstance) hotDetailInstance.destroy();

    const ivRenderer = function(instance, td, row, col, prop, value) {
        Handsontable.renderers.TextRenderer.apply(this, arguments);
        td.style.fontWeight = 'bold';
        td.style.textAlign = 'center';
        td.style.verticalAlign = 'middle';
        
        const valStr = value !== null && value !== undefined ? String(value).trim() : '';
        
        if (valStr !== '' && valStr.toLowerCase() !== 'null' && valStr !== 'รอออก IV') {
            td.style.backgroundColor = '#ecfdf5';
            td.style.color = '#065f46';
            td.innerText = valStr;
        } else {
            td.style.backgroundColor = '#fff1f2';
            td.style.color = '#be123c';
            td.innerText = 'รอออก IV';
        }
    };

    const arRenderer = function(instance, td, row, col, prop, value) {
        Handsontable.renderers.TextRenderer.apply(this, arguments);
        td.style.fontWeight = 'bold';
        td.style.textAlign = 'center';
        td.style.verticalAlign = 'middle';
        const valStr = value !== null && value !== undefined ? String(value).trim() : '';
        if (valStr !== '' && valStr.toLowerCase() !== 'null') {
            td.style.color = '#b91c1c';
            td.innerText = valStr;
        } else {
            td.innerText = '';
        }
    };

    hotDetailInstance = new Handsontable(container, {
        data: data.length > 0 ? data : [{}],
        wordWrap: false, autoRowSize: false, rowHeights: 30, fixedColumnsLeft: 2,
        colHeaders: [
            'เลือก', 'Order ID', 'Booking', 'วันที่วิ่ง', 'เบอร์ตู้', 'ขนาด', 'ทะเบียน', 
            'เลขที่ IV (Invoice)', 'เลขที่ AR', 'ค่าบรรทุก (บาท)', 
            'ค่าผ่านท่า', 'ค่าฝากตู้', 'ค่ายกตู้', 'ค่าชอร์', 'น้ำหนัก (กก.)', 'หมายเหตุ'
        ],
        columns: [
            { data: '_selected', type: 'checkbox', className: 'htCenter htMiddle bg-slate-50' },
            { data: 'order_id', readOnly: true, className: 'htCenter htMiddle font-bold bg-slate-50 text-slate-400' },
            { data: 'booking_no', readOnly: true, className: 'htCenter htMiddle font-bold text-purple-700 bg-slate-50' },
            { data: 'run_date', readOnly: true, className: 'htCenter htMiddle bg-slate-50', renderer: (i,td,r,c,p,v) => { td.innerHTML = v ? String(v).split('T')[0] : ''; } },
            { data: 'container_1_no', readOnly: true, className: 'htCenter htMiddle font-bold text-blue-600 bg-slate-50' },
            { data: 'container_size', readOnly: true, className: 'htCenter htMiddle bg-slate-50' },
            { data: 'leg1_plate', readOnly: true, className: 'htCenter htMiddle bg-slate-50' },
            { data: 'iv_no', type: 'text', renderer: ivRenderer },
            { data: 'ar_no', type: 'text', renderer: arRenderer, className: 'uppercase bg-white' },
            { data: 'trip_fee', type: 'numeric', numericFormat: { pattern: '0,0.00' }, readOnly: true, className: 'htRight htMiddle font-bold text-emerald-700 bg-emerald-50' },
            { data: 'port_pass_fee', type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'htRight htMiddle' },
            { data: 'deposit_fee', type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'htRight htMiddle' },
            { data: 'lift_fee', type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'htRight htMiddle' },
            { data: 'shore_fee', type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'htRight htMiddle' },
            { data: 'gross_weight', type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'htRight htMiddle' },
            { data: 'billing_remark', type: 'text', className: 'htLeft htMiddle' }
        ],
        colWidths: [45, 110, 120, 85, 105, 50, 80, 130, 110, 100, 75, 75, 75, 75, 80, 120],
        rowHeaders: true, width: '100%', height: '100%', stretchH: 'all', manualColumnResize: true, licenseKey: 'non-commercial-and-evaluation',
        afterChange: function(changes, src) {
            if (src !== 'loadData' && changes) {
                let needRender = false;
                changes.forEach(([row, prop, oldVal, newVal]) => {
                    if (prop !== '_selected' && oldVal !== newVal) {
                        const rowData = hotDetailInstance.getSourceDataAtRow(row);
                        if (rowData._selected !== true) {
                            rowData._selected = true;
                            needRender = true;
                        }
                    }
                });
                if (needRender) hotDetailInstance.render();
                calculateDetailSummary();
            }
        }
    });
}

// ปุ่มบันทึกแบบคลีน: บันทึกทุกตารางโดยไม่สนใจกล่องด้านบน
window.saveDetailBillingChanges = async function() {
    if (!hotDetailInstance) {
        alert('⚠️ ไม่พบข้อมูลตารางตู้');
        return;
    }

    const sourceData = hotDetailInstance.getSourceData() || [];
    const rowsToSave = sourceData.filter(r => r.order_id);

    if (rowsToSave.length === 0) {
        alert('⚠️ ไม่พบข้อมูลสำหรับบันทึกครับ');
        return;
    }

    rowsToSave.forEach(row => {
        if (row.iv_no !== undefined && row.iv_no !== null) {
            row.iv_no = String(row.iv_no).trim();
            if (row.iv_no === '' || row.iv_no === 'รอออก IV' || row.iv_no.toLowerCase() === 'null') {
                row.iv_no = null;
            }
        } else {
            row.iv_no = null;
        }

        if (row.ar_no !== undefined && row.ar_no !== null) {
            row.ar_no = String(row.ar_no).trim();
            if (row.ar_no === '' || row.ar_no.toLowerCase() === 'null') row.ar_no = null;
        } else {
            row.ar_no = null;
        }
    });

    const overlay = document.getElementById('detail-loading-overlay');
    if (overlay) overlay.classList.remove('hidden');

    try {
        const res = await fetch('/api/billing/shipments', { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify({ data: rowsToSave }) 
        });
        const result = await res.json();
        if (res.ok && result.success) {
            alert(`✅ บันทึกข้อมูลตารางเรียบร้อย!`);
            await loadDetailData(); 
        } else {
            alert('❌ บันทึกล้มเหลว: ' + (result.message || 'Server error'));
        }
    } catch (err) {
        alert('❌ ติดต่อเซิร์ฟเวอร์ไม่ได้: ' + err.message);
    } finally {
        if (overlay) overlay.classList.add('hidden');
    }
};

let currentUnbilledData = [];

function selectedBookingCustomerId() {
    const bookingNo = document.getElementById('select-booking-no').value.trim();
    const booking = allRawShipments.find(row => row.booking_no === bookingNo);
    return booking?.customer_id ?? null;
}

window.openUnbilledModal = async function() {
    const activeCustId = selectedBookingCustomerId();
    if (!activeCustId) { 
        alert("⚠️ ไม่พบข้อมูลลูกค้า โปรดเลือก Booking หลักด้านบนก่อน เพื่อให้ระบบรู้ว่าต้องดึงตู้ตกค้างของใคร"); 
        return; 
    }
    
    document.getElementById('modal-filter-booking').value = '';
    document.getElementById('modal-filter-date').value = '';
    document.getElementById('unbilled-modal').classList.remove('hidden');
    document.getElementById('unbilled-tbody').innerHTML = '<tr><td colspan="7" class="text-center py-5 text-slate-500">กำลังค้นหา...</td></tr>';
    
    await fetchUnbilledContainers(activeCustId);
};

window.closeUnbilledModal = function() { document.getElementById('unbilled-modal').classList.add('hidden'); };

window.fetchUnbilledContainers = async function(custId) {
    custId = selectedBookingCustomerId();
    currentUnbilledData = [];
    if(!custId) return;

    try {
        const res = await fetch(`/api/billing/unbilled-containers?customer_id=${encodeURIComponent(custId)}&_t=${Date.now()}`);
        const result = await res.json();
        if (!res.ok || !result.success) throw new Error(result.message || 'โหลดงานค้างไม่สำเร็จ');
        if (result.success) {
            const existingIds = hotDetailInstance.getSourceData().map(r => r.order_id);
            currentUnbilledData = result.data.filter(d => String(d.customer_id) === String(custId) && !existingIds.includes(d.order_id));
            filterUnbilledTable();
        }
    } catch(e) {
        currentUnbilledData = [];
        filterUnbilledTable();
        alert('❌ ' + e.message);
    }
};

window.filterUnbilledTable = function() {
    const b = document.getElementById('modal-filter-booking').value.toLowerCase().trim();
    const d = document.getElementById('modal-filter-date').value;

    const filtered = currentUnbilledData.filter(i => {
        const matchBk = !b || (i.booking_no && i.booking_no.toLowerCase().includes(b));
        const matchDt = !d || (i.run_date && i.run_date.split('T')[0] === d);
        return matchBk && matchDt;
    });

    renderUnbilledTable(filtered);
};

function renderUnbilledTable(data) {
    const tbody = document.getElementById('unbilled-tbody'); 
    tbody.innerHTML = '';
    if (data.length === 0) { 
        tbody.innerHTML = `<tr><td colspan="7" class="p-4 text-center text-slate-400">ไม่มีตู้ตกค้างของลูกค้ารายนี้</td></tr>`; 
        return; 
    }

    data.forEach((row, idx) => {
        const tripFee = (Number(row.trip_fee) || 0).toLocaleString('en-US', {minimumFractionDigits: 2});
        const dateStr = row.run_date ? row.run_date.split('T')[0] : '';
        tbody.innerHTML += `
            <tr class="hover:bg-amber-50 cursor-pointer" onclick="document.getElementById('cb-ub-${idx}').click()">
                <td class="p-2 text-center border-r"><input type="checkbox" id="cb-ub-${idx}" value="${row.order_id}" class="unbilled-cb w-4 h-4 text-amber-500 rounded" onclick="event.stopPropagation(); updateUnbilledCount()"></td>
                <td class="p-2 border-r font-bold text-purple-700">${row.booking_no}</td>
                <td class="p-2 border-r text-slate-500">${dateStr}</td>
                <td class="p-2 border-r font-bold text-blue-600">${row.container_1_no || row.container_2_no || '-'}</td>
                <td class="p-2 border-r font-bold text-slate-600">${row.leg1_plate || '-'}</td>
                <td class="p-2 border-r text-slate-500 text-[10px]">${row.origin || ''} ➔ ${row.destination || ''}</td>
                <td class="p-2 text-right font-bold text-emerald-600">${tripFee}</td>
            </tr>`;
    });
    updateUnbilledCount();
}

window.toggleSelectAllUnbilled = function(masterCb) {
    document.querySelectorAll('.unbilled-cb').forEach(cb => cb.checked = masterCb.checked);
    updateUnbilledCount();
};

window.updateUnbilledCount = function() {
    const count = document.querySelectorAll('.unbilled-cb:checked').length;
    document.getElementById('unbilled-selected-count').innerText = `เลือกไว้ ${count} รายการ`;
};

window.appendSelectedUnbilled = function() {
    const selectedCbs = document.querySelectorAll('.unbilled-cb:checked');
    if (selectedCbs.length === 0) { alert("⚠️ กรุณาติ๊กเลือกตู้อย่างน้อย 1 รายการ"); return; }

    const selectedIds = Array.from(selectedCbs).map(cb => String(cb.value));
    const itemsToAdd = currentUnbilledData.filter(i => selectedIds.includes(String(i.order_id)) && String(i.customer_id) === String(selectedBookingCustomerId()));

    const existingData = hotDetailInstance.getSourceData();
    itemsToAdd.forEach(item => { 
        item._selected = true; 
        existingData.push(item); 
    });

    hotDetailInstance.loadData(existingData); 
    calculateDetailSummary(); 
    closeUnbilledModal();
    alert(`✅ ดึงตู้ข้าม Booking เข้ามา ${itemsToAdd.length} รายการแล้ว!`);
};
