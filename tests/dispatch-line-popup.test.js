const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
async function fixture(){
    const {Window}=await import('happy-dom');
    const w=new Window({url:'http://tms.local/booking-manage.html?booking=BK-A',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableIframePageLoading:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    const d=w.document;d.body.innerHTML='<button id="btn-customer-line-share">ส่งสรุปให้ลูกค้า</button><input id="grid-draft" value="ข้อมูลตารางเดิม">';
    const state={picked:[{customer_id:1,booking_no:'BK-B'},{customer_id:1,booking_no:'BK-A'},{customer_id:1,booking_no:'BK-A'}],all:[{customer_id:2,booking_no:'BK-OTHER'}],saved:true,saves:0,alerts:[],restored:[]};
    w.hotGridInstance={};w.workspaceSelected=new Set();w.workspaceExportRows=(_grid,scope)=>scope==='selected'?state.picked:state.all;
    w.saveGridChanges=async()=>{state.saves++;return typeof state.saved==='function'?state.saved():state.saved;};
    w.workspaceCaptureScroll=()=>({left:820,top:300});w.workspaceRestoreScroll=value=>state.restored.push(value);
    w.alert=value=>state.alerts.push(value);
    w.eval(fs.readFileSync('public/js/modules/booking/workspace-line-share.js','utf8'));
    const button=d.getElementById('btn-customer-line-share');button.focus();
    const flush=()=>new Promise(resolve=>setTimeout(resolve,10));
    return {w,d,state,button,flush,open:()=>w.openCustomerLineShare(),close:()=>w.happyDOM.abort()};
}
test('dispatch opens the existing share form in a modal with selected customer and deduplicated Bookings, without leaving the table',async()=>{
    const env=await fixture();try{
        const original=env.w.location.href;await env.open();
        const dialog=env.d.querySelector('dialog'),frame=dialog.querySelector('iframe'),url=new URL(frame.src);
        assert.equal(dialog.open,true);assert.equal(dialog.getAttribute('aria-labelledby'),'dispatch-line-share-title');
        assert.equal(url.pathname,'/line-share.html');assert.equal(url.searchParams.get('customer_id'),'1');assert.deepEqual(url.searchParams.getAll('booking'),['BK-A','BK-B']);assert.equal(url.searchParams.get('embed'),'dispatch');
        assert.equal(env.w.location.href,original);assert.equal(env.d.getElementById('grid-draft').value,'ข้อมูลตารางเดิม');
        assert.equal(env.state.saves,1);assert.equal(env.button.disabled,false);assert.equal(env.button.hasAttribute('aria-busy'),false);
        const full=dialog.querySelector('a');assert.equal(full.target,'_blank');assert.equal(new URL(full.href).searchParams.has('embed'),false);
        assert.equal(frame.getAttribute('allow'),'clipboard-write');assert.deepEqual(env.state.alerts,[]);
    }finally{await env.close();}
});
test('popup preserves save failure and single-customer guards and uses filtered rows when none are selected',async()=>{
    const env=await fixture();try{
        env.state.saved=false;await env.open();assert.equal(env.d.querySelector('dialog'),null);assert.match(env.state.alerts.pop(),/บันทึก/);
        env.state.saved=true;env.state.picked.push({customer_id:2,booking_no:'BK-C'});await env.open();assert.equal(env.d.querySelector('dialog'),null);assert.match(env.state.alerts.pop(),/ลูกค้าเดียวกัน/);
        env.state.picked=[];await env.open();const url=new URL(env.d.querySelector('iframe').src);assert.equal(url.searchParams.get('customer_id'),'2');assert.deepEqual(url.searchParams.getAll('booking'),['BK-OTHER']);
    }finally{await env.close();}
});
test('closing restores table focus and scroll, while reopening the same selection retains the existing share frame',async()=>{
    const env=await fixture();try{
        await env.open();const dialog=env.d.querySelector('dialog'),frame=dialog.querySelector('iframe'),source=frame.src;
        dialog.querySelector('button').click();await env.flush();assert.equal(dialog.open,false);assert.equal(env.d.activeElement,env.button);assert.deepEqual(env.state.restored,[{left:820,top:300}]);
        await env.open();assert.equal(dialog.open,true);assert.equal(dialog.querySelector('iframe'),frame);assert.equal(frame.src,source);assert.equal(env.d.querySelectorAll('dialog').length,1);
    }finally{await env.close();}
});
test('only the same-origin share frame can close the popup or mark a pending send, and pending work survives closing',async()=>{
    const env=await fixture();try{
        await env.open();const dialog=env.d.querySelector('dialog'),frame=dialog.querySelector('iframe'),source=frame.src;
        const child={};Object.defineProperty(frame,'contentWindow',{configurable:true,value:child});
        const message=(origin,source,data)=>env.w.dispatchEvent(new env.w.MessageEvent('message',{origin,source,data}));
        message('https://unrelated.example',child,{type:'tms:line-share-close'});assert.equal(dialog.open,true);
        message(env.w.location.origin,{}, {type:'tms:line-share-close'});assert.equal(dialog.open,true);
        message(env.w.location.origin,child,{type:'tms:line-share-busy',busy:true});
        message(env.w.location.origin,child,{type:'tms:line-share-close'});await env.flush();assert.equal(dialog.open,false);assert.equal(frame.isConnected,true);
        env.state.picked=[{customer_id:1,booking_no:'BK-NEXT'}];await env.open();assert.equal(dialog.open,true);assert.equal(frame.src,source);assert.match(env.state.alerts.pop(),/กำลังดำเนินการ/);
        message(env.w.location.origin,child,{type:'tms:line-share-busy',busy:false});dialog.close();await env.flush();await env.open();assert.deepEqual(new URL(frame.src).searchParams.getAll('booking'),['BK-NEXT']);
    }finally{await env.close();}
});
test('repeated clicks while saving do not duplicate the save or popup',async()=>{
    const env=await fixture();try{
        let finish;env.state.saved=()=>new Promise(resolve=>finish=resolve);
        const pending=env.open();assert.equal(env.button.disabled,true);await env.open();assert.equal(env.state.saves,1);
        finish(true);await pending;assert.equal(env.d.querySelectorAll('dialog').length,1);assert.equal(env.button.disabled,false);
    }finally{await env.close();}
});
