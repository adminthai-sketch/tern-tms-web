const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {validate,sizesAfterAdd}=require('../lib/booking-order-create');
const read=file=>fs.readFileSync(file,'utf8');
test('adding trips validates quantity/size and extends mixed-size totals without changing the existing list',()=>{
    const body={request_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',quantity:2,container_size:'20dc'};
    assert.equal(validate(body).container_size,'20DC');
    for(const quantity of [0,1.5,101,'2'])assert.throws(()=>validate({...body,quantity}));
    assert.throws(()=>validate({...body,container_size:''}));assert.throws(()=>validate({...body,request_id:'x'}));
    const b={container_count:4,container_size:'40HC',container_list:[{qty:4,size:'40HC'}]};
    assert.deepEqual(sizesAfterAdd(b,validate(body)),[{qty:4,size:'40HC'},{qty:2,size:'20DC'}]);assert.equal(b.container_list.length,1);
    assert.deepEqual(sizesAfterAdd(b,{quantity:2,container_size:'40HC'}),[{qty:6,size:'40HC'}]);
});
function route(pool){
    const routes={},permissions=[];const router={post:(path,...handlers)=>routes[path]=handlers.at(-1)};
    vm.runInNewContext(read('routes/booking-orders.js'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?pool:name==='../lib/session'?{requireAnyPermission:values=>{permissions.push(...values);return ()=>{};}}:require('../lib/booking-order-create')});
    return {handler:routes['/dispatch/bookings/:bookingNo/orders'],permissions};
}
test('new trip API rolls back and releases on late writes and never reports a failed save as success',async()=>{
    const calls=[];let released=0;
    const query=async(sql)=>{calls.push(sql);if(sql.includes('FROM dispatch_document_audit'))return {rows:[]};if(sql.startsWith('SELECT * FROM bookings'))return {rows:[{id:1,run_date:'2026-12-18',container_count:4,container_size:'40HC'}]};if(sql.includes('SELECT order_id FROM shipment_operations'))return {rows:[]};if(sql.startsWith('INSERT INTO financials'))throw Error('finance insertion failed');return {rows:[]};};
    const env=route({connect:async()=>({query,release(){released++;}})}),response={code:200,status(code){this.code=code;return this;},json(body){this.body=body;}};
    await env.handler({params:{bookingNo:'BK'},body:{request_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',quantity:1,container_size:'40HC'},sessionUser:{id:1}},response);
    assert.deepEqual(env.permissions,['dispatch','booking']);assert.equal(response.body.success,false);assert.equal(response.code,500);assert.equal(calls.at(-1),'ROLLBACK');assert.ok(!calls.includes('COMMIT'));assert.equal(released,1);
});
async function ui(){
    const {Window}=await import('happy-dom'),w=new Window({url:'http://tms.local',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true}});
    w.document.body.innerHTML='<input id="filter-booking-no"><input id="global-search">';
    w.document.getElementById('filter-booking-no').value='BK/1';
    w.rawShipmentList=[{order_id:'OLD',booking_no:'BK/1',customer_name:'BGC',job_owner:'NKSL',factory:'NKSL',container_size:'40HC'}];
    const state={alerts:[],posts:[],loads:0,ready:true,loadResult:true,reply:{success:true,order_ids:['ORD-261218-002']}};
    w.alert=message=>state.alerts.push(message);w.workspaceFinishEditing=async()=>true;w.workspaceReady=()=>state.ready;
    w.TmsFilters={values:value=>value.startsWith('[')?JSON.parse(value):value?[value]:[]};
    w.fetch=async()=>({json:async()=>({success:true,data:[]})});
    w.tmsAuthenticatedRequest=async(url,options)=>{state.posts.push({url,body:JSON.parse(options.body)});return typeof state.reply==='function'?state.reply():state.reply;};
    w.loadContainerGridData=async()=>{state.loads++;return state.loadResult;};w.containerQuickFilter='known';w.dispatchStage='all';
    w.hotGridInstance=null;w.requestAnimationFrame=callback=>callback();
    w.eval(read('public/js/modules/booking/workspace-finance.js').split('// 💵')[0]);w.eval(read('public/js/modules/booking/workspace-orders.js'));
    return {w,state,submit:()=>w.document.getElementById('workspace-create-orders-submit')};
}
test('Add uses the selected Booking and commits before loading; double clicks never insert local temporary rows',async()=>{
    const {w,state,submit}=await ui();try{
        let resolve;state.reply=()=>new Promise(done=>resolve=done);
        await Promise.all([w.workspaceAddBookingOrders(),w.workspaceAddBookingOrders()]);
        assert.equal(w.document.querySelectorAll('dialog').length,1);assert.match(w.document.querySelector('dialog').textContent,/NKSL/);
        const first=submit().onclick();await new Promise(done=>setImmediate(done));await submit().onclick();
        assert.equal(state.posts.length,1);assert.equal(state.posts[0].url,'/api/dispatch/bookings/BK%2F1/orders');assert.equal(state.posts[0].body.quantity,1);assert.equal(state.loads,0);assert.equal(w.rawShipmentList.length,1);
        resolve({success:true,order_ids:['ORD-261218-002']});await first;assert.equal(state.loads,1);assert.equal(w.document.querySelector('dialog'),null);assert.match(state.alerts[0],/เพิ่มและบันทึก/);assert.ok(!w.rawShipmentList.some(row=>row.order_id.startsWith('ORD-ADD-')));
    }finally{await w.happyDOM.abort();}
});
test('after a committed create, retrying a failed reload only reloads and never posts again',async()=>{
    const {w,state,submit}=await ui();try{
        state.loadResult=false;await w.workspaceAddBookingOrders();await submit().onclick();
        assert.equal(state.posts.length,1);assert.equal(state.alerts.length,0);assert.match(w.document.getElementById('workspace-create-orders-status').textContent,/บันทึก.*แล้ว.*โหลด/);
        state.loadResult=true;await submit().onclick();assert.equal(state.posts.length,1);assert.equal(state.loads,2);assert.match(state.alerts[0],/ORD-261218-002/);
    }finally{await w.happyDOM.abort();}
});
test('a lost create response retains the request ID when closing, reopening and retrying',async()=>{
    const {w,state,submit}=await ui();try{
        state.reply=()=>{throw Error('Network lost');};await w.workspaceAddBookingOrders();await submit().onclick();
        assert.equal(state.loads,0);assert.equal(state.alerts.length,0);assert.match(w.document.getElementById('workspace-create-orders-status').textContent,/Network lost/);
        w.document.querySelector('dialog button').click();await w.workspaceAddBookingOrders();
        state.reply={success:true,order_ids:['ORD-261218-002']};await submit().onclick();assert.equal(state.posts[0].body.request_id,state.posts[1].body.request_id);assert.equal(state.loads,1);
    }finally{await w.happyDOM.abort();}
});
test('adding cannot discard dirty edits or choose a random Booking when several are selected',async()=>{
    const {w,state}=await ui();try{
        state.ready=false;await w.workspaceAddBookingOrders();assert.equal(w.document.querySelector('dialog'),null);
        state.ready=true;w.document.getElementById('filter-booking-no').value='["BK/1","BK/2"]';await w.workspaceAddBookingOrders();assert.equal(w.document.querySelector('dialog'),null);assert.match(state.alerts.at(-1),/Booking เดียว/);assert.equal(state.posts.length,0);assert.equal(w.rawShipmentList.length,1);
    }finally{await w.happyDOM.abort();}
});
test('the newly saved Order is brought into view by its ID after sorting while horizontal position is kept',async()=>{
    const {w}=await ui();try{
        const holder=w.document.createElement('div');holder.id='container-grid-container';holder.innerHTML='<div class="ht_master"><div class="wtHolder"></div></div>';w.document.body.append(holder);
        const scroll=w.document.querySelector('.wtHolder');scroll.scrollLeft=900;const calls=[];
        w.hotGridInstance={getSourceData:()=>[{order_id:'OLD'},{order_id:'NEW'}],toVisualRow:physical=>1-physical,scrollViewportTo:(visual,col)=>{calls.push([visual,col]);scroll.scrollLeft=0;}};
        w.workspaceShowCreatedOrders(['NEW']);assert.deepEqual(calls,[[0,2]]);assert.equal(scroll.scrollLeft,900);
    }finally{await w.happyDOM.abort();}
});
