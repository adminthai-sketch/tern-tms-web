const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {loadPage}=require('./helpers/ag-grid-page.cjs');

for(const page of ['billing','billing-detail','billing-iv','billing-iv-detail'])test(`${page} renders its actual columns and rows without a trial licence`,async()=>{
    const env=await loadPage(page);
    try{
        assert.equal(env.errors.length,0,env.errors.join('\n'));
        assert.ok(env.created.some(grid=>!grid.destroyed),'expected a working Community table');
        assert.ok(env.window.document.querySelector('.ag-root'));
        const html=fs.readFileSync(`public/${page}.html`,'utf8');
        assert.ok(!html.includes('handsontable'));
        assert.ok(html.includes('/vendor/ag-grid-community-36.3.0/'));
        assert.equal(env.writes.length,0,'opening a billing page must not write');
    }finally{await env.close();}
});

test('billing commits the open numeric editor before Save, preserves zero and reports a failed write truthfully',async()=>{
    const env=await loadPage('billing-detail');
    try{
        const grid=env.created.find(grid=>!grid.destroyed),writes=[];
        env.window.fetch=async(url,options={})=>{
            if(options.method==='POST')writes.push(JSON.parse(options.body));
            return {ok:false,status:500,json:async()=>({success:false,message:'จำลองบันทึกล้มเหลว'})};
        };
        grid.api.startEditingCell({rowIndex:0,colKey:'c10'});
        const input=env.window.document.querySelector('.tms-cell-editor');assert.ok(input);
        input.value='0';
        await env.window.saveDetailBillingChanges();
        assert.equal(writes.length,1);assert.equal(writes[0].data[0].port_pass_fee,0);
        assert.equal(writes[0].data[0].order_id,'ORD-TEST');
        assert.ok(env.errors.some(message=>message.includes('บันทึกล้มเหลว')));
        assert.ok(!env.errors.some(message=>message.startsWith('✅')));
        assert.equal(grid.getSourceData()[0].port_pass_fee,0,'failed saves retain the editable value');
    }finally{await env.close();}
});

test('editing after a billing filter selects and updates the correct Order',async()=>{
    const env=await loadPage('billing-detail');
    try{
        const grid=env.created.find(grid=>!grid.destroyed);
        const rows=[{order_id:'ORD-A',booking_no:'BK-TEST',port_pass_fee:10,_selected:false},
            {order_id:'ORD-B',booking_no:'BK-TEST',port_pass_fee:20,_selected:false}];
        grid.loadData(rows);grid.getPlugin('hiddenRows').hideRows([0]);grid.render();
        await new Promise(resolve=>setTimeout(resolve,10));
        assert.equal(grid.getDataAtRowProp(0,'order_id'),'ORD-B');
        grid.setDataAtRowProp(0,'port_pass_fee',0,'edit');
        assert.equal(rows[0].port_pass_fee,10);assert.equal(rows[0]._selected,false);
        assert.equal(rows[1].port_pass_fee,0);assert.equal(rows[1]._selected,true);
    }finally{await env.close();}
});

test('invalid numeric input prevents the save request and leaves the editor open',async()=>{
    const env=await loadPage('billing-detail');
    try{
        const grid=env.created.find(grid=>!grid.destroyed);let calls=0;
        env.window.fetch=async()=>{calls++;throw Error('no write expected');};
        grid.api.startEditingCell({rowIndex:0,colKey:'c10'});
        env.window.document.querySelector('.tms-cell-editor').value='ไม่ใช่ตัวเลข';
        await env.window.saveDetailBillingChanges();
        assert.equal(calls,0);assert.equal(grid.getActiveEditor().isOpened(),true);
        assert.ok(env.errors.some(message=>message.includes('กรุณาตรวจข้อมูล')));
    }finally{await env.close();}
});

test('a successful billing save sends edited values and reopening displays the saved zero',async()=>{
    const env=await loadPage('billing-detail');
    try{
        const grid=env.created.find(grid=>!grid.destroyed);let saved;
        env.window.fetch=async(url,options={})=>{
            if(options.method==='POST')saved=JSON.parse(options.body).data;
            return {ok:true,status:200,json:async()=>({success:true,data:saved||grid.getSourceData()})};
        };
        grid.api.startEditingCell({rowIndex:0,colKey:'c10'});
        env.window.document.querySelector('.tms-cell-editor').value='0';
        await env.window.saveDetailBillingChanges();
        assert.equal(saved[0].port_pass_fee,0);assert.equal(saved[0].order_id,'ORD-TEST');
        assert.ok(env.errors.some(message=>message.startsWith('✅')));
        const reopened=env.created.find(item=>!item.destroyed);await reopened.ready;
        assert.equal(reopened.getDataAtRowProp(0,'port_pass_fee'),0);
    }finally{await env.close();}
});
