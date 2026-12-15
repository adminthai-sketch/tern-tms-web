(function(root){
    'use strict';
    let automatic=true;
    const field=id=>document.getElementById(id);
    function latestDay(rows,month,ceiling){
        return rows.filter(row=>row.period!=='previous'&&Number(row.trips)>0)
            .map(row=>row.latest_day||row.day)
            .filter(day=>typeof day==='string'&&TmsReport.validDate(day)&&day.slice(0,7)===month&&day<=ceiling)
            .sort().at(-1)||null;
    }
    function apply(rows,month){
        if(!automatic||field('dashboard-month').value!==month)return false;
        const latest=latestDay(rows,month,field('dashboard-date').value),hint=field('dashboard-date-hint');
        if(!latest){if(hint)hint.textContent='ยังไม่มีเที่ยวในเดือนนี้ถึงวันที่เลือก · เลือกวันรายงานเองได้';return false;}
        automatic=false;const changed=field('dashboard-date').value!==latest;field('dashboard-date').value=latest;
        if(hint)hint.textContent='วันล่าสุดที่มีเที่ยว: '+latest.split('-').reverse().join('/')+' · เลือกวันย้อนหลังเองได้';
        if(changed)document.dispatchEvent(new CustomEvent('tms:report-date-default',{detail:{month,as_of:latest}}));
        return changed;
    }
    document.addEventListener('DOMContentLoaded',()=>{
        field('dashboard-month')?.addEventListener('change',()=>{automatic=true;const hint=field('dashboard-date-hint');if(hint)hint.textContent='เปิดรายงานด้วยวันล่าสุดที่มีเที่ยว · เลือกวันย้อนหลังเองได้';},true);
        field('dashboard-date')?.addEventListener('change',()=>{automatic=false;const hint=field('dashboard-date-hint');if(hint)hint.textContent='ใช้วันที่รายงานที่เลือกเอง';},true);
    });
    root.TmsDashboardDate={apply,latestDay};
})(window);
