(function(root){
    'use strict';
    let automatic=true;
    const field=id=>document.getElementById(id);
    const isRange=()=>field('dashboard-period-mode')?.value==='range';
    function query(){return isRange()?{from:field('dashboard-from').value,to:field('dashboard-to').value}:{month:field('dashboard-month').value,as_of:field('dashboard-date').value};}
    function syncRange(){
        const range=isRange();
        for(const id of ['dashboard-month','dashboard-date','dashboard-from','dashboard-to']){
            const input=field(id);if(!input)continue;const enabled=range===['dashboard-from','dashboard-to'].includes(id);
            input.disabled=!enabled;input.required=enabled;input.closest('label').hidden=!enabled;
        }
        if(!field('dashboard-from'))return;
        const today=TmsDashboard.thaiToday();
        for(const id of ['dashboard-from','dashboard-to'])field(id).max=today;
        if(range){
            if(!field('dashboard-from').value)field('dashboard-from').value=field('dashboard-month').value+'-01';
            if(!field('dashboard-to').value)field('dashboard-to').value=field('dashboard-date').value;
            field('dashboard-to').setCustomValidity(field('dashboard-from').value>field('dashboard-to').value?'วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น':'');
            field('dashboard-date-hint').textContent='เลือกช่วงวันที่ได้ รวมช่วงที่ข้ามเดือน · นับรวมวันเริ่มต้นและวันสิ้นสุด';
        }else field('dashboard-date-hint').textContent='รายเดือนถึงวันที่รายงานที่เลือก · เลือกวันย้อนหลังเองได้';
    }
    function latestDay(rows,month,ceiling){
        return rows.filter(row=>row.period!=='previous'&&Number(row.trips)>0)
            .map(row=>row.latest_day||row.day)
            .filter(day=>typeof day==='string'&&TmsReport.validDate(day)&&day.slice(0,7)===month&&day<=ceiling)
            .sort().at(-1)||null;
    }
    function apply(rows,month){
        if(isRange()||!automatic||field('dashboard-month').value!==month)return false;
        const latest=latestDay(rows,month,field('dashboard-date').value),hint=field('dashboard-date-hint');
        if(!latest){if(hint)hint.textContent='ยังไม่มีเที่ยวในเดือนนี้ถึงวันที่เลือก · เลือกวันรายงานเองได้';return false;}
        automatic=false;const changed=field('dashboard-date').value!==latest;field('dashboard-date').value=latest;
        if(hint)hint.textContent='วันล่าสุดที่มีเที่ยว: '+latest.split('-').reverse().join('/')+' · เลือกวันย้อนหลังเองได้';
        if(changed)document.dispatchEvent(new CustomEvent('tms:report-date-default',{detail:{month,as_of:latest}}));
        return changed;
    }
    document.addEventListener('DOMContentLoaded',()=>{
        for(const id of ['dashboard-period-mode','dashboard-from','dashboard-to'])field(id)?.addEventListener('change',syncRange,true);
        field('dashboard-month')?.addEventListener('change',()=>{automatic=true;const hint=field('dashboard-date-hint');if(hint)hint.textContent='เปิดรายงานด้วยวันล่าสุดที่มีเที่ยว · เลือกวันย้อนหลังเองได้';},true);
        field('dashboard-date')?.addEventListener('change',()=>{automatic=false;const hint=field('dashboard-date-hint');if(hint)hint.textContent='ใช้วันที่รายงานที่เลือกเอง';},true);
    });
    root.TmsDashboardDate={apply,latestDay,isRange,query,syncRange};
})(window);
