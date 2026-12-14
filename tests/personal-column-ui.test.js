const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const M=require('../public/js/modules/booking/column-layout-model');
const read=name=>fs.readFileSync('public/js/modules/booking/'+name+'.js','utf8');
async function setup(saved=null){
    const {Window}=await import('happy-dom'),window=new Window({url:'http://tms.local',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    window.document.body.innerHTML='<div id="dispatch-toolbar-actions"></div><div id="dispatch-container-section"></div><div id="dispatch-containers"><div data-position="2"><input></div></div>';
    await new Promise(r=>setTimeout(r,10));window.localStorage.setItem('tms_user','{"id":7}');
    const rows=[{order_id:'A',container_1_no:'A',seal_1_no:'KEEP',tare_1:100,max_gross_1:200},{order_id:'B',container_2_no:'EXISTING'}],calls=[],alerts=[],opened=[];let failing=false;
    const grid={getSourceData:()=>rows,getSourceDataAtRow:p=>rows[p],toPhysicalRow:v=>1-v,toVisualRow:p=>1-p,getActiveEditor:()=>null,getSelectedLast:()=>[1,0]};
    window.hotGridInstance=grid;window.alert=value=>alerts.push(value);window.openDispatchModal=visual=>opened.push(visual);window.addDispatchSecondContainer=()=>opened.push('add');window.workspaceHasSecondContainer=row=>!!row.container_2_no;
    window.document.getElementById('dispatch-container-section').scrollIntoView=()=>{};
    window.workspaceRefresh=()=>{window.workspaceBuildColumns();};
    window.fetch=async(url,options={})=>{
        calls.push({url,options});
        if(options.method==='PUT')return {ok:!failing,json:async()=>failing?{success:false,message:'บันทึกไม่สำเร็จจริง'}:{success:true,layout:JSON.parse(options.body).layout}};
        return {ok:true,json:async()=>({success:true,available:true,layout:saved})};
    };
    const gridPrefix=read('workspace-grid').split('initContainerHandsontable =')[0];
    window.eval(read('column-layout-model')+'\n'+gridPrefix+'\n'+read('workspace-tabs')+'\n'+read('workspace-persistence')+'\n'+read('workspace-layout-dialog')+'\n'+read('workspace-layout')+
        '\nwindow.layoutTest={state:workspaceLayoutState,dirty:workspaceDirty,selected:workspaceSelected,view:()=>workspaceView};');
    window.dispatchEvent(new window.Event('DOMContentLoaded'));const flush=()=>new Promise(r=>setTimeout(r,20));await flush();
    return {window,d:window.document,rows,grid,calls,alerts,opened,flush,fail:()=>failing=true,close:()=>window.happyDOM.abort()};
}
test('default grid restores editable Seal/Tare/Max while container 2 stays in its modal and existing data remain available',async()=>{
    const env=await setup();try{
        const fields=env.window.workspaceBuildColumns().fields.map(([key])=>key);
        for(const key of ['seal_1_no','tare_1','max_gross_1'])assert.ok(fields.includes(key));
        assert.ok(!fields.includes('_container2'));
        assert.ok(fields.includes('container_1_no'));assert.ok(fields.includes('_container_status'));
        const before=env.window.workspaceColumns.map(([key])=>key).join(',');assert.ok(env.window.workspaceBuildColumns(true).fields.some(([key])=>key==='seal_1_no'));
        assert.equal(env.window.workspaceColumns.map(([key])=>key).join(','),before);assert.equal(env.rows[0].seal_1_no,'KEEP');
        assert.ok(env.d.getElementById('dispatch-second-container'));assert.equal(env.window.layoutTest.state.dirty,false);
        assert.equal(env.window.saveGridSettings,env.window.workspaceSaveColumnLayout);
    }finally{await env.close();}
});

test('the legacy reset control opens the personal layout editor and no longer clears an unrelated layout',async()=>{
    const env=await setup(),{window:w,d}=env;try{
        const host=d.createElement('div'),button=d.createElement('button');button.setAttribute('onclick','saveGridSettings()');host.append(button);d.body.append(host);
        const source=read('manage'),body=source.slice(source.indexOf('function setupGridControlButtons()'),source.indexOf('async function loadFleetData()'));
        let opened=0;w.workspaceOpenColumnLayout=()=>opened++;w.eval(body);w.setupGridControlButtons();
        assert.equal(button.hidden,true);[...host.querySelectorAll('button')].find(item=>item!==button).click();await env.flush();assert.equal(opened,1);
        assert.ok(env.calls.every(call=>call.url==='/api/dispatch/column-layout'));
    }finally{await env.close();}
});

test('older saved layouts place restored container fields next to the container number',async()=>{
    const env=await setup({...M.empty(),order:['container_1_no','_container_status','leg1_plate']});
    try{
        const fields=env.window.workspaceBuildColumns().fields.map(([key])=>key),start=fields.indexOf('container_1_no');
        assert.deepEqual(Array.from(fields.slice(start,start+4)),['container_1_no','seal_1_no','tare_1','max_gross_1']);
    }finally{await env.close();}
});
test('account layout survives reload and save, preserves dirty shipment data, and failures retain layout edits',async()=>{
    const layout={...M.empty(),order:['leg2_plate','leg1_plate'],hidden:['leg2_driver'],widths:{leg2_plate:275},groups:{pickup:false}};
    const env=await setup(layout);try{
        const {window:w}=env;assert.equal(w.layoutTest.view().pickup,false);assert.equal(w.workspaceLayoutWidth('leg2_plate',110),275);
        assert.ok(!w.workspaceBuildColumns().fields.some(([key])=>key==='leg2_driver'));
        w.layoutTest.dirty.set('A',{order_id:'A',leg2_driver:'UNSAVED DRIVER'});
        await w.workspaceApplyColumnLayout({...layout,widths:{leg2_plate:300}});assert.equal(w.layoutTest.dirty.size,1);
        assert.equal(await w.workspaceSaveColumnLayout(),true);const saved=JSON.parse(env.calls.find(c=>c.options.method==='PUT').options.body);
        assert.equal(saved.layout.widths.leg2_plate,300);assert.equal(saved.userId,undefined);assert.equal(w.layoutTest.state.dirty,false);assert.equal(w.layoutTest.dirty.size,1);
        assert.ok(env.calls.every(c=>c.url==='/api/dispatch/column-layout')); // no implicit shipment save
        env.fail();w.workspaceRememberColumnWidth({colToProp:()=> 'leg2_plate'},330,5);assert.equal(await w.workspaceSaveColumnLayout(),false);
        assert.equal(w.workspaceLayoutWidth('leg2_plate',110),330);assert.equal(w.layoutTest.state.dirty,true);assert.match(env.d.getElementById('dispatch-layout-status').textContent,/ไม่สำเร็จจริง/);
    }finally{await env.close();}
});
test('column dialog hides fields, applies order and resets to current defaults without touching shipment edits',async()=>{
    const env=await setup(),{window:w,d}=env;try{
        w.workspaceOpenColumnLayout();let dialog=d.getElementById('dispatch-column-dialog');assert.ok(dialog.open);
        const row=[...dialog.querySelectorAll('.column-dialog-row')].find(row=>row.querySelector('strong').textContent==='ทะเบียนรถไปโรงงาน');
        const visibility=row.querySelector('input[type=checkbox]');visibility.click();row.querySelector('input[type=number]').value='290';row.querySelector('input[type=number]').dispatchEvent(new w.Event('input'));
        [...dialog.querySelectorAll('button')].find(b=>b.textContent==='ใช้มุมมองนี้').click();await env.flush();
        assert.ok(!w.workspaceBuildColumns().fields.some(([key])=>key==='leg2_plate'));assert.equal(w.workspaceLayoutWidth('leg2_plate',110),290);
        w.workspaceOpenColumnLayout();dialog=d.getElementById('dispatch-column-dialog');[...dialog.querySelectorAll('button')].find(b=>b.textContent==='คืนค่าเริ่มต้น').click();
        [...dialog.querySelectorAll('button')].find(b=>b.textContent==='ใช้มุมมองนี้').click();await env.flush();
        assert.ok(w.workspaceBuildColumns().fields.some(([key])=>key==='leg2_plate'));assert.equal(w.workspaceLayoutWidth('leg2_plate',110),110);assert.ok(Object.values(w.layoutTest.view()).every(v=>v===true));
        assert.equal(w.layoutTest.state.dirty,true);assert.ok(!w.workspaceBuildColumns().fields.some(([key])=>key==='_container2'));
    }finally{await env.close();}
});
test('top container 2 action targets one selected Order after sorting and avoids creating a duplicate container or Order',async()=>{
    const env=await setup(),{window:w}=env;try{
        w.layoutTest.selected.add('B');await w.workspaceOpenSelectedSecondContainer();assert.deepEqual(env.opened,[0,'add']);
        env.opened.length=0;w.layoutTest.selected.clear();w.layoutTest.selected.add('A');await w.workspaceOpenSelectedSecondContainer();assert.deepEqual(env.opened,[1,'add']);assert.equal(env.rows.length,2);
        w.layoutTest.selected.add('B');await w.workspaceOpenSelectedSecondContainer();assert.match(env.alerts.at(-1),/1 เที่ยว/);assert.equal(env.opened.length,2);
    }finally{await env.close();}
});

test('late load or save responses never overwrite a newer layout edit',async()=>{
    const env=await setup(),{window:w}=env;try{
        const waiting=[];w.fetch=async()=>new Promise(resolve=>waiting.push(resolve));
        const first=w.workspaceLoadColumnLayout(),second=w.workspaceLoadColumnLayout();
        waiting[1]({ok:true,json:async()=>({success:true,available:true,layout:{...M.empty(),widths:{leg2_plate:270}}})});await second;
        waiting[0]({ok:true,json:async()=>({success:true,available:true,layout:{...M.empty(),widths:{leg2_plate:120}}})});await first;
        assert.equal(w.workspaceLayoutWidth('leg2_plate',110),270);
        let complete;w.fetch=async(url,options)=>new Promise(resolve=>complete=()=>resolve({ok:true,json:async()=>({success:true,layout:JSON.parse(options.body).layout})}));
        const save=w.workspaceSaveColumnLayout();await env.flush();w.workspaceRememberColumnWidth({colToProp:()=> 'leg2_plate'},330,4);complete();assert.equal(await save,true);
        assert.equal(w.workspaceLayoutWidth('leg2_plate',110),330);assert.equal(w.layoutTest.state.dirty,true);
    }finally{await env.close();}
});

test('each station and subsection keeps independent column order visibility and widths after saving and reopening',async()=>{
    const env=await setup(),{window:w,d}=env;let saved;
    try{
        await w.workspaceSelectTab('container');
        assert.ok(w.workspaceBuildColumns().fields.some(([key])=>key==='seal_1_no'));
        w.workspaceRememberColumnWidth({colToProp:()=> 'seal_1_no'},235,4);
        const layout={...M.empty(),order:['max_gross_1','container_1_no','seal_1_no','tare_1'],hidden:['tare_1'],widths:{seal_1_no:235}};
        await w.workspaceApplyColumnLayout(layout);
        assert.ok(!w.workspaceBuildColumns().fields.some(([key])=>key==='tare_1'));
        const order=w.workspaceBuildColumns().fields.map(([key])=>key);assert.ok(order.indexOf('max_gross_1')<order.indexOf('container_1_no'));
        await w.workspaceSelectTab('pickup');
        assert.equal(w.workspaceLayoutWidth('seal_1_no',110),110);
        w.workspaceRememberColumnWidth({colToProp:()=> 'leg1_plate'},280,4);
        w.workspaceOpenColumnLayout();const dialog=d.getElementById('dispatch-column-dialog');
        assert.match(dialog.querySelector('h2').textContent,/รับตู้/);
        assert.ok(![...dialog.querySelectorAll('strong')].some(item=>item.textContent==='SEAL'));
        dialog.close();
        await w.workspaceSelectTab('factory','delivery');w.workspaceRememberColumnWidth({colToProp:()=> 'leg2_appointment'},300,4);
        await w.workspaceSelectTab('factory','crew_delivery');assert.equal(w.workspaceLayoutWidth('leg2_appointment',170),170);
        await w.workspaceSelectTab('overview');assert.equal(w.workspaceLayoutWidth('leg1_plate',110),110);
        assert.ok(w.workspaceBuildColumns().fields.some(([key])=>key==='tare_1'));
        assert.equal(await w.workspaceSaveColumnLayout(),true);
        saved=JSON.parse(env.calls.find(call=>call.options.method==='PUT').options.body).layout;
        assert.equal(saved.views.container_container.widths.seal_1_no,235);assert.equal(saved.views.pickup_pickup.widths.leg1_plate,280);
    }finally{await env.close();}
    const reopened=await setup(saved);try{
        await reopened.window.workspaceSelectTab('container');
        assert.equal(reopened.window.workspaceLayoutWidth('seal_1_no',110),235);
        assert.ok(!reopened.window.workspaceBuildColumns().fields.some(([key])=>key==='tare_1'));
    }finally{await reopened.close();}
});
