const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {InvoicePrintColumnModel,normalizePrintColumns,invoicePrintColumnDefinitions:defs}=require('../public/js/modules/billing/print-column-model');
test('print columns support legacy customer settings and sanitize saved order, widths and hidden columns',()=>{
    const legacy=normalizePrintColumns({'chk-driver':false,'chk-tax':false});
    assert.ok(legacy.hidden.includes('driver'));assert.ok(legacy.hidden.includes('tax_port'));
    const saved=normalizePrintColumns({print_columns_v1:{order:['trip','bad','trip'],hidden:['bad'],widths:{trip:120,plate:-1}}});
    assert.equal(saved.order[0],'trip');assert.equal(saved.order.length,20);assert.equal(saved.widths.trip,120);assert.equal(saved.widths.plate,55);
    const model=new InvoicePrintColumnModel();for(const column of defs)model.show(column.key,false);
    assert.equal(model.visible.length,1);assert.equal(model.show(model.visible[0],false),false);
});
async function page(){
    const {Window}=await import('happy-dom');
    const w=new Window({url:'http://tms.local/print-invoice.html?iv=TEST',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    const html=fs.readFileSync('public/print-invoice.html','utf8');
    w.document.write(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));w.document.close();await new Promise(resolve=>setTimeout(resolve,10));
    const descriptor=Object.getOwnPropertyDescriptor(w.HTMLElement.prototype,'innerText');
    Object.defineProperty(w.HTMLElement.prototype,'innerText',{get:descriptor.get,set(value){descriptor.set.call(this,String(value));}});
    const posts=[],alerts=[];let savedLayout=null,fail=false;
    const rows=[{order_id:'A',customer_id:3,customer_name:'Customer',booking_no:'BK',run_date:'2026-12-12',iv_no:'TEST',ar_no:'AR1',trip_fee:1000,port_pass_fee:107,deposit_fee:20,lift_fee:214,shore_fee:321,gross_weight:500,
        container_1_no:'CONT1',job_name:'JOB',additional_revenue:[{type:'OT',amount:50,note:'NOTE'}]}];
    w.alert=message=>alerts.push(message);w.setTimeout=()=>0;
    w.fetch=async(url,options={})=>{
        if(options.method==='POST'){const body=JSON.parse(options.body);posts.push(body);if(!fail)savedLayout=body.layout;
            return {ok:!fail,json:async()=>({success:!fail,message:fail?'offline':'saved'})};}
        return {ok:true,json:async()=>({success:true,data:rows.map(row=>({...row,invoice_layout:savedLayout}))})};
    };
    for(const file of ['print-column-model','print-columns','print-invoice'])w.eval(fs.readFileSync('public/js/modules/billing/'+file+'.js','utf8'));
    w.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(resolve=>setImmediate(resolve));
    return {w,posts,alerts,get saved(){return savedLayout;},set fail(value){fail=value;},close:()=>w.happyDOM.abort()};
}
const visibleKeys=row=>[...row.children].filter(cell=>!cell.hidden).map(cell=>cell.dataset.printColumn);
test('reordering and hiding columns keeps header, data and monetary totals aligned and unchanged before print',async()=>{
    const p=await page(),w=p.w,d=w.document;
    try{
        const before=d.getElementById('sum-amount').textContent,table=d.getElementById('detail-table');
        assert.equal(before,'1,000.00');assert.equal(table.querySelectorAll('tbody tr').length,1);
        const layout={print_columns_v1:{order:['trip','plate','seq'],hidden:['driver','tax_lift'],widths:{trip:150}}};
        w.invoicePrintColumns.load(layout);w.dispatchEvent(new w.Event('beforeprint'));
        const head=table.querySelector('thead tr'),body=table.querySelector('tbody tr'),foot=table.tFoot.lastElementChild;
        assert.deepEqual(visibleKeys(head),visibleKeys(body));assert.deepEqual(visibleKeys(head),visibleKeys(foot));
        assert.deepEqual(visibleKeys(head).slice(0,3),['trip','plate','seq']);
        assert.equal(foot.querySelector('[data-print-column="trip"]').textContent,'1,000.00');
        assert.equal(foot.querySelector('[data-print-column="port"]').textContent,'107.00');
        assert.equal(d.getElementById('sum-amount').textContent,before);assert.match(d.getElementById('print-extra-revenue').textContent,/50.00/);
        assert.equal(d.getElementById('invoice-print-total-label').colSpan,18);
        assert.equal(table.querySelectorAll('colgroup col').length,18);
        const tax=d.getElementById('chk-tax');assert.equal(tax.indeterminate,true);
        tax.checked=false;w.toggleColumn('col-tax','chk-tax');assert.equal(w.invoicePrintColumns.snapshot().hidden.filter(key=>key.startsWith('tax_')).length,3);
    }finally{await p.close();}
});
test('column controls change the preview, save customer layout and reload it without changing invoice values',async()=>{
    const p=await page(),w=p.w,d=w.document;
    try{
        d.getElementById('invoice-print-columns-open').click();
        d.querySelector('[data-column-key="date"] .invoice-column-up').click();
        const row=d.querySelector('[data-column-key="driver"]'),check=row.querySelector('input[type=checkbox]');check.checked=false;check.dispatchEvent(new w.Event('change'));
        const width=d.querySelector('[data-column-key="trip"] input[type=number]');width.value='120';width.dispatchEvent(new w.Event('change'));
        await w.saveLayoutToCustomer();assert.equal(p.posts[0].customer_id,3);assert.equal(p.saved.print_columns_v1.order[0],'date');assert.ok(p.saved.print_columns_v1.hidden.includes('driver'));
        w.invoicePrintColumns.load({});w.applyCustomerLayout(p.saved);
        assert.equal(w.invoicePrintColumns.snapshot().widths.trip,120);assert.equal(w.invoicePrintColumns.snapshot().order[0],'date');
        p.fail=true;await w.saveLayoutToCustomer();assert.match(p.alerts.at(-1),/offline/);assert.equal(d.getElementById('btn-save-layout').disabled,false);
    }finally{await p.close();}
});
