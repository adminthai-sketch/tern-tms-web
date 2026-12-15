(function(){
    'use strict';
    const $=id=>document.getElementById(id),money=value=>value===null?'—':value.toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2}),number=value=>value.toLocaleString('th-TH');
    let dataset,loadedPeriod,rawRows=[],settings,metric='trips',requestId=0,reportDays,loading=false;
    const hiddenTypes=new Set();
    function node(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;}
    function activeSeries(){const type=$('dashboard-type').value;return dataset.series.filter(item=>!type||item.type===type);}
    function render(){
        if(!dataset)return;
        const all=activeSeries(),visible=all.filter(item=>!hiddenTypes.has(item.type));
        const totals=all.reduce((sum,row)=>{for(const key of ['trips','cents','baseCents','extraCents'])sum[key]+=row[key];return sum;},{trips:0,cents:0,baseCents:0,extraCents:0});
        $('kpi-trips').textContent=number(totals.trips);$('kpi-types').textContent=number(all.filter(item=>item.type!=='ยังไม่ระบุประเภท').length);
        const unknown=all.find(item=>item.type==='ยังไม่ระบุประเภท');$('kpi-unknown').textContent=`ยังไม่ระบุประเภท ${number(unknown?.trips||0)} เที่ยว`;
        $('kpi-revenue').textContent=money(totals.cents/100);$('kpi-average').textContent=money(reportDays.elapsed?totals.cents/100/reportDays.elapsed:null);
        $('kpi-average-days').textContent=`หาร ${reportDays.elapsed} วัน ${loadedPeriod.kind==='range'?'รวมวันไม่มีเที่ยว':'ตามปฏิทินที่ตั้งไว้'} · บาท`;
        $('dashboard-summary').replaceChildren();$('dashboard-total').replaceChildren();
        const addRow=(parent,item,total)=>{
            const tr=node('tr'),heading=node('th',total?'รวมที่แสดง':item.type);heading.scope='row';
            if(!total){const dot=node('span',undefined,'color-dot');dot.style.backgroundColor=item.color;heading.prepend(dot);}tr.append(heading);
            for(const value of [number(item.trips),totals.trips?`${(item.trips/totals.trips*100).toFixed(1)}%`:'—',money(item.baseCents/100),money(item.extraCents/100),money(item.cents/100),money(reportDays.elapsed?item.cents/100/reportDays.elapsed:null)])tr.append(node('td',value));parent.append(tr);
        };
        all.forEach(item=>addRow($('dashboard-summary'),item,false));
        if(all.length)addRow($('dashboard-total'),totals,true);else{const tr=node('tr'),td=node('td','ยังไม่มีเที่ยวถึงวันที่รายงาน');td.colSpan=7;tr.append(td);$('dashboard-summary').append(tr);}
        $('dashboard-legend').replaceChildren();
        for(const item of all){const button=node('button',item.type,'legend-button');button.type='button';const dot=node('span',undefined,'color-dot');dot.style.backgroundColor=item.color;button.prepend(dot);
            button.setAttribute('aria-pressed',String(!hiddenTypes.has(item.type)));button.onclick=()=>{hiddenTypes.has(item.type)?hiddenTypes.delete(item.type):hiddenTypes.add(item.type);render();};$('dashboard-legend').append(button);}
        $('chart-heading').textContent=`${metric==='revenue'?'รายได้':'จำนวนเที่ยว'}รายวัน แยกตามประเภทรถ`;
        document.querySelectorAll('[data-metric]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.metric===metric)));
        TmsDashboardChart.draw($('dashboard-chart'),dataset,visible,metric);renderDaily(visible);
        $('dashboard-basis').textContent=loadedPeriod.kind==='range'?`ช่วง ${loadedPeriod.start.split('-').reverse().join('/')} – ${loadedPeriod.as_of.split('-').reverse().join('/')} นับ 1 Order ครั้งเดียว ค่าเฉลี่ยหารด้วย ${reportDays.elapsed} วัน รวมวันที่ไม่มีเที่ยว`:`ยอดสะสม 1–${Number(loadedPeriod.as_of.slice(8))} ของเดือน ${loadedPeriod.month} นับ 1 Order ครั้งเดียว ค่าเฉลี่ยหารด้วย ${reportDays.elapsed} วัน รวมวันที่ไม่มีงานตามปฏิทินที่ตั้งไว้`;
    }
    function renderDaily(series){
        const table=node('table'),head=node('thead'),header=node('tr'),first=node('th','วันวิ่งงาน');first.scope='col';header.append(first);
        series.forEach(item=>{const th=node('th',item.type);th.scope='col';header.append(th);});head.append(header);table.append(node('caption',metric==='revenue'?'รายได้รายวัน (บาท)':'จำนวนเที่ยวรายวัน'),head);
        const body=node('tbody');for(const day of dataset.days){const tr=node('tr'),date=node('th',day.split('-').reverse().join('-'));date.scope='row';tr.append(date);
            for(const item of series){const value=dataset.point(item,day,metric);tr.append(node('td',value===null?'—':metric==='revenue'?money(value):number(value)));}body.append(tr);}table.append(body);$('dashboard-daily').replaceChildren(table);
    }
    function build(){
        const range=loadedPeriod.kind==='range',previousType=$('dashboard-type').value;dataset=TmsDashboard.model(rawRows.filter(row=>row.day<=loadedPeriod.as_of),loadedPeriod.month,loadedPeriod.as_of,range?loadedPeriod:null);
        reportDays=range?{elapsed:dataset.days.length}:TmsReport.calendar(loadedPeriod.month,loadedPeriod.as_of,settings);
        $('dashboard-type').replaceChildren(new Option('ทุกประเภท',''));dataset.series.forEach(item=>$('dashboard-type').append(new Option(item.type,item.type)));
        if(dataset.series.some(item=>item.type===previousType))$('dashboard-type').value=previousType;
        hiddenTypes.clear();render();$('dashboard-monthly-report').hidden=range;$('dashboard-range-note').hidden=!range;
        if(!range)TmsDashboardReport.render(TmsReport.reportModel(rawRows,loadedPeriod.month,loadedPeriod.as_of,settings),loadedPeriod.revision>0);
    }
    function syncDate(){
        const month=$('dashboard-month').value,today=TmsDashboard.thaiToday();if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return;
        $('dashboard-date').min=month+'-01';$('dashboard-date').max=month===today.slice(0,7)?today:month+'-'+String(TmsReport.daysInMonth(month)).padStart(2,'0');
        if($('dashboard-date').value.slice(0,7)!==month||$('dashboard-date').value>$('dashboard-date').max)$('dashboard-date').value=$('dashboard-date').max;
    }
    async function load(event){
        event?.preventDefault();if($('dashboard-vehicles')?.hidden||!$('dashboard-filters').reportValidity())return;
        const id=++requestId;loading=true;$('dashboard-content').hidden=true;$('dashboard-status').textContent='กำลังโหลดข้อมูล…';$('dashboard-updated').textContent='';$('dashboard-load').disabled=true;
        try{const query=new URLSearchParams(window.TmsDashboardDate?.query()||{month:$('dashboard-month').value,as_of:$('dashboard-date').value});
            const result=await tmsAuthenticatedRequest('/api/analytics/vehicle-types?'+query,{cache:'no-store'});
            if(id!==requestId)return;
            if(window.TmsDashboardDate?.apply(result.data,result.month))result.as_of=$('dashboard-date').value;
            loadedPeriod=result;rawRows=result.data;settings=result.settings;build();$('dashboard-content').hidden=false;$('dashboard-status').textContent=dataset.series.length?'':'ไม่พบเที่ยวถึงวันที่รายงาน';
            $('dashboard-updated').textContent='อัปเดต '+new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'}).format(new Date())+' น.';
        }catch(error){if(id===requestId){loadedPeriod=null;$('dashboard-status').textContent=error.message;}}finally{if(id===requestId){loading=false;$('dashboard-load').disabled=false;}}
    }
    document.addEventListener('DOMContentLoaded',()=>{
        const saved=localStorage.getItem('tms_user');if(!saved)return;const user=JSON.parse(saved);$('report-settings-link').hidden=!(user.permissions?.admin||String(user.role).toUpperCase()==='ADMIN');
        const month=TmsDashboard.thaiToday().slice(0,7);$('dashboard-month').value=month;$('dashboard-month').max=month;syncDate();
        $('dashboard-filters').addEventListener('submit',load);$('dashboard-month').addEventListener('change',()=>{syncDate();load();});
        $('dashboard-date').addEventListener('change',()=>{if(!loading&&loadedPeriod&&$('dashboard-filters').reportValidity()&&loadedPeriod.month===$('dashboard-month').value){loadedPeriod.as_of=$('dashboard-date').value;build();}else load();});
        for(const id of ['dashboard-period-mode','dashboard-from','dashboard-to'])$(id).addEventListener('change',()=>load());
        $('dashboard-type').addEventListener('change',render);document.querySelectorAll('[data-metric]').forEach(btn=>btn.addEventListener('click',()=>{metric=btn.dataset.metric;render();}));load();
    });
})();
