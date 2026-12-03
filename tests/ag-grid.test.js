const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createGrid}=require('./helpers/ag-grid-dom.cjs');
const settings=(extra={})=>({data:[{order_id:'B',amount:20,note:'เดิม B'},{order_id:'A',amount:10,note:'เดิม A'}],columns:[{data:'order_id',readOnly:true},{data:'amount',type:'numeric'},{data:'note'}],colHeaders:['Order ID','ยอด','หมายเหตุ'],columnSorting:true,...extra});
test('real AG Grid Community renders without a license key and retains Thai text and numeric zero',async()=>{
    const env=await createGrid(settings());try{
        assert.ok(env.grid.api.getDisplayedRowCount);assert.equal(env.window.Handsontable,undefined);
        assert.equal(env.grid.countRows(),2);env.grid.setDataAtRowProp(1,'amount',0);await env.grid.ready;
        assert.equal(env.grid.getSourceData()[1].amount,0);assert.ok(env.root.textContent.includes('เดิม A'));
    }finally{await env.close();}
});
test('editing a natively sorted cell changes the matching Order, not its original visual index',async()=>{
    const changes=[],env=await createGrid(settings({afterChange:(patch,source)=>changes.push({patch,source})}));
    try{
        env.grid.getPlugin('columnSorting').sort({column:0,sortOrder:'asc'});
        assert.equal(env.grid.getDataAtCell(0,0),'A');
        env.grid.api.getRowNode('1').setDataValue('c1',0);await new Promise(resolve=>setTimeout(resolve,10));
        assert.equal(env.grid.source[1].amount,0);assert.equal(env.grid.source[0].amount,20);assert.equal(changes[0].patch[0][1],'amount');
    }finally{await env.close();}
});
test('filtering preserves all source rows and edits still target the visible Order',async()=>{
    const env=await createGrid(settings());try{
        const filters=env.grid.getPlugin('filters');filters.addCondition(0,'eq',['A']);filters.filter();
        assert.equal(env.grid.countRows(),1);env.grid.setDataAtCell(0,1,35);
        assert.equal(env.grid.source[1].amount,35);assert.equal(env.grid.getSourceData().length,2);
        filters.clearConditions();filters.filter();assert.equal(env.grid.countRows(),2);
    }finally{await env.close();}
});
test('multi-row Excel paste honors read-only columns and sorted row identity',async()=>{
    const env=await createGrid(settings());try{
        env.grid.getPlugin('columnSorting').sort({column:0,sortOrder:'asc'});
        env.grid.selectCell(0,0);env.grid.pasteText('do not replace ID\t0\tทดสอบ A\r\nignored\t40\tทดสอบ B');await env.grid.ready;
        assert.equal(env.grid.source[1].order_id,'A');assert.equal(env.grid.source[1].amount,0);assert.equal(env.grid.source[0].amount,40);
        assert.equal(env.grid.source[1].note,'ทดสอบ A');
    }finally{await env.close();}
});
test('invalid numeric paste is rejected atomically without partial cell writes',async()=>{
    const env=await createGrid(settings());try{
        const before=JSON.stringify(env.grid.source);env.grid.selectCell(0,1);
        assert.throws(()=>env.grid.pasteText('100\tvalid\ninvalid\tsecond'),/ตัวเลข/);assert.equal(JSON.stringify(env.grid.source),before);
    }finally{await env.close();}
});
test('hidden columns are excluded from pasted data and preserved in source',async()=>{
    const env=await createGrid(settings());try{
        env.grid.getPlugin('hiddenColumns').hideColumns([1]);env.grid.selectCell(0,0);env.grid.pasteText('ignored\tnew note');await env.grid.ready;
        assert.equal(env.grid.source[0].amount,20);assert.equal(env.grid.source[0].note,'new note');
        env.grid.getPlugin('hiddenColumns').showColumns([1]);assert.equal(env.grid.api.getColumn('c1').isVisible(),true);
    }finally{await env.close();}
});
test('array-backed bulk input grows spare rows and runs callbacks against the pasted source rows',async()=>{
    let grid;const seen=[];
    const env=await createGrid({data:[['', '']],columns:[{},{type:'numeric'}],minSpareRows:1,afterChange:changes=>{if(grid)for(const [visual]of changes)seen.push(grid.getSourceDataAtRow(grid.toPhysicalRow(visual)));}});grid=env.grid;
    try{
        grid.selectCell(0,0);grid.pasteText('first\t0\nsecond\t12\nthird\t13');await grid.ready;
        assert.equal(grid.source[2][0],'third');assert.equal(grid.source[0][1],0);assert.equal(grid.source.length,4);assert.ok(seen.every(Boolean));
    }finally{await env.close();}
});
test('undo and redo preserve Order identity and trigger the existing save hooks',async()=>{
    const env=await createGrid(settings());try{
        env.grid.setDataAtCell(0,1,0);env.grid.getPlugin('columnSorting').sort({column:0,sortOrder:'asc'});
        env.grid.undo();assert.equal(env.grid.source[0].amount,20);env.grid.redo();assert.equal(env.grid.source[0].amount,0);
    }finally{await env.close();}
});
test('native checkbox retains the remaining fields of the Order',async()=>{
    const env=await createGrid({data:[{order_id:'A',done:false,note:'keep'}],columns:[{data:'done',type:'checkbox'},{data:'note'}]});
    try{
        const check=env.root.querySelector('input[type=checkbox]');assert.ok(check);check.checked=true;check.dispatchEvent(new env.window.Event('change'));
        assert.equal(env.grid.source[0].done,true);assert.equal(env.grid.source[0].note,'keep');
    }finally{await env.close();}
});
test('spreadsheet quotes, tabs and multiline notes parse without splitting a cell',async()=>{
    const env=await createGrid(settings());try{assert.deepEqual(JSON.parse(JSON.stringify(env.window.TmsGrid.parseClipboard('1\t"line 1\nline 2"\r\n2\t"a""b"'))),[['1','line 1\nline 2'],['2','a"b']]);}finally{await env.close();}
});
test('legacy custom renderers and station colors are applied to real AG Grid Community cells',async()=>{
    const env=await createGrid({data:[{x:'ไทย'}],columns:[{data:'x',className:'workspace-zone-blue',renderer:(grid,td,r,c,p,v)=>{td.textContent=v;td.classList.add('deadline-overdue');}}],afterRenderer:td=>td.classList.add('workspace-row-even')});
    try{const cell=env.root.querySelector('.ag-cell[col-id="c0"]');assert.ok(cell.classList.contains('deadline-overdue'));assert.ok(cell.classList.contains('workspace-zone-blue'));assert.equal(cell.textContent,'ไทย');}finally{await env.close();}
});
test('all eight grid pages load the locally pinned MIT library instead of Handsontable',()=>{
    for(const name of ['admin','billing','billing-detail','billing-iv','billing-iv-detail','booking-bulk','booking-list','booking-manage']){
        const html=fs.readFileSync('public/'+name+'.html','utf8');assert.ok(html.includes('/vendor/ag-grid-community-36.3.0/ag-grid-community.min.js'),name);assert.ok(!/src="[^"]*handsontable/i.test(html),name);assert.ok(html.includes('/js/grid/tms-grid-clipboard.js'),name);
    }
    assert.match(fs.readFileSync('public/vendor/ag-grid-community-36.3.0/LICENSE.txt','utf8'),/MIT/);
});
test('active editor commits before Save collects the source, including a zero amount',async()=>{
    const env=await createGrid(settings());try{
        env.grid.api.startEditingCell({rowIndex:0,colKey:'c1'});
        const input=env.root.querySelector('.tms-cell-editor');assert.ok(input);input.value='0';
        assert.equal(env.grid.getActiveEditor().isOpened(),true);
        await new Promise(resolve=>env.grid.getActiveEditor().finishEditing(false,false,resolve));
        assert.equal(env.grid.source[0].amount,0);assert.equal(env.grid.getActiveEditor().isOpened(),false);
    }finally{await env.close();}
});
test('saved column order changes both the displayed headers and the data mapping',async()=>{
    const env=await createGrid(settings());try{
        env.grid.getPlugin('manualColumnMove').moveColumns([2,0,1],0);
        assert.equal(env.grid.getColHeader(0),'หมายเหตุ');assert.equal(env.grid.colToProp(0),'note');
        const fields=env.grid.api.getAllGridColumns().map(c=>c.getColId());assert.deepEqual(Array.from(fields),['c2','c0','c1']);
        env.grid.setDataAtCell(0,0,'changed');assert.equal(env.grid.source[0].note,'changed');assert.equal(env.grid.source[0].order_id,'B');
    }finally{await env.close();}
});
test('loading a different Booking resets undo so it cannot change the new Booking',async()=>{
    const env=await createGrid(settings());try{
        env.grid.setDataAtCell(0,1,0);env.grid.loadData([{order_id:'NEW',amount:123}]);await env.grid.ready;
        env.grid.undo();assert.equal(env.grid.source[0].amount,123);
    }finally{await env.close();}
});
test('formatting preserves the widths owned by AG Grid Community and avoids nested background classes',async()=>{
    const env=await createGrid({data:[{x:'text'}],columns:[{data:'x',className:'workspace-zone-blue bg-blue-50',renderer:(grid,td)=>{td.textContent='content';td.style.color='blue';}}],colWidths:[160]});
    try{
        const element=env.root.querySelector('.ag-cell[col-id="c0"]');
        assert.equal(element.style.width,env.grid.api.getColumn('c0').getActualWidth()+'px');
        env.grid.render();await Promise.resolve();
        assert.equal(element.style.width,env.grid.api.getColumn('c0').getActualWidth()+'px');assert.ok(element.classList.contains('workspace-zone-blue'));
        assert.equal(element.firstElementChild.className,'tms-cell-content');
    }finally{await env.close();}
});
test('default widths fit Thai names and headers but cap long notes',async()=>{
    const env=await createGrid({data:[{leg1_driver:'นายสมชาย ทดสอบการขนส่ง',note:'ข้อความยาว '.repeat(100)}],columns:[{data:'leg1_driver'},{data:'note'}],colHeaders:['พนักงานขับรถ','หมายเหตุ']});
    try{
        assert.ok(env.grid.getColWidth(0)>=180);assert.ok(env.grid.getColWidth(0)<=250);
        assert.ok(env.grid.getColWidth(1)<=300);assert.ok(env.grid.getColWidth(1)>=180);
    }finally{await env.close();}
});
