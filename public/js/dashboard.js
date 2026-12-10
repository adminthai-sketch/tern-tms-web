(function() {
    'use strict';
    const $ = id => document.getElementById(id);
    const money = value => new Intl.NumberFormat('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2}).format(value);
    const number = value => new Intl.NumberFormat('th-TH').format(value);
    const stageLabels = {pickup: 'PICK UP', delivery: 'DELIVERY', return: 'RETURN'};
    let dataset, loadedPeriod, metric = 'trips', requestId = 0;
    const hiddenTypes = new Set();
    function node(tag, text, className) {
        const el = document.createElement(tag); if (text !== undefined) el.textContent = text;
        if (className) el.className = className; return el;
    }
    function activeSeries() {
        const type = $('dashboard-type').value;
        return dataset.series.filter(item => !type || item.type === type);
    }
    function render() {
        if (!dataset) return;
        const all = activeSeries(), visible = all.filter(item => !hiddenTypes.has(item.type));
        const totals = all.reduce((sum, row) => {
            for (const key of ['trips','cents','baseCents','extraCents']) sum[key] += row[key];
            return sum;
        }, {trips: 0, cents: 0, baseCents: 0, extraCents: 0});
        $('kpi-trips').textContent = number(totals.trips);
        $('kpi-types').textContent = number(all.filter(item => item.type !== 'ยังไม่ระบุประเภท').length);
        const unknown = all.find(item => item.type === 'ยังไม่ระบุประเภท');
        $('kpi-unknown').textContent = `ยังไม่ระบุประเภท ${number(unknown?.trips || 0)} เที่ยว`;
        $('kpi-revenue').textContent = money(totals.cents / 100);
        $('kpi-average').textContent = totals.trips ? money(totals.cents / 100 / totals.trips) : '—';
        $('dashboard-summary').replaceChildren(); $('dashboard-total').replaceChildren();
        const addRow = (parent, item, total) => {
            const tr = node('tr'), heading = node('th', total ? 'รวมที่แสดง' : item.type);
            heading.scope = 'row';
            if (!total) {
                const dot = node('span', undefined, 'color-dot'); dot.style.backgroundColor = item.color; heading.prepend(dot);
            }
            tr.append(heading);
            for (const value of [number(item.trips), totals.trips ? `${(item.trips / totals.trips * 100).toFixed(1)}%` : '—',
                money(item.baseCents / 100), money(item.extraCents / 100), money(item.cents / 100), item.trips ? money(item.cents / 100 / item.trips) : '—']) tr.append(node('td', value));
            parent.append(tr);
        };
        all.forEach(item => addRow($('dashboard-summary'), item, false));
        if (all.length) addRow($('dashboard-total'), totals, true);
        else { const tr = node('tr'), td = node('td', 'ยังไม่มีเที่ยวในเดือนนี้'); td.colSpan = 7; tr.append(td); $('dashboard-summary').append(tr); }
        $('dashboard-legend').replaceChildren();
        for (const item of all) {
            const button = node('button', item.type, 'legend-button'); button.type = 'button';
            const dot = node('span', undefined, 'color-dot'); dot.style.backgroundColor = item.color; button.prepend(dot);
            button.setAttribute('aria-pressed', String(!hiddenTypes.has(item.type)));
            button.onclick = () => { hiddenTypes.has(item.type) ? hiddenTypes.delete(item.type) : hiddenTypes.add(item.type); render(); };
            $('dashboard-legend').append(button);
        }
        $('chart-heading').textContent = `${metric === 'revenue' ? 'รายได้' : 'จำนวนเที่ยว'}รายวัน แยกตามประเภทรถ`;
        document.querySelectorAll('[data-metric]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.metric === metric)));
        TmsDashboardChart.draw($('dashboard-chart'), dataset, visible, metric);
        renderDaily(visible);
        $('dashboard-basis').textContent = `นับตามวันวิ่งงานของ Booking และประเภทรถขา ${stageLabels[loadedPeriod.stage]} หนึ่ง Order นับครั้งเดียว แม้มีสองตู้ การเลือกขาเป็นการจัดกลุ่มรายได้ทั้งเที่ยว ไม่ใช่รายได้เฉพาะขานั้น`;
    }
    function renderDaily(series) {
        const table = node('table'), caption = node('caption', metric === 'revenue' ? 'รายได้รายวัน (บาท)' : 'จำนวนเที่ยวรายวัน');
        const head = node('thead'), header = node('tr');
        const first = node('th', 'วันวิ่งงาน'); first.scope = 'col'; header.append(first);
        series.forEach(item => { const th = node('th', item.type); th.scope = 'col'; header.append(th); });
        head.append(header); table.append(caption, head);
        const body = node('tbody');
        for (const day of dataset.days) {
            const tr = node('tr'), date = node('th', `${day.slice(8)}-${day.slice(5,7)}-${day.slice(0,4)}`); date.scope = 'row'; tr.append(date);
            for (const item of series) {
                const value = dataset.point(item, day, metric);
                tr.append(node('td', value === null ? '—' : metric === 'revenue' ? money(value) : number(value)));
            }
            body.append(tr);
        }
        table.append(body); $('dashboard-daily').replaceChildren(table);
    }
    async function load(event) {
        event?.preventDefault();
        if (!$('dashboard-filters').reportValidity()) return;
        const id = ++requestId;
        $('dashboard-content').hidden = true; $('dashboard-status').textContent = 'กำลังโหลดข้อมูล…';
        $('dashboard-updated').textContent = ''; $('dashboard-load').disabled = true;
        try {
            const query = new URLSearchParams({month: $('dashboard-month').value, stage: $('dashboard-stage').value});
            const response = await fetch('/api/analytics/vehicle-types?' + query, {credentials: 'same-origin', cache: 'no-store'});
            const result = await response.json();
            if (id !== requestId) return;
            if (!response.ok || !result.success) throw new Error(result.message || 'โหลดข้อมูลไม่สำเร็จ');
            dataset = TmsDashboard.model(result.data, result.month); loadedPeriod = result;
            const previousType = $('dashboard-type').value;
            $('dashboard-type').replaceChildren(new Option('ทุกประเภท', ''));
            dataset.series.forEach(item => $('dashboard-type').append(new Option(item.type, item.type)));
            if (dataset.series.some(item => item.type === previousType)) $('dashboard-type').value = previousType;
            hiddenTypes.clear(); render();
            $('dashboard-content').hidden = false;
            $('dashboard-status').textContent = dataset.series.length ? '' : 'ไม่พบเที่ยวในเดือนที่เลือก';
            $('dashboard-updated').textContent = 'อัปเดต ' + new Intl.DateTimeFormat('th-TH', {timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit'}).format(new Date()) + ' น.';
        } catch (error) { if (id === requestId) $('dashboard-status').textContent = error.message; }
        finally { if (id === requestId) $('dashboard-load').disabled = false; }
    }
    document.addEventListener('DOMContentLoaded', () => {
        if (!localStorage.getItem('tms_user')) return;
        $('dashboard-month').value = TmsDashboard.thaiToday().slice(0,7);
        $('dashboard-filters').addEventListener('submit', load);
        $('dashboard-stage').addEventListener('change', load);
        $('dashboard-month').addEventListener('change', load);
        $('dashboard-type').addEventListener('change', render);
        document.querySelectorAll('[data-metric]').forEach(btn => btn.addEventListener('click', () => {metric = btn.dataset.metric; render();}));
        load();
    });
})();
