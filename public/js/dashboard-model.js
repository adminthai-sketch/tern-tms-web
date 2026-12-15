(function(root) {
    'use strict';
    const palette = ['#0284c7','#7c3aed','#059669','#ea580c','#db2777','#0891b2','#4f46e5','#b45309'];
    function color(type) {
        if (type === 'ยังไม่ระบุประเภท') return '#64748b';
        let hash = 0;
        for (const char of type) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
        return palette[hash % palette.length];
    }
    function thaiToday(now = new Date()) {
        const parts = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(now);
        const value = Object.fromEntries(parts.map(p => [p.type, p.value]));
        return `${value.year}-${value.month}-${value.day}`;
    }
    function model(rows, month, today = thaiToday(), range = null) {
        const [year, m] = month.split('-').map(Number);
        const days = range ? [] : Array.from({length: new Date(Date.UTC(year, m, 0)).getUTCDate()}, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
        if(range){
            const cursor=new Date(range.start+'T00:00:00Z');
            while(cursor.toISOString().slice(0,10)<=range.as_of){days.push(cursor.toISOString().slice(0,10));cursor.setUTCDate(cursor.getUTCDate()+1);}
        }
        const allowedDays=new Set(days);
        const map = new Map();
        for (const row of rows) {
            const type = row.vehicle_type || 'ยังไม่ระบุประเภท';
            if (!map.has(type)) map.set(type, {type, color: color(type), byDay: new Map(), trips: 0, cents: 0, baseCents: 0, extraCents: 0});
            const item = map.get(type), day = String(row.day).slice(0, 10);
            if (!allowedDays.has(day)) continue;
            const value = {trips: Number(row.trips), cents: Number(row.revenue_cents), baseCents: Number(row.base_cents), extraCents: Number(row.extra_cents)};
            if (Object.values(value).some(n => !Number.isSafeInteger(n))) throw new Error('ข้อมูลยอดรวมไม่ถูกต้อง');
            const existing = item.byDay.get(day) || {trips: 0, cents: 0, baseCents: 0, extraCents: 0};
            for (const key of Object.keys(value)) { existing[key] += value[key]; item[key] += value[key]; }
            item.byDay.set(day, existing);
        }
        const usedColors = new Set();
        [...map.values()].sort((a,b) => a.type.localeCompare(b.type, 'th')).forEach((item, index) => {
            if (usedColors.has(item.color)) item.color = palette.find(value => !usedColors.has(value)) || `hsl(${index * 137.508 % 360} 65% 40%)`;
            usedColors.add(item.color);
        });
        const series = [...map.values()].sort((a,b) => b.trips - a.trips || a.type.localeCompare(b.type, 'th'));
        return {days, series, point(item, day, metric) {
            const value = item.byDay.get(day);
            // Future dates stay blank even when orders have already been planned.
            if (day > today) return null;
            return value ? metric === 'revenue' ? value.cents / 100 : value.trips : 0;
        }};
    }
    const api = {model, color, thaiToday};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.TmsDashboard = api;
})(typeof window !== 'undefined' ? window : globalThis);
