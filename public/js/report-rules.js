(function(root){
    'use strict';
    const clone=value=>JSON.parse(JSON.stringify(value));
    const text=value=>String(value??'').trim();
    function defaultSettings(){
        const rule=(field,value,operator='equals')=>({field,operator,value});
        const group=(id,label,section,rules)=>({id,label,section,rules,target:0,daily_target:null,share_target:id==='tern'?20:null});
        return {day_basis:'calendar',weekdays:[1,2,3,4,5,6],holidays:[],target:0,daily_target:null,groups:[
            group('domestic','Domestic','domestic',[rule('job_type','DOMESTIC'),rule('mode','DOMESTIC')]),
            group('crossborder','Crossborder','crossborder',[rule('job_type','CROSSBORDER'),rule('mode','CROSSBORDER')]),
            group('tern_lkb','TERN-LKB','other',[rule('vehicle_type','TERN-LKB','prefix')]),
            group('tern','TERN','container',[rule('vehicle_type','TERN','prefix')]),
            group('sub_rs','SUB-RS','container',[rule('vehicle_type','SUB-RS','prefix')]),
            group('sub_cash','SUB-สด,นอก','container',[rule('vehicle_type','SUB-สด','prefix'),rule('vehicle_type','SUB-นอก','prefix')]),
            group('sub_pt','SUB-PT','container',[rule('vehicle_type','SUB-PT','prefix')])
        ]};
    }
    function daysInMonth(month){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m,0)).getUTCDate();}
    function validDate(value){
        if(typeof value!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])-\d{2}$/.test(value))return false;
        const day=Number(value.slice(8));return day>=1&&day<=daysInMonth(value.slice(0,7));
    }
    function validateSettings(value,month){
        if(!value||typeof value!=='object'||Array.isArray(value))throw Error('การตั้งค่าไม่ถูกต้อง');
        const money=(number,nullable=false)=>{
            if(nullable&&number===null)return null;
            if(typeof number!=='number'||!Number.isFinite(number)||number<0||number>999999999999||Math.abs(number*100-Math.round(number*100))>.001)throw Error('ยอดเป้าต้องเป็นตัวเลขตั้งแต่ 0 และไม่เกิน 2 ตำแหน่งทศนิยม');
            return number;
        };
        if(!['calendar','working'].includes(value.day_basis))throw Error('วิธีนับวันไม่ถูกต้อง');
        if(!Array.isArray(value.weekdays)||!value.weekdays.length||value.weekdays.length>7||value.weekdays.some(d=>!Number.isInteger(d)||d<0||d>6))throw Error('กรุณาเลือกวันทำงาน');
        if(!Array.isArray(value.holidays)||value.holidays.length>31||value.holidays.some(d=>typeof d!=='string'||!validDate(d)||d.slice(0,7)!==month))throw Error('วันหยุดต้องอยู่ในเดือนที่ตั้งค่า');
        if(!Array.isArray(value.groups)||value.groups.length>40)throw Error('ตั้งกลุ่มรายงานได้ไม่เกิน 40 กลุ่ม');
        const ids=new Set();
        const groups=value.groups.map(g=>{
            if(!g||!/^[-a-z0-9_]{1,50}$/.test(g.id)||ids.has(g.id)||g.id==='unmapped')throw Error('รหัสกลุ่มซ้ำหรือไม่ถูกต้อง');ids.add(g.id);
            if(typeof g.label!=='string'||!g.label.trim()||g.label.length>100)throw Error('กรุณาตั้งชื่อกลุ่มไม่เกิน 100 ตัวอักษร');
            if(!['container','domestic','crossborder','other'].includes(g.section))throw Error('หมวดรายงานไม่ถูกต้อง');
            if(!Array.isArray(g.rules)||!g.rules.length||g.rules.length>20)throw Error('แต่ละกลุ่มต้องมีเงื่อนไข 1–20 รายการ');
            const rules=g.rules.map(r=>{
                if(!r||!['vehicle_type','job_type','mode'].includes(r.field)||!['equals','prefix'].includes(r.operator)||typeof r.value!=='string'||!r.value.trim()||r.value.length>100)throw Error('เงื่อนไขจัดกลุ่มไม่ถูกต้อง');
                return {field:r.field,operator:r.operator,value:r.value.trim()};
            });
            if(g.share_target!==null&&(typeof g.share_target!=='number'||!Number.isFinite(g.share_target)||g.share_target<0||g.share_target>100))throw Error('เป้าสัดส่วนต้องอยู่ระหว่าง 0–100%');
            return {id:g.id,label:g.label.trim(),section:g.section,rules,target:money(g.target),daily_target:money(g.daily_target,true),share_target:g.share_target};
        });
        return {day_basis:value.day_basis,weekdays:[...new Set(value.weekdays)].sort(),holidays:[...new Set(value.holidays)].sort(),target:money(value.target),daily_target:money(value.daily_target,true),groups};
    }
    function calendar(month,asOf,settings){
        const dates=Array.from({length:daysInMonth(month)},(_,i)=>`${month}-${String(i+1).padStart(2,'0')}`);
        const working=dates.filter(date=>settings.day_basis==='calendar'||(settings.weekdays.includes(new Date(date+'T00:00:00Z').getUTCDay())&&!settings.holidays.includes(date)));
        return {total:working.length,elapsed:working.filter(date=>date<=asOf).length,remaining:working.filter(date=>date>asOf).length};
    }
    function matchGroup(row,groups){
        return groups.find(g=>g.rules.some(r=>{
            const actual=text(row[r.field]).toUpperCase(),expected=r.value.toUpperCase();
            return r.operator==='prefix'?actual.startsWith(expected):actual===expected;
        }));
    }
    function goalMetrics(cents,target,dailyTarget,days){
        const targetCents=Math.round(target*100),remainingCents=Math.max(0,targetCents-cents);
        const average=days.elapsed?cents/days.elapsed:null;
        const daily=dailyTarget!==null?Math.round(dailyTarget*100):(days.total&&targetCents?targetCents/days.total:null);
        const required=remainingCents===0?0:days.remaining?remainingCents/days.remaining:null;
        return {cents,targetCents,remainingCents,average,daily,required,
            progress:targetCents?cents/targetCents*100:null,
            dailyPercent:daily&&average!==null?average/daily*100:null,
            requiredPercent:required&&average!==null?average/required*100:null};
    }
    function reportModel(rows,month,asOf,settings){
        const days=calendar(month,asOf,settings);
        const groups=settings.groups.map(g=>({...g,cents:0,dayCents:0,trips:0,dayTrips:0}));
        const unknown={id:'unmapped',label:'ยังไม่จัดกลุ่ม',section:'other',target:0,daily_target:null,share_target:null,cents:0,dayCents:0,trips:0,dayTrips:0};
        for(const row of rows){
            if(String(row.day).slice(0,7)!==month||row.day>asOf)continue;
            const cents=Number(row.revenue_cents),trips=Number(row.trips);
            if(!Number.isSafeInteger(cents)||!Number.isSafeInteger(trips)||trips<0)throw Error('ข้อมูลยอดรายงานไม่ถูกต้อง');
            const matched=matchGroup(row,groups)||unknown;
            matched.cents+=cents;matched.trips+=trips;
            if(row.day===asOf){matched.dayCents+=cents;matched.dayTrips+=trips;}
        }
        groups.push(unknown);
        const totals=groups.reduce((s,g)=>({cents:s.cents+g.cents,dayCents:s.dayCents+g.dayCents,trips:s.trips+g.trips,dayTrips:s.dayTrips+g.dayTrips}),{cents:0,dayCents:0,trips:0,dayTrips:0});
        for(const g of groups){
            g.goal=goalMetrics(g.cents,g.target,g.daily_target,days);
            g.share=totals.cents?g.cents/totals.cents*100:0;
        }
        return {month,asOf,days,groups,totals,goal:goalMetrics(totals.cents,settings.target,settings.daily_target,days),
            container:groups.filter(g=>g.section==='container').reduce((s,g)=>s+g.cents,0)};
    }
    function reportText(report){
        const money=cents=>cents===null?'—':Math.round(cents/100).toLocaleString('th-TH');
        const percent=n=>n===null?'—':n.toFixed(2)+'%';
        const date=report.asOf.split('-').reverse().join('/');
        const lines=['🚚 TERN REPORT 📅',`📆 รายงานประจำวันที่ ${date}`,`ยอดเฉพาะวันที่เลือก: ${money(report.totals.dayCents)} บาท`,
            `ยอดสะสม 01/${date.slice(3)} ถึง ${date}`];
        for(const section of ['container','domestic','crossborder','other']){
            for(const group of report.groups.filter(g=>g.section===section&&(g.id!=='unmapped'||g.trips)))lines.push(`• ${group.label} = ${money(group.cents)} บาท`);
            if(section==='container')lines.push(`• Total CONTAINER = ${money(report.container)} บาท`);
        }
        lines.push(`💰 ยอดรวมขนส่งสะสม = ${money(report.totals.cents)} บาท`,
            `เฉลี่ยรายได้/วัน = ${money(report.goal.average)} บาท (${report.days.elapsed} วัน)`,
            report.goal.average===null?'ยังไม่มีวันทำงานสำหรับคำนวณค่าเฉลี่ย':report.totals.dayCents<report.goal.average?'ยอดวันที่เลือกต่ำกว่าค่าเฉลี่ยสะสม':'ยอดวันที่เลือกถึงหรือสูงกว่าค่าเฉลี่ยสะสม');
        const goalLines=(label,goal,share,shareTarget)=>{
            if(!goal.targetCents){
                if(goal.daily!==null)lines.push('',`🎯 เป้ารายวัน ${label}: ${money(goal.daily)} บาท/วัน`,
                    `✨ เฉลี่ยทำได้: ${money(goal.average)} บาท/วัน · ${percent(goal.dailyPercent)} ของเป้ารายวัน`);
                return;
            }
            const target=goal.targetCents>=100000000?(goal.targetCents/100000000).toLocaleString('en-US',{maximumFractionDigits:2,useGrouping:false})+'M':money(goal.targetCents)+' บ.';
            const pace=goal.remainingCents===0?' (ถึงเป้าแล้ว 🎉)':goal.requiredPercent===null?'':goal.requiredPercent<100?
                ` (ทำได้ ${percent(goal.requiredPercent)} ของเป้าวิ่งรายวัน สู้ๆ อีกนิด! ✌️)`:
                ` (สูงกว่าเป้ารายวัน +${percent(goal.requiredPercent-100)} สุดยอดเลย! 🎉)`;
            lines.push('',`🎯 เป้า ${label} ${target} | 🏃‍♂️ ลุยมา ${report.days.elapsed} วัน`,
                `💰 ยอดทำได้: ${money(goal.cents)} บ.`,
                `🔥 ค้างอีก: ${money(goal.remainingCents)} บ.`,
                `💪 ต้องวิ่งเพิ่ม: ${goal.required===null?'สิ้นรอบแล้ว':money(goal.required)+' บ./วัน'}`,
                `✨ เฉลี่ยทำได้: ${money(goal.average)} บ./วัน${pace}`,
                `📈 ความคืบหน้าเป้า ${target}: ทำได้ ${percent(goal.progress)} (เหลืออีก ${percent(Math.max(0,100-(goal.progress||0)))})`);
            if(share!==undefined){
                // Match the old sheet's four-decimal ratio rounding at the share threshold.
                const reached=shareTarget!==null&&Math.round(share*100)/100>=shareTarget;
                lines.push(`📊 ${label}/รายได้รวม: ${percent(share)}${shareTarget===null?'':reached?` (เก่งมาก! ถึง ${shareTarget}% แล้ว 🎉👏)`:` (ฮึบๆ ให้ถึง ${shareTarget}% ✌️)`}`);
            }
        };
        for(const group of report.groups)goalLines(group.label,group.goal,group.share,group.share_target);
        goalLines('รายได้รวม',report.goal);
        if(!report.goal.targetCents)lines.push('ยังไม่ได้ตั้งเป้ารายได้รวมของเดือนนี้');
        return lines.join('\n');
    }
    const api={defaultSettings,validateSettings,daysInMonth,validDate,calendar,matchGroup,goalMetrics,reportModel,reportText,clone};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TmsReport=api;
})(typeof window!=='undefined'?window:globalThis);
