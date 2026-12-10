const test = require('node:test'), assert = require('node:assert/strict');
const {monitorMainStation,monitorStationSummary} = require('../public/js/modules/booking/monitor-stations');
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

test('rendered Monitor shows only main stations and retains the confirmed driver',async()=>{
    const fs=require('node:fs'),{Window}=await import('happy-dom');
    const window=new Window({url:'http://tms.local/booking-monitor.html',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    const html=fs.readFileSync('public/booking-monitor.html','utf8');
    const innerText=Object.getOwnPropertyDescriptor(window.HTMLElement.prototype,'innerText');
    Object.defineProperty(window.HTMLElement.prototype,'innerText',{get:innerText.get,set(value){innerText.set.call(this,String(value));}});
    const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('let rawShipments'));
    window.document.write(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();
    await new Promise(resolve=>setTimeout(resolve,10));
    try{
        for(const file of ['operation-status','monitor-crew','monitor-stations'])window.eval(fs.readFileSync('public/js/modules/booking/'+file+'.js','utf8'));
        const orders=[row({order_id:'P'}),row({order_id:'D',leg1_completed:true,leg2_activity:'working',leg2_driver:'รับช่วง B',leg2_plate:'B',leg3_driver:'จัดรอ C',leg3_plate:'C',_confirmedCrew:{leg_no:2,plate:'B',driver:'รับช่วง B'}}),
            row({order_id:'R',leg2_completed:true,leg3_activity:'parked'}),row({order_id:'C',leg3_completed:true})].map(o=>({...o,booking_no:'BK',run_date:'2026-12-10'}));
        window.eval(script+'\ncurrentScope="all";rawShipments='+JSON.stringify(orders)+';processAndGroupData();');
        const d=window.document,parent=d.querySelector('#monitor-tbody > tr');
        assert.equal(parent.children.length,11);
        assert.deepEqual([...parent.children].slice(6,10).map(td=>td.textContent.trim()),['1','1','1','1']);
        const detail=d.querySelector('#child-BK');
        assert.match(detail.textContent,/DELIVERY/);assert.doesNotMatch(detail.textContent,/กำลังบรรจุ|จอดพัก|สถานะล่าสุด/);
        assert.match(detail.textContent,/รับช่วง B/);assert.doesNotMatch(detail.textContent,/จัดรอ C/);
        assert.equal(detail.querySelector('tbody tr').children.length,6);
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
