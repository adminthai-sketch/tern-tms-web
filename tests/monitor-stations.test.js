const test = require('node:test'), assert = require('node:assert/strict');
const {monitorMainStation,monitorStationSummary,monitorStageLabel} = require('../public/js/modules/booking/monitor-stations');
const {tmsOperationStage} = require('../public/js/modules/booking/operation-status');
const row = extra => ({order_id:'A',mode:'EXPORT',leg1_plate:'P',...extra});
test('Monitor has four main steps while detailed actual movement stays separate',()=>{
    const cases=[
        [{},'pickup','รอรับตู้'],
        [{leg1_completed:true},'delivery','รับตู้แล้ว'],
        [{leg1_completed:true,leg2_activity:'parked'},'delivery','จอดพัก'],
        [{leg1_completed:true,leg2_activity:'travelling'},'delivery','กำลังเดินทาง'],
        [{leg1_completed:true,confirmed_stops:[{stop_id:'S',segment:'after_pickup',position:0,completed:true,location:'ลาน A'}]},'delivery','ลาน A'],
        [{leg2_completed:true,leg3_activity:'parked'},'return','จอดพัก'],
        [{leg2_completed:true,leg3_activity:'waiting_unload'},'return','รอลงตู้'],
        [{leg3_completed:true},'completed','ปิดงาน']
    ];
    for(const [extra,station,label] of cases){const order=row(extra);assert.equal(monitorMainStation(order).key,station);assert.ok(tmsOperationStage(order).label.includes(label));}
});
test('Monitor counts each Order once, keeps future crews from closing work, and retains mode completion rules',()=>{
    const orders=[row({order_id:'P',leg3_plate:'FUTURE'}),row({order_id:'D',leg1_completed:true,container_2_no:'SECOND'}),
        row({order_id:'R',leg2_completed:true}),row({order_id:'C',leg3_completed:true}),row({order_id:'C',leg3_completed:true})];
    const summary=monitorStationSummary(orders);
    assert.deepEqual(summary.counts,{pickup:1,delivery:1,return:1,completed:1});
    assert.equal(Object.values(summary.counts).reduce((n,count)=>n+count,0),4);
    assert.equal(monitorMainStation(row({mode:'IMPORT',leg2_completed:true})).key,'return');
    assert.equal(monitorMainStation(row({mode:'TRANSFER',leg2_completed:true})).key,'completed');
    assert.equal(monitorMainStation(row({job_type:'DOMESTIC',mode:'',actual_load_date:'2026-12-10T12:00'})).key,'completed');
});

test('Monitor labels actual Return completion by mode without changing job completion or calling future work finished',()=>{
    for(const extra of [{leg3_completed:true},{actual_return_date:'2026-12-11T10:30:00'}]){
        const exported=row(extra),imported=row({...extra,mode:'IMPORT'});
        assert.equal(monitorStageLabel(exported),'ลงตู้เสร็จ');assert.equal(monitorStageLabel(imported),'คืนตู้เสร็จ');
        assert.equal(monitorMainStation(exported).key,'completed');
    }
    assert.match(monitorStageLabel(row({leg2_completed:true,leg3_activity:'waiting_unload'})),/รอลงตู้/);
    assert.notEqual(monitorStageLabel(row({leg3_plate:'PLANNED'})),'ลงตู้เสร็จ');
    assert.equal(monitorStageLabel(row({mode:'TRANSFER',leg2_completed:true})),'ปิดงาน');
    assert.equal(monitorStageLabel(row({overall_status:'ปิดงาน'})),'ปิดงาน');
});

test('Monitor summarizes four main columns and shows actual activity in each trip main-step cell',async()=>{
    const fs=require('node:fs'),{Window}=await import('happy-dom');
    const window=new Window({url:'http://tms.local/booking-monitor.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    const html=fs.readFileSync('public/booking-monitor.html','utf8');
    const innerText=Object.getOwnPropertyDescriptor(window.HTMLElement.prototype,'innerText');
    Object.defineProperty(window.HTMLElement.prototype,'innerText',{get:innerText.get,set(value){innerText.set.call(this,String(value));}});
    const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('let rawShipments'));
    window.document.write(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();
    await new Promise(resolve=>setTimeout(resolve,10));
    try{
        window.eval(fs.readFileSync('public/js/import-dates.js','utf8'));
        for(const file of ['operation-status','monitor-crew','monitor-stations','monitor-route'])window.eval(fs.readFileSync('public/js/modules/booking/'+file+'.js','utf8'));
        const orders=[row({order_id:'P'}),row({order_id:'D',leg1_completed:true,leg2_activity:'working',leg2_driver:'รับช่วง B',leg2_plate:'B',leg3_driver:'จัดรอ C',leg3_plate:'C',_confirmedCrew:{leg_no:2,plate:'B',driver:'รับช่วง B'}}),
            row({order_id:'R',leg2_completed:true,leg3_activity:'parked'}),row({order_id:'C',leg3_completed:true})].map(o=>({...o,booking_no:'BK',run_date:'2026-12-10'}));
        window.eval(script+'\ncurrentScope="all";rawShipments='+JSON.stringify(orders)+';processAndGroupData();');
        const d=window.document,parent=d.querySelector('#monitor-tbody > tr');
        assert.equal(parent.children.length,11);
        assert.deepEqual([...parent.children].slice(6,10).map(td=>td.firstChild.textContent.trim()),['1/4','1/4','1/4','1/4']);
        assert.equal(parent.children[8].querySelector('small').textContent,'ลงตู้เสร็จ');
        const detail=d.querySelector('#child-BK');
        const detailRows=[...detail.querySelectorAll('tbody tr')];
        assert.match(detailRows[1].children[4].textContent,/โรงงาน · กำลังบรรจุ/);
        assert.match(detailRows[2].children[4].textContent,/จอดพักพร้อมตู้/);
        assert.equal(detailRows[3].children[4].querySelector('.monitor-route-caption>span').textContent,'ลงตู้เสร็จ');
        assert.equal(detailRows[3].children[4].querySelectorAll('.monitor-route-step').length,3);
        assert.doesNotMatch(detail.textContent,/สถานะล่าสุด/);
        assert.match(detail.textContent,/รับช่วง B/);assert.doesNotMatch(detail.textContent,/จัดรอ C/);
        assert.equal(detail.querySelector('tbody tr').children.length,6);
        const master=d.querySelector('#monitor-operational-table > table'),child=detail.querySelector('.monitor-trip-table');
        assert.equal(master.querySelector('colgroup').children.length,11);assert.equal(child.querySelector('colgroup').children.length,11);
        const cells=[...detailRows[0].children];assert.equal(cells.slice(0,4).reduce((total,cell)=>total+cell.colSpan,0),6);
        assert.equal(cells[4].colSpan,3);assert.equal(cells.reduce((total,cell)=>total+cell.colSpan,0),11);
        assert.doesNotMatch(d.querySelector('main').textContent,/สถานะล่าสุด/);
        const tableBefore=d.getElementById('monitor-tbody').innerHTML;
        d.getElementById('filter-customer').value='ค่าที่กรองไว้';
        window.localStorage.setItem('tms_user','{"id":42}');
        window.eval(fs.readFileSync('public/js/modules/booking/monitor-controls.js','utf8'));
        d.dispatchEvent(new window.Event('DOMContentLoaded'));
        const toggle=d.getElementById('monitor-controls-toggle'),panel=d.getElementById('monitor-controls');
        toggle.click();assert.equal(panel.hidden,true);assert.equal(toggle.getAttribute('aria-expanded'),'false');
        assert.equal(window.localStorage.getItem('tms.monitor.controls:42'),'collapsed');
        assert.equal(d.getElementById('filter-customer').value,'ค่าที่กรองไว้');
        assert.equal(d.getElementById('monitor-tbody').innerHTML,tableBefore);
        toggle.click();assert.equal(panel.hidden,false);assert.equal(toggle.getAttribute('aria-expanded'),'true');
    }finally{await window.happyDOM.abort();}
});
