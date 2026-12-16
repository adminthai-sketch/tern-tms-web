const test=require('node:test'),assert=require('node:assert/strict');
const message=require('../public/js/line-message'),{flexMessage}=require('../lib/line-monitor');
const booking={booking_no:'BK-A',mode:'EXPORT',run_date:'2026-12-16',origin:'ลาน A',factory:'โรงงาน ABC',destination:'ท่าเรือ B',total:10,completed:8,closed:false,
    stations:{pickup:{done:10,total:10},delivery:{done:9,total:10},return:{done:8,total:10}},trip_fee:99999,iv_no:'INTERNAL-IV',orders:[{driver:'PRIVATE-DRIVER'}]};
test('LINE Flex card summarizes pending work and station progress with the existing customer URL and no internal fields',()=>{
    const url='https://example.com/customer-monitor.html#opaque',payload=flexMessage('ลูกค้า ABC',[booking,{...booking,booking_no:'CLOSED',closed:true}],url)[0];
    assert.equal(payload.type,'flex');assert.match(payload.altText,/ค้าง 2 เที่ยว/);assert.equal(payload.contents.header.backgroundColor,'#047857');
    assert.equal(payload.contents.footer.contents[0].action.uri,url);assert.equal(payload.contents.footer.contents[0].action.type,'uri');
    const json=JSON.stringify(payload);for(const expected of ['16/12/2026','โรงงาน ABC','รับตู้','10/10','9/10','8/10','สรุปงานขนส่ง'])assert.ok(json.includes(expected),expected);
    assert.doesNotMatch(json,/99999|INTERNAL-IV|PRIVATE-DRIVER|CLOSED/);
    assert.throws(()=>flexMessage('ABC',[{...booking,closed:true}],url),/จบครบ/);
});
test('large selections keep accurate totals and a bounded five-Booking card below LINE bubble size limits',()=>{
    const rows=Array.from({length:50},(_,i)=>({...booking,booking_no:'BOOKING-'+i+'-ย'.repeat(20),origin:'ท'.repeat(200),factory:'ร'.repeat(200),destination:'ง'.repeat(200)}));
    const data=message.cardData('ลูกค้า',rows);assert.deepEqual([data.bookingCount,data.total,data.completed,data.pending,data.extra],[50,500,400,100,45]);assert.equal(data.items.length,5);
    const payload=flexMessage('ลูกค้า'.repeat(100),rows,'https://example.com/customer-monitor.html#opaque')[0];assert.ok(Buffer.byteLength(JSON.stringify(payload.contents))<30000);
    function validate(node){if(!node||typeof node!=='object')return;if(node.type==='text')assert.ok(typeof node.text==='string'&&node.text.length>0);for(const child of Object.values(node))if(Array.isArray(child))child.forEach(validate);else if(child&&typeof child==='object')validate(child);}
    validate(payload);assert.match(JSON.stringify(payload),/อีก 45 Booking/);
});
test('preview uses the same card model and treats customer and Booking names as text',async()=>{
    const {Window}=await import('happy-dom'),w=new Window();try{
        const host=w.document.createElement('div'),name='<img src=x onerror=alert(1)>';
        message.renderPreview(host,name,[{...booking,mode:'IMPORT',booking_no:'<script>BAD</script>'}]);
        assert.equal(host.querySelector('img,script'),null);assert.ok(host.textContent.includes(name));assert.match(host.textContent,/คืนตู้/);assert.match(host.textContent,/เสร็จแล้ว 80%/);
        assert.deepEqual([...host.querySelectorAll('.line-message-metrics strong')].map(e=>e.textContent),['1','8','2']);
    }finally{await w.happyDOM.abort();}
});
