(function(root,factory){
    const api=factory();if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TmsLineMessage=api;
})(typeof window==='undefined'?globalThis:window,function(){
    const text=(value,fallback='',limit=200)=>String(value||fallback).slice(0,limit);
    const number=value=>Number.isFinite(Number(value))?Math.max(0,Math.floor(Number(value))):0;
    function date(value){const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return match?`${match[3]}/${match[2]}/${match[1]}`:'ยังไม่ระบุวัน';}
    function cardData(customer,bookings){
        const active=bookings.filter(b=>!b.closed&&number(b.total)>0),total=active.reduce((sum,b)=>sum+number(b.total),0);
        const completed=active.reduce((sum,b)=>sum+Math.min(number(b.completed),number(b.total)),0);
        return {customer:text(customer,'ลูกค้า'),bookingCount:active.length,total,completed,pending:total-completed,percent:total?Math.floor(completed*100/total):0,
            items:active.slice(0,5).map(b=>({booking:text(b.booking_no,'Booking',50),detail:[text(b.mode,'',30),date(b.run_date)].filter(Boolean).join(' · '),
                route:[b.origin,b.factory,b.destination].map(v=>text(v,'',70)).filter(Boolean).join(' → '),
                progress:`เสร็จ ${Math.min(number(b.completed),number(b.total))}/${number(b.total)} เที่ยว`,
                stations:[['pickup','รับตู้','#0284C7'],['delivery','โรงงาน','#C2410C'],['return',String(b.mode).toUpperCase()==='IMPORT'?'คืนตู้':'ส่งตู้','#7E22CE']].map(([key,label,color])=>({label,color,
                    count:b.stations?.[key]?.total>0?`${number(b.stations[key].done)}/${number(b.stations[key].total)}`:'—'}))})),extra:Math.max(0,active.length-5)};
    }
    function flexMessage(customer,bookings,url){
        const data=cardData(customer,bookings);if(!data.bookingCount)return [];
        const label=(value,extra={})=>({type:'text',text:value,wrap:true,...extra});
        const metric=(name,value,color)=>({type:'box',layout:'vertical',flex:1,spacing:'xs',contents:[label(String(value),{size:'xl',weight:'bold',color}),label(name,{size:'xxs',color:'#64748B'})]});
        const body=[label(data.customer,{size:'lg',weight:'bold',color:'#123D43'}),
            {type:'box',layout:'horizontal',backgroundColor:'#F0FDF4',cornerRadius:'12px',paddingAll:'12px',spacing:'sm',contents:[metric('Booking',data.bookingCount,'#0F766E'),metric('เที่ยวเสร็จ',data.completed,'#059669'),metric('เที่ยวค้าง',data.pending,'#B45309')]},
            label(`ทั้งหมด ${data.total} เที่ยว · เสร็จแล้ว ${data.percent}%`,{size:'xs',color:'#475569'})];
        for(const item of data.items){
            body.push({type:'separator',color:'#E2E8F0'},
                {type:'box',layout:'vertical',spacing:'sm',contents:[
                    {type:'box',layout:'horizontal',spacing:'sm',contents:[label(item.booking,{size:'sm',weight:'bold',color:'#164E63',flex:3}),label(item.progress,{size:'xxs',color:'#047857',align:'end',flex:2})]},
                    label(item.detail,{size:'xxs',color:'#64748B'}),
                    ...(item.route?[label(item.route,{size:'xxs',color:'#475569'})]:[]),
                    {type:'box',layout:'horizontal',spacing:'sm',contents:item.stations.map(station=>({type:'box',layout:'vertical',flex:1,contents:[label(station.label,{size:'xxs',color:station.color}),label(station.count,{size:'sm',weight:'bold',color:station.color})]}))}
                ]});
        }
        if(data.extra)body.push(label(`อีก ${data.extra} Booking · ดูทั้งหมดในลิงก์`,{size:'xs',color:'#64748B'}));
        return [{type:'flex',altText:text(`TERN TMS · ${data.customer} · ${data.bookingCount} Booking · เสร็จ ${data.completed}/${data.total} เที่ยว · ค้าง ${data.pending} เที่ยว`,'',400),contents:{type:'bubble',size:'mega',
            header:{type:'box',layout:'vertical',backgroundColor:'#047857',paddingAll:'18px',spacing:'xs',contents:[label('TERN TMS',{size:'xs',color:'#D1FAE5',weight:'bold'}),label('สรุปงานขนส่ง',{size:'lg',weight:'bold',color:'#FFFFFF'})]},
            body:{type:'box',layout:'vertical',spacing:'md',paddingAll:'18px',contents:body},
            footer:{type:'box',layout:'vertical',spacing:'sm',paddingAll:'16px',contents:[{type:'button',style:'primary',color:'#047857',action:{type:'uri',label:'ดูความคืบหน้างาน',uri:url}},label('แตะดูข้อมูลล่าสุด · Booking ที่จบครบจะหยุดแสดง',{size:'xxs',color:'#64748B',align:'center'})]}}}];
    }
    function renderPreview(host,customer,bookings){
        const data=cardData(customer,bookings),d=host.ownerDocument;
        const node=(tag,caption,className)=>{const e=d.createElement(tag);if(caption!==undefined)e.textContent=caption;if(className)e.className=className;return e;};
        const card=node('div',undefined,'line-message-card'),header=node('div',undefined,'line-message-header');header.append(node('small','TERN TMS'),node('strong','สรุปงานขนส่ง'));
        const body=node('div',undefined,'line-message-body');body.append(node('h3',data.customer));
        const metrics=node('div',undefined,'line-message-metrics');
        for(const [caption,value]of [['Booking',data.bookingCount],['เที่ยวเสร็จ',data.completed],['เที่ยวค้าง',data.pending]]){const item=node('div');item.append(node('strong',value),node('small',caption));metrics.append(item);}
        body.append(metrics,node('p',`ทั้งหมด ${data.total} เที่ยว · เสร็จแล้ว ${data.percent}%`,'line-message-muted'));
        for(const item of data.items){
            const section=node('section',undefined,'line-message-booking'),heading=node('div',undefined,'line-message-booking-heading');heading.append(node('strong',item.booking),node('small',item.progress));
            section.append(heading,node('p',item.detail,'line-message-muted'));if(item.route)section.append(node('p',item.route,'line-message-route'));
            const stations=node('div',undefined,'line-message-stations');
            for(const station of item.stations){const part=node('div');part.style.color=station.color;part.append(node('small',station.label),node('strong',station.count));stations.append(part);}
            section.append(stations);body.append(section);
        }
        if(data.extra)body.append(node('p',`อีก ${data.extra} Booking · ดูทั้งหมดในลิงก์`,'line-message-muted'));
        const footer=node('div',undefined,'line-message-footer');footer.append(node('span','ดูความคืบหน้างาน →','line-message-cta'),node('small','แตะดูข้อมูลล่าสุด · Booking ที่จบครบจะหยุดแสดง'));
        card.append(header,body,footer);host.replaceChildren(card);
    }
    return {cardData,flexMessage,renderPreview};
});
