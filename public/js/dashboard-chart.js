(function(root) {
    'use strict';
    const svgNS = 'http://www.w3.org/2000/svg';
    const compact = new Intl.NumberFormat('th-TH', {notation: 'compact', maximumFractionDigits: 1});
    const number = new Intl.NumberFormat('th-TH', {maximumFractionDigits: 2});
    function svgElement(name, attributes = {}, text) {
        const node = document.createElementNS(svgNS, name);
        for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
        if (text !== undefined) node.textContent = text;
        return node;
    }
    function draw(host, data, series, metric) {
        host.replaceChildren();
        if (!series.length) {
            const message = document.createElement('p'); message.className = 'empty-chart';
            message.textContent = data.series.length ? 'เลือกประเภทรถอย่างน้อยหนึ่งประเภทเพื่อแสดงกราฟ' : 'ยังไม่มีเที่ยวในช่วงรายงานที่เลือก';
            host.append(message); return;
        }
        const width = 1120, height = 340, left = 76, right = 24, top = 30, bottom = 46;
        const plotW = width - left - right, plotH = height - top - bottom;
        const values = series.flatMap(item => data.days.map(day => data.point(item, day, metric))).filter(v => v !== null);
        const low = Math.min(0, ...values), high = Math.max(1, ...values), padding = (high - low) * 0.12;
        const maximum = high + padding, minimum = low < 0 ? low - padding : 0;
        const x = i => left + i * plotW / Math.max(1, data.days.length - 1);
        const y = value => top + (maximum - value) / (maximum - minimum) * plotH;
        const chart = svgElement('svg', {viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-labelledby': 'trend-title trend-description'});
        chart.append(svgElement('title', {id: 'trend-title'}, metric === 'revenue' ? 'รายได้รายวันตามประเภทรถ' : 'จำนวนเที่ยวรายวันตามประเภทรถ'));
        chart.append(svgElement('desc', {id: 'trend-description'}, 'วันที่ในอนาคตไม่แสดงจุด ดูตัวเลขทั้งหมดได้ในตารางรายวันด้านล่าง'));
        for (let i = 0; i <= 4; i++) {
            const value = minimum + (maximum - minimum) * i / 4, py = y(value);
            chart.append(svgElement('line', {x1: left, x2: width - right, y1: py, y2: py, stroke: '#e5edf5', 'stroke-dasharray': '4 5'}));
            chart.append(svgElement('text', {x: left - 12, y: py + 4, 'text-anchor': 'end', class: 'axis-label'}, compact.format(value)));
        }
        chart.append(svgElement('text', {x: left, y: 16, class: 'axis-label'}, metric === 'revenue' ? 'บาท' : 'เที่ยว'));
        data.days.forEach((day, i) => {
            if (i % Math.max(2,Math.ceil(data.days.length/16)) === 0 || i === data.days.length - 1) chart.append(svgElement('text', {x: x(i), y: height - 15, 'text-anchor': 'middle', class: 'axis-label'}, `${Number(day.slice(8))}/${Number(day.slice(5,7))}`));
        });
        for (const item of series) {
            let points = [];
            const flush = () => { if (points.length) chart.append(svgElement('polyline', {points: points.join(' '), fill: 'none', stroke: item.color, 'stroke-width': 2.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'})); points = []; };
            data.days.forEach((day, index) => {
                const value = data.point(item, day, metric);
                if (value === null) { flush(); return; }
                points.push(`${x(index)},${y(value)}`);
            });
            flush();
            data.days.forEach((day, index) => {
                const value = data.point(item, day, metric);
                if (value === null) return;
                const dot = svgElement('circle', {cx: x(index), cy: y(value), r: 3.7, fill: item.color, stroke: 'white', 'stroke-width': 1.6});
                dot.append(svgElement('title', {}, `${item.type} · ${day.slice(8)}-${day.slice(5,7)}-${day.slice(0,4)} · ${number.format(value)} ${metric === 'revenue' ? 'บาท' : 'เที่ยว'}`));
                chart.append(dot);
            });
        }
        host.append(chart);
    }
    root.TmsDashboardChart = {draw};
})(window);
