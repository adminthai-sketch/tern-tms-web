const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../public/js/modules/booking/column-layout-model');
test('personal layouts preserve defaults, protected identity columns and column names across new or removed fields',()=>{
    const schema=[['_checkbox','เลือก'],['_action','จัดรถ'],['order_id','Order'],['booking_no','Booking'],['leg1_plate','รถรับ'],['leg2_plate','รถส่ง'],['new_field','ใหม่']];
    const group=key=>key.startsWith('leg1')?'pickup':key.startsWith('leg2')?'delivery':'job';
    assert.deepEqual(M.arrange(schema,M.empty(),schema,group),schema);
    const layout=M.validate({...M.empty(),order:['leg2_plate','removed_field','leg1_plate'],hidden:['order_id','leg1_plate'],widths:{leg2_plate:220}});
    const fields=M.arrange(schema,layout,schema,group);assert.deepEqual(fields.map(([key])=>key),['_checkbox','_action','leg2_plate','order_id','booking_no','new_field']);
    assert.equal(layout.widths.leg2_plate,220);assert.deepEqual(layout.hidden,['leg1_plate']);
    const headers=M.headers(fields,group,key=>key);assert.equal(headers.reduce((sum,g)=>sum+g.colspan,0),fields.length);
    assert.deepEqual(headers.map(g=>g.label),['job','delivery','job']);
    const moved=M.moveVisible(M.empty(),['leg2_plate','leg1_plate'],schema.map(([key])=>key));assert.ok(moved.order.indexOf('leg2_plate')<moved.order.indexOf('leg1_plate'));assert.ok(moved.order.includes('new_field'));
    const summary=M.arrange([['_summary_pickup','สรุป'],['leg2_plate','รถส่ง']],layout,schema,group);assert.equal(summary.length,2);
});
test('layouts reject invalid widths, duplicate identities, prototype keys and unbounded payloads',()=>{
    for(const edit of [s=>s.version=2,s=>s.order=['x','x'],s=>s.widths={a:44},s=>s.widths={a:1001},s=>s.widths={a:1.5},s=>s.order=['constructor'],s=>s.hidden=['__proto__'],s=>s.groups={job:'false'},s=>s.order=Array.from({length:181},(_,i)=>'a'+i)]){
        const value=M.empty();edit(value);assert.throws(()=>M.validate(value));
    }
});

test('station view payloads survive validation while nested or unknown station layouts are rejected',()=>{
    const layout={...M.empty(),views:{container_container:{...M.empty(),order:['seal_1_no'],widths:{seal_1_no:220}}}};
    assert.equal(M.validate(layout).views.container_container.widths.seal_1_no,220);
    assert.throws(()=>M.validate({...layout,views:{wrong:M.empty()}}));
    assert.throws(()=>M.validate({...layout,views:{container_container:{...M.empty(),views:{}}}}));
    assert.throws(()=>M.validate({...layout,views:{pickup_pickup:{...M.empty(),widths:{leg1_plate:0}}}}));
});
function api(){
    const routes={},guards=[],calls=[],users=new Map([[1,{bulk_booking_export:{columnWidths:[300]}}],[2,{}]]);let failure;
    const pool={async query(sql,values){calls.push({sql,values});if(failure)throw Object.assign(Error('internal secret'),{code:failure});
        const id=values[sql.startsWith('UPDATE')?1:0];if(!users.has(id))return {rows:[]};
        if(sql.startsWith('UPDATE')){users.get(id).dispatch_columns_v1=JSON.parse(values[0]);return {rows:[{id}]};}
        return {rows:[{layout:users.get(id).dispatch_columns_v1||null}]};
    }};
    const router={get:(path,...handlers)=>routes['get '+path]=handlers.at(-1),put:(path,...handlers)=>routes['put '+path]=handlers.at(-1)};
    vm.runInNewContext(fs.readFileSync('routes/dispatch-layout.js','utf8'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?pool:name==='../lib/session'?{requirePermission:p=>{guards.push(p);return ()=>{};}}:M});
    const res=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;}});
    return {routes,guards,calls,users,res,fail:code=>failure=code};
}
test('layout reads and writes use the verified session owner, preserve other grid settings and isolate users',async()=>{
    const env=api(),put=env.routes['put /dispatch/column-layout'],get=env.routes['get /dispatch/column-layout'];assert.deepEqual(env.guards,['booking']);
    const layout={...M.empty(),order:['leg2_plate'],widths:{leg2_plate:240},views:{container_container:{...M.empty(),widths:{seal_1_no:230}}}},saved=env.res();
    await put({sessionUser:{id:1},body:{layout,userId:2,owner_id:2}},saved);assert.equal(saved.body.success,true);
    assert.equal(env.users.get(1).dispatch_columns_v1.widths.leg2_plate,240);assert.deepEqual(env.users.get(1).bulk_booking_export,{columnWidths:[300]});assert.equal(env.users.get(2).dispatch_columns_v1,undefined);
    assert.equal(env.users.get(1).dispatch_columns_v1.views.container_container.widths.seal_1_no,230);
    const read=env.res();await get({sessionUser:{id:2},query:{userId:1}},read);assert.equal(read.body.layout,null);assert.equal(read.headers['Cache-Control'],'no-store');
    assert.match(env.calls[0].sql,/WHERE id=\$2/);assert.match(env.calls[0].sql,/jsonb_set/);
    const invalid=env.res(),before=env.calls.length;await put({sessionUser:{id:1},body:{layout:{...layout,widths:{leg2_plate:0}}}},invalid);assert.equal(invalid.code,400);assert.equal(env.calls.length,before);
});
test('missing storage and database failures report honestly without pretending a save succeeded',async()=>{
    const env=api();env.fail('42703');const read=env.res();await env.routes['get /dispatch/column-layout']({sessionUser:{id:1}},read);
    assert.equal(read.body.available,false);assert.match(read.body.message,/014-user/);
    const save=env.res();await env.routes['put /dispatch/column-layout']({sessionUser:{id:1},body:{layout:M.empty()}},save);assert.equal(save.code,503);assert.equal(save.body.success,false);
    env.fail('ECONNREFUSED');const failed=env.res();await env.routes['get /dispatch/column-layout']({sessionUser:{id:1}},failed);assert.equal(failed.code,503);assert.doesNotMatch(failed.body.message,/secret/);
});
test('legacy grid endpoints cannot expose or overwrite the private Dispatch layout key',async()=>{
    const routes={},calls=[],router={get:(p,h)=>routes.get=h,put:(p,h)=>routes.put=h};
    vm.runInNewContext(fs.readFileSync('routes/users.js','utf8'),{module:{exports:{}},console,require:name=>name==='express'?{Router:()=>router}:{query:async(...args)=>{calls.push(args);return {rows:[{grid_settings:{dispatch_columns_v1:{order:['secret']},bulk:{width:100}}}]};}}});
    const res=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;}}),read=res();
    await routes.get({query:{userId:2}},read);assert.equal(read.body.settings.dispatch_columns_v1,undefined);assert.equal(read.body.settings.bulk.width,100);
    const write=res();await routes.put({body:{userId:2,gridName:'dispatch_columns_v1',settings:{}}},write);assert.equal(write.code,400);assert.equal(calls.length,1);
});
