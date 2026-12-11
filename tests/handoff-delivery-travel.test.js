const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const handoffs=require('../lib/handoffs'),{tmsOperationStage}=require('../public/js/modules/booking/operation-status');
function api({activity=null,completed=false,failActivity=false,returnActivity=null,returnCompleted=false,mode='EXPORT'}={}){
    let state={order:{order_id:'ORD-A',mode,destination:mode==='IMPORT'?'ลานคืนตู้':'ท่าเรือ',leg1_completed:true,leg2_plate:'STALE-B',leg2_driver:'OLD',leg3_plate:'STALE-C'},
        legs:[{step_no:1,plate:'A',driver:'pickup',completed:true},{step_no:3,plate:'B',driver:'factory',completed,activity_status:activity},{step_no:5,plate:'C',driver:'planned',completed:returnCompleted,activity_status:returnActivity}],
        stops:[{stop_id:'Y',segment:'after_pickup',completed:true,released_at:null},{stop_id:'LATER',segment:'after_delivery',completed:true,released_at:null}],handoffs:[]};
    const calls=[],routes={},router={get:(p,...h)=>routes['get '+p]=h.at(-1),post:(p,...h)=>routes['post '+p]=h.at(-1)};let snapshot,released=false;
    const query=async(sql,args=[])=>{
        calls.push({sql,args});
        if(sql==='BEGIN')snapshot=structuredClone(state);if(sql==='ROLLBACK')state=snapshot;
        if(sql.startsWith('SELECT * FROM shipment_operations'))return {rows:[{...state.order}]};
        if(sql.startsWith('SELECT plate,driver,completed,appointment'))return {rows:state.legs.filter(row=>row.step_no===args[1]).map(row=>({...row}))};
        if(sql.includes('SELECT * FROM shipment_handoffs'))return {rows:state.handoffs.length?[state.handoffs.at(-1)]:[]};
        if(sql.startsWith('INSERT INTO shipment_handoffs')){const row={id:state.handoffs.length+1,order_id:args[0],leg_no:args[1],stop_id:args[2],plate:args[3],driver:args[4]};state.handoffs.push(row);return {rows:[row]};}
        if(sql.startsWith('UPDATE shipment_operations')){
            for(const match of sql.matchAll(/\b(\w+)\s*=\s*\$(\d+)/g))if(match[1]!=='order_id')state.order[match[1]]=args[Number(match[2])-1];
            // The installed UPDATE OF trigger fires only if crew/completion fields are written.
            if(/\bleg[123]_/.test(sql))for(const [step,prefix]of [[1,'leg1'],[3,'leg2'],[5,'leg3']])for(const key of ['plate','driver','completed'])state.legs.find(row=>row.step_no===step)[key]=state.order[prefix+'_'+key];
        }
        if(sql.startsWith('INSERT INTO shipment_legs')&&sql.includes('activity_status')){
            if(failActivity)throw Object.assign(Error('missing migration'),{code:'42703'});
            state.legs.find(row=>row.step_no===args[1]).activity_status=args[2];
        }
        if(sql.startsWith('UPDATE shipment_stops'))for(const stop of state.stops)if(args[1].includes(stop.segment)&&stop.completed&&!stop.released_at)stop.released_at='2026-12-11T15:00:00';
        if(sql.startsWith('SELECT stop_id,released_at'))return {rows:state.stops.filter(s=>args[1].includes(s.segment)&&s.released_at).map(s=>({stop_id:s.stop_id,released_at:s.released_at}))};
        return {rows:[]};
    };
    const pool={query,connect:async()=>({query,release(){released=true;}})};
    vm.runInNewContext(fs.readFileSync('routes/dispatch-handoffs.js','utf8'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?pool:name.includes('session')?{requirePermission:()=>()=>{}}:handoffs});
    const request=async(leg=2)=>{const res={code:200,status(code){this.code=code;return this;},json(body){this.body=body;}};
        await routes['post /dispatch/handoffs/:orderId']({params:{orderId:'ORD-A'},sessionUser:{id:7},body:{leg_no:leg,expected_plate:leg===2?'B':'C',expected_driver:leg===2?'factory':'planned'}},res);return res;};
    return {calls,request,state:()=>state,released:()=>released};
}
test('accepting the factory crew starts travel atomically, releases its prior yard and preserves newer child assignments',async()=>{
    const env=api(),res=await env.request();assert.equal(res.body.success,true);
    const state=env.state();assert.equal(state.legs[1].activity_status,'travelling');assert.equal(state.order.overall_status,'กำลังเดินทาง');
    assert.equal(state.legs[1].plate,'B');assert.equal(state.legs[2].plate,'C');assert.equal(state.order.leg3_plate,'STALE-C');
    assert.ok(state.stops[0].released_at);assert.equal(state.stops[1].released_at,null);assert.equal(res.body.activities.leg2_activity,'travelling');
    assert.equal(res.body.released_stops[0].stop_id,'Y');assert.equal(state.order.actual_load_date,undefined);
    assert.equal(env.calls.at(-1).sql,'COMMIT');assert.equal(env.released(),true);
    const again=await env.request();assert.equal(again.body.success,true);assert.equal(env.state().handoffs.length,1);
});
test('receipts do not move already arrived, working or completed factory work back to travel',async()=>{
    for(const options of [{activity:'arrived'},{activity:'working'},{completed:true}]){
        const env=api(options),res=await env.request();assert.equal(res.body.success,true);assert.equal(env.state().legs[1].activity_status,options.activity||null);
        assert.ok(!env.calls.some(c=>c.sql.startsWith('UPDATE shipment_operations')));assert.equal(env.state().stops[0].released_at,null);
    }
});

test('accepting the after-factory crew starts port or empty-container return travel and releases yards without closing the Order',async()=>{
    for(const mode of ['EXPORT','IMPORT']){
        const env=api({mode}),res=await env.request(3),state=env.state();assert.equal(res.body.success,true);
        assert.equal(state.legs[2].activity_status,'travelling');assert.equal(res.body.activities.leg3_activity,'travelling');
        assert.ok(state.stops.every(stop=>stop.released_at));assert.equal(res.body.released_stops.length,2);
        assert.equal(state.order.actual_return_date,undefined);assert.equal(state.legs[2].completed,false);
        const label=tmsOperationStage({...state.order,...res.body.activities,confirmed_stops:state.stops}).label;
        assert.match(label,mode==='IMPORT'?/กำลังเดินทางไป ลานคืนตู้/:/กำลังเดินทางไป ท่าเรือ/);
        await env.request(3);assert.equal(env.state().handoffs.length,1);
    }
});
test('after-factory receipt preserves port waiting and completed work and rolls back when travel persistence fails',async()=>{
    for(const options of [{returnActivity:'waiting_unload'},{returnActivity:'arrived'},{returnCompleted:true}]){
        const env=api(options),res=await env.request(3);assert.equal(res.body.success,true);
        assert.ok(!env.calls.some(c=>c.sql.startsWith('UPDATE shipment_operations')));assert.equal(env.state().legs[2].activity_status,options.returnActivity||null);
    }
    const failed=api({failActivity:true}),before=structuredClone(failed.state()),res=await failed.request(3);
    assert.equal(res.body.success,false);assert.deepEqual(failed.state(),before);assert.equal(failed.calls.at(-1).sql,'ROLLBACK');assert.equal(failed.released(),true);
});
test('activity failure rolls back acceptance, status, crew and yard release together and releases the client',async()=>{
    const env=api({failActivity:true}),before=structuredClone(env.state()),res=await env.request();
    assert.equal(res.code,503);assert.equal(res.body.success,false);assert.match(res.body.message,/012-dispatch-activity/);
    assert.deepEqual(env.state(),before);assert.equal(env.calls.at(-1).sql,'ROLLBACK');assert.equal(env.released(),true);assert.ok(!env.calls.some(c=>c.sql==='COMMIT'));
});
test('accepted travel updates all copies of the sorted Order immediately without creating an unsaved shipment patch',()=>{
    const raw=[{order_id:'A'},{order_id:'B',leg1_completed:true,confirmed_stops:[{stop_id:'Y',completed:true,segment:'after_pickup'}]}],filtered=[structuredClone(raw[1])],source=structuredClone(raw),writes=[];
    const grid={getSourceData:()=>structuredClone(source),setSourceDataAtCell(changes,reason){assert.equal(reason,'loadData');writes.push(...changes);for(const [physical,key,value]of changes)source[physical][key]=value;}};
    const context=vm.createContext({rawShipmentList:raw,filteredList:filtered,hotGridInstance:grid,workspaceRefreshRowStatus:row=>row._stage=tmsOperationStage({...row,mode:'EXPORT'}).label});
    vm.runInContext(fs.readFileSync('public/js/modules/booking/workspace-handoffs.js','utf8'),context);
    context.workspaceApplyHandoffMovement(filtered[0],{activities:{leg2_activity:'travelling'},overall_status:'กำลังเดินทาง',released_stops:[{stop_id:'Y',released_at:'2026-12-11T15:00:00'}]});
    for(const row of [raw[1],filtered[0],source[1]]){assert.equal(row.leg2_activity,'travelling');assert.ok(row.confirmed_stops[0].released_at);assert.match(row._stage,/กำลังเดินทางไป/);}
    assert.equal(source[0].leg2_activity,undefined);assert.ok(writes.every(row=>row[0]===1));
});
