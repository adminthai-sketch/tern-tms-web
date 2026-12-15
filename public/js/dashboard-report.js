(function(root){
    const $=id=>document.getElementById(id);
    const node=(tag,text,className)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
    const money=cents=>cents===null?'—':(cents/100).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
    let currentText='';
    function render(report,configured){
        $('report-range').textContent=`วันที่ ${report.asOf.split('-').reverse().join('/')} · สะสมตั้งแต่ต้นเดือน · ผ่านมา ${report.days.elapsed}/${report.days.total} วันตามปฏิทินที่ตั้งไว้`;
        $('report-config-status').textContent=configured?'':'ใช้เงื่อนไขตั้งต้น ยังไม่ได้บันทึกการตั้งค่าเดือนนี้';
        $('report-daily-total').textContent=money(report.totals.dayCents);$('report-month-total').textContent=money(report.totals.cents);$('report-daily-average').textContent=money(report.goal.average);
        const low=report.goal.average!==null&&report.totals.dayCents<report.goal.average;
        $('report-comparison').textContent=report.goal.average===null?'ยังไม่มีวันทำงานสำหรับคำนวณค่าเฉลี่ย':low?'ยอดวันที่เลือกต่ำกว่าค่าเฉลี่ยสะสม':'ยอดวันที่เลือกถึงหรือสูงกว่าค่าเฉลี่ยสะสม';
        $('report-comparison').className=low?'report-comparison below':'report-comparison above';$('report-groups').replaceChildren();
        for(const section of ['container','domestic','crossborder','other']){
            for(const group of report.groups.filter(g=>g.section===section&&(g.id!=='unmapped'||g.trips))){
                const row=node('tr'),label=node('th',group.label);label.scope='row';row.append(label);
                for(const value of [group.dayTrips.toLocaleString('th-TH'),money(group.dayCents),money(group.cents),money(group.goal.average),group.share.toFixed(2)+'%'])row.append(node('td',value));$('report-groups').append(row);
            }
            if(section==='container'){
                const total=report.groups.filter(g=>g.section==='container').reduce((s,g)=>({dayTrips:s.dayTrips+g.dayTrips,dayCents:s.dayCents+g.dayCents}),{dayTrips:0,dayCents:0});
                const row=node('tr',undefined,'report-subtotal');row.append(node('th','Total CONTAINER'));
                for(const value of [total.dayTrips.toLocaleString('th-TH'),money(total.dayCents),money(report.container),money(report.days.elapsed?report.container/report.days.elapsed:null),(report.totals.cents?report.container/report.totals.cents*100:0).toFixed(2)+'%'])row.append(node('td',value));$('report-groups').append(row);
            }
        }
        $('report-goals').replaceChildren();
        const goalCard=(label,goal,share,shareTarget)=>{
            const card=node('article',undefined,'goal-card');card.append(node('h3',label));
            if(!goal.targetCents&&goal.daily===null){card.append(node('p','ยังไม่ได้ตั้งเป้ารายเดือนหรือรายวัน','muted'));$('report-goals').append(card);return;}
            card.append(node('p',goal.targetCents?'เป้ารายเดือน '+money(goal.targetCents)+' บาท':'ยังไม่ได้ตั้งเป้ารายเดือน','muted'));
            if(goal.targetCents){
                card.append(node('p',report.days.remaining>0?`เหลือ ${report.days.remaining} วันในรอบรายงาน`:'สิ้นรอบรายงานแล้ว','goal-countdown'));
                card.append(node('p',goal.remainingCents===0?'ถึงเป้ารายเดือนแล้ว 🎉':`ยังขาด ${money(goal.remainingCents)} บาท · ${Math.max(0,100-(goal.progress||0)).toFixed(2)}% ของเป้า`,'goal-remaining'));
            }
            const percentage=goal.progress??0,progress=node('div',undefined,'goal-progress'),bar=node('span');bar.style.width=Math.max(0,Math.min(100,percentage))+'%';progress.append(bar);
            progress.setAttribute('role','progressbar');progress.setAttribute('aria-label','ความคืบหน้า '+label);progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax','100');progress.setAttribute('aria-valuenow',String(Math.max(0,Math.min(100,percentage))));if(goal.targetCents)card.append(progress,node('strong',percentage.toFixed(2)+'% ของเป้ารายเดือน'));
            const list=node('dl');
            for(const [name,value] of [['ทำได้สะสม',money(goal.cents)+' บาท'],['ยังขาด',goal.targetCents?money(goal.remainingCents)+' บาท':'—'],['เฉลี่ยทำได้ / วัน',money(goal.average)+' บาท'],['ต้องทำต่อวันใน '+report.days.remaining+' วันที่เหลือ',!goal.targetCents?'—':goal.required===null?'สิ้นรอบแล้ว':money(goal.required)+' บาท'],['เทียบยอดที่ต้องทำต่อวัน (สูตรรายงานเดิม)',goal.requiredPercent===null?'—':goal.requiredPercent.toFixed(2)+'%'],['เป้ารายวันตั้งต้น',money(goal.daily)+' บาท'],['เทียบเป้ารายวันตั้งต้น',goal.dailyPercent===null?'—':goal.dailyPercent.toFixed(2)+'%']])list.append(node('dt',name),node('dd',value));
            if(share!==undefined)list.append(node('dt','สัดส่วนต่อรายได้รวม'),node('dd',share.toFixed(2)+'%'+(shareTarget!==null?' / เป้า '+shareTarget+'%':'')));
            card.append(list);$('report-goals').append(card);
        };
        goalCard('รายได้รวม',report.goal);report.groups.filter(g=>g.target>0||g.daily_target!==null).forEach(g=>goalCard(g.label,g.goal,g.share,g.share_target));
        currentText=TmsReport.reportText(report);$('dashboard-report-text').value=currentText;$('report-copy-status').textContent='';
    }
    document.addEventListener('DOMContentLoaded',()=>{$('report-copy').onclick=async()=>{
        try{await navigator.clipboard.writeText(currentText);$('report-copy-status').textContent='คัดลอกรายงานแล้ว';}
        catch{$('report-text-details').open=true;$('dashboard-report-text').focus();$('dashboard-report-text').select();$('report-copy-status').textContent='เลือกข้อความแล้ว กด Ctrl+C เพื่อคัดลอก';}
    };});
    root.TmsDashboardReport={render};
})(window);
