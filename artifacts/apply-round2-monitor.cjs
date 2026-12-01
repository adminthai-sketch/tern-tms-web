const fs=require('fs');
let p='public/js/modules/booking/manage.js',s=fs.readFileSync(p,'utf8');
s=s.replace(/function getDispatchStage\(row\) \{[\s\S]*?\r?\n\}/,"function getDispatchStage(row) {\n    const stage=tmsOperationStage(row).key;\n    return {completed:'done',waiting:'pickup',container:'container',pickup:'pickup',delivery:'factory',return:'return'}[stage];\n}");fs.writeFileSync(p,s);
p='public/booking-monitor.html';s=fs.readFileSync(p,'utf8');
s=s.replace(/        function getOrderStage\(o\) \{[\s\S]*?\r?\n        \}/,'        function getOrderStage(o) { return tmsOperationStage(o); }');
s=s.replace('    <script src="/js/modules/booking/monitor-crew.js','    <script src="/js/modules/booking/operation-status.js?v=20261130"></script>\n    <script src="/js/modules/booking/monitor-crew.js');
s=s.replace('            rawShipments.forEach(s => {',`            const allByBooking=new Map();
            for(const row of rawShipments){if(!allByBooking.has(row.booking_no))allByBooking.set(row.booking_no,[]);allByBooking.get(row.booking_no).push(row);}
            rawShipments.forEach(s => {`);
s=s.replace('                bk.nextDeadline = calculateNextDeadline(bk);',`                const summary=tmsBookingSummary(allByBooking.get(bk.booking_no)||[]);
                bk.container_count=summary.total;bk.physical_container_count=summary.containers;bk.stageCount=summary.counts;
                bk.nextDeadline = calculateNextDeadline(bk);`);
const badgeStart=s.indexOf('                let stageBadges =');const badgeEnd=s.indexOf('                html += `',badgeStart);
if(badgeStart<0||badgeEnd<0)throw Error('Missing monitor badge section');s=s.slice(0,badgeStart)+s.slice(badgeEnd);
s=s.replace('<th class="py-2.5 px-3 text-[11px] font-bold uppercase">เส้นทาง', '<th class="py-2.5 px-3 text-[11px] font-bold text-center">จำนวนรวม</th>\n                            <th class="py-2.5 px-3 text-[11px] font-bold uppercase">เส้นทาง');
s=s.replace('<th class="py-2.5 px-3 text-[11px] font-bold uppercase w-44 text-center">สถานีงาน / เที่ยววิ่ง</th>',`<th class="py-2.5 px-3 text-[11px] font-bold text-center bg-blue-800">PICK UP</th>
                            <th class="py-2.5 px-3 text-[11px] font-bold text-center bg-amber-700">DELIVERY</th>
                            <th class="py-2.5 px-3 text-[11px] font-bold text-center bg-purple-800">RETURN</th>
                            <th class="py-2.5 px-3 text-[11px] font-bold text-center bg-emerald-800">ปิดงานแล้ว</th>`);
s=s.replace('                        <td class="py-2 px-3 text-[10px]">\r\n                            <div class="flex items-center gap-1.5">',`                        <td class="py-2 px-3 text-center text-xs"><b>\${bk.container_count} เที่ยว</b><br><small>\${bk.physical_container_count} ตู้</small><br><small class="text-slate-400">แสดง \${bk.orders.length} เที่ยว</small></td>
                        <td class="py-2 px-3 text-[10px]">
                            <div class="flex items-center gap-1.5">`);
s=s.replace('<td class="py-2 px-3 text-center">${stageBadges}</td>',`<td class="py-2 px-3 text-center bg-blue-50 text-blue-800 font-bold">\${bk.stageCount.pickup}<br><small class="font-normal text-[9px]">รอจัดรถ \${bk.stageCount.waiting} · รอลงตู้ \${bk.stageCount.container}</small></td>
                        <td class="py-2 px-3 text-center bg-amber-50 text-amber-800 font-bold">\${bk.stageCount.delivery}</td>
                        <td class="py-2 px-3 text-center bg-purple-50 text-purple-800 font-bold">\${bk.stageCount.return}</td>
                        <td class="py-2 px-3 text-center bg-emerald-50 text-emerald-800 font-bold">\${bk.stageCount.completed}</td>`);
s=s.replaceAll('colspan="7"','colspan="11"').replaceAll('bk.stageCount.pickup + bk.stageCount.delivery + bk.stageCount.return','bk.stageCount.pickup - bk.stageCount.waiting + bk.stageCount.delivery + bk.stageCount.return');
s=s.replaceAll('o.seal_no ||','o.seal_1_no ||');
if(!s.includes('${bk.physical_container_count} ตู้'))throw Error('Missing summary cell');
fs.writeFileSync(p,s);
p='public/booking-manage.html';s=fs.readFileSync(p,'utf8').replace('<script src="/js/modules/booking/multi-filters.js','<script src="/js/modules/booking/operation-status.js?v=20261130"></script>\n<script src="/js/modules/booking/multi-filters.js');fs.writeFileSync(p,s);
