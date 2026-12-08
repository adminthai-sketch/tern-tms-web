let hotIvInstance = null;
let allIvData = [];

window.addEventListener('DOMContentLoaded', async () => {
    const savedUser = localStorage.getItem('tms_user');
    if (savedUser) {
        const u = JSON.parse(savedUser);
        document.getElementById('user-fullname').innerText = u.fullName || u.username || 'Admin';
    }

    const monthEl = document.getElementById('filter-month');
    if (monthEl && !monthEl.value) {
        const today = new Date();
        monthEl.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    }
    
    await loadIvData();
});

window.loadIvData = async function() {
    const monthVal = document.getElementById('filter-month')?.value;
    if (!monthVal) return;
    const [year, month] = monthVal.split('-');

    const overlay = document.getElementById('iv-loading-overlay');
    if (overlay) overlay.classList.remove('hidden');

    try {
        const res = await fetch(`/api/billing/iv-summary?year=${year}&month=${month}&_t=${Date.now()}`);
        const result = await res.json();
        
        if (result.success && result.data) {
            allIvData = result.data.map(item => {
                if (!item.billing_status || item.billing_status === 'รอดำเนินการ') {
                    item.billing_status = item.billing_date ? 'วางบิลแล้ว' : 'รอวางบิล';
                }
                if (item.billing_date) item.billing_date = String(item.billing_date).split('T')[0];
                if (item.payment_date) item.payment_date = String(item.payment_date).split('T')[0];
                
                // 🌟 แปลง Array ของ Booking ให้เป็น String 
                item.booking_list_str = Array.isArray(item.booking_list) ? item.booking_list.join(', ') : (item.booking_list || '-');

                return item;
            });
            filterIvGrid();
        } else {
            allIvData = [];
            initIvGrid([]);
            calculateIvSummary([]);
        }
    } catch(e) { 
        console.error("Load IV Error:", e);
        allIvData = [];
        initIvGrid([]);
        calculateIvSummary([]);
    } finally { 
        if (overlay) overlay.classList.add('hidden'); 
    }
};

window.filterIvGrid = function() {
    const cust = (document.getElementById('filter-customer')?.value || '').toLowerCase().trim();
    const stat = document.getElementById('filter-status')?.value || '';
    const book = (document.getElementById('filter-booking')?.value || '').toLowerCase().trim();
    const ivStr = (document.getElementById('filter-iv-no')?.value || '').toLowerCase().trim();

    const filtered = allIvData.filter(i => {
        const cName = String(i.customer_name || '').toLowerCase();
        const bList = String(i.booking_list_str || '').toLowerCase();
        const iNum = String(i.iv_no || '').toLowerCase();

        const matchCust = !cust || cName.includes(cust);
        const matchStat = !stat || i.billing_status === stat;
        const matchBook = !book || bList.includes(book);
        const matchIv = !ivStr || iNum.includes(ivStr);

        return matchCust && matchStat && matchBook && matchIv;
    });

    initIvGrid(filtered);
    calculateIvSummary(filtered);
};

window.calculateIvSummary = function(data) {
    let pendingAmt = 0;
    let paidAmt = 0;

    data.forEach(r => {
        const amt = Number(r.grand_total) || 0;
        if (r.billing_status === 'รับชำระแล้ว') {
            paidAmt += amt;
        } else if (r.billing_status !== 'ยกเลิก') {
            pendingAmt += amt;
        }
    });

    const elCount = document.getElementById('sum-iv-count');
    const elPending = document.getElementById('sum-pending-amt');
    const elPaid = document.getElementById('sum-paid-amt');

    if (elCount) elCount.innerText = data.length.toLocaleString();
    if (elPending) elPending.innerText = pendingAmt.toLocaleString('en-US', {minimumFractionDigits: 2});
    if (elPaid) elPaid.innerText = paidAmt.toLocaleString('en-US', {minimumFractionDigits: 2});
};

function initIvGrid(data) {
    const container = document.getElementById('iv-grid-container');
    if (!container) return;
    if (hotIvInstance) hotIvInstance.destroy();

    const statusRenderer = function(instance, td, row, col, prop, value) {
        TmsGrid.renderers.DropdownRenderer.apply(this, arguments);
        td.style.fontWeight = 'bold';
        td.style.textAlign = 'center';
        td.style.verticalAlign = 'middle';
        
        if (value === 'รอวางบิล') { td.style.color = '#ca8a04'; td.style.backgroundColor = '#fefce8'; }
        else if (value === 'วางบิลแล้ว') { td.style.color = '#2563eb'; td.style.backgroundColor = '#eff6ff'; }
        else if (value === 'รับชำระแล้ว') { td.style.color = '#16a34a'; td.style.backgroundColor = '#f0fdf4'; }
        else if (value === 'ยกเลิก') { td.style.color = '#dc2626'; td.style.backgroundColor = '#fef2f2'; td.style.textDecoration = 'line-through'; }
    };

    const actionRenderer = function(instance, td, row, col, prop, value) {
        td.innerHTML = '';
        const ivNo = instance.getDataAtRowProp(row, 'iv_no');
        if (ivNo) {
            const btn = document.createElement('button');
            btn.innerHTML = '<i class="fa-solid fa-magnifying-glass mr-1"></i> รายละเอียด';
            btn.className = 'bg-purple-600 hover:bg-purple-700 text-white font-bold px-2 py-1 rounded text-[11px] transition-colors w-full shadow-sm cursor-pointer';
            btn.onclick = () => window.location.href = `/billing-iv-detail.html?iv=${encodeURIComponent(ivNo)}`;
            td.appendChild(btn);
        }
        td.style.padding = '3px';
        td.style.textAlign = 'center';
        td.style.verticalAlign = 'middle';
    };

    const printRenderer = function(instance, td, row, col, prop, value) {
        td.innerHTML = '';
        const ivNo = instance.getDataAtRowProp(row, 'iv_no');
        if (ivNo) {
            const btn = document.createElement('button');
            btn.innerHTML = '<i class="fa-solid fa-print"></i>';
            btn.className = 'bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-2 py-1 rounded text-xs transition-colors border border-slate-300 w-full cursor-pointer';
            btn.title = 'พิมพ์ใบแนบ A4 ทันที';
            btn.onclick = () => window.open(`/print-invoice.html?iv=${encodeURIComponent(ivNo)}`, '_blank');
            td.appendChild(btn);
        }
        td.style.padding = '3px';
        td.style.textAlign = 'center';
        td.style.verticalAlign = 'middle';
    };

    hotIvInstance = new TmsGrid(container, {
        data: data.length > 0 ? data : [{}],
        wordWrap: false, autoRowSize: false, rowHeights: 36, fixedColumnsLeft: 2,
        colHeaders: [
            'จัดการ', 'พิมพ์', 'เลขที่ IV (Invoice)', 'เลข Booking', 'ลูกค้า', 'รวมตู้', 'ยอดรวมสุทธิ (บาท)', 
            'สถานะบิล', 'วันที่วางบิล', 'วันที่รับเงิน (Paid)', 'เลขที่ใบเสร็จ (RV)', 'หมายเหตุบัญชี'
        ],
        columns: [
            { data: 'action_btn', renderer: actionRenderer, readOnly: true },
            { data: 'print_btn', renderer: printRenderer, readOnly: true },
            { data: 'iv_no', readOnly: true, className: 'htCenter htMiddle font-bold text-blue-700 bg-slate-50' },
            { data: 'booking_list_str', readOnly: true, className: 'htCenter htMiddle font-bold text-purple-700 bg-purple-50/20' }, // 🌟 คอลัมน์ Booking ใหม่
            { data: 'customer_name', readOnly: true, className: 'htLeft htMiddle font-bold bg-slate-50' },
            { data: 'total_containers', readOnly: true, className: 'htCenter htMiddle bg-slate-50' },
            { data: 'grand_total', type: 'numeric', numericFormat: { pattern: '0,0.00' }, readOnly: true, className: 'htRight htMiddle font-bold text-slate-800 bg-slate-100' },
            { 
                data: 'billing_status', type: 'dropdown', 
                source: ['รอวางบิล', 'วางบิลแล้ว', 'รับชำระแล้ว', 'ยกเลิก'], 
                renderer: statusRenderer 
            },
            { data: 'billing_date', type: 'date', dateFormat: 'YYYY-MM-DD', correctFormat: true, className: 'htCenter htMiddle' },
            { data: 'payment_date', type: 'date', dateFormat: 'YYYY-MM-DD', correctFormat: true, className: 'htCenter htMiddle text-emerald-700 font-bold bg-emerald-50/30' },
            { data: 'receipt_no', type: 'text', className: 'htCenter htMiddle uppercase' },
            { data: 'account_remark', type: 'text', className: 'htLeft htMiddle' }
        ],
        colWidths: [100, 45, 130, 160, 180, 55, 120, 110, 100, 110, 110, 180], // 🌟 ขยายโครงสร้างความกว้างตาราง
        rowHeaders: true, width: '100%', height: '100%', stretchH: 'all', manualColumnResize: true,
        afterChange: function(changes, src) {
            if (src !== 'loadData' && changes) {
                changes.forEach(([row, prop, oldVal, newVal]) => {
                    const rowData = this.getSourceDataAtRow(row);
                    if (prop === 'billing_date' && newVal && rowData.billing_status === 'รอวางบิล') {
                        this.setDataAtRowProp(row, 'billing_status', 'วางบิลแล้ว', 'auto');
                    }
                    if (prop === 'payment_date' && newVal && rowData.billing_status !== 'รับชำระแล้ว') {
                        this.setDataAtRowProp(row, 'billing_status', 'รับชำระแล้ว', 'auto');
                    }
                });
                calculateIvSummary(this.getSourceData());
            }
        }
    });
}

window.saveIvChanges = async function() {
    if (!await billingFinishEditing(hotIvInstance)) {alert('กรุณาตรวจข้อมูลในช่องที่กำลังแก้ไข');return;}
    if (!hotIvInstance) return;
    const sourceData = hotIvInstance.getSourceData().filter(r => r.iv_no);

    if (sourceData.length === 0) {
        alert('⚠️ ไม่มีข้อมูลให้บันทึก'); return;
    }

    const overlay = document.getElementById('iv-loading-overlay');
    if (overlay) overlay.classList.remove('hidden');

    try {
        const res = await fetch('/api/billing/update-iv', { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify({ data: sourceData }) 
        });
        const result = await res.json();
        if (res.ok && result.success) {
            alert(`✅ บันทึกสถานะบัญชีเรียบร้อย!`);
            await loadIvData(); 
        } else {
            alert('❌ บันทึกล้มเหลว: ' + (result.message || 'Server error'));
        }
    } catch (err) {
        alert('❌ ติดต่อเซิร์ฟเวอร์ไม่ได้: ' + err.message);
    } finally {
        if (overlay) overlay.classList.add('hidden');
    }
};
