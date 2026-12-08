const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const initial={order_id:'ORD-A',stop_id:'YARD-A',segment:'after_pickup',position:0,location:'ลาน A',plate:'71-1436',driver:'คนขับ A',appointment:'2026-12-08T10:00:00',actual_at:null,completed:false,released_at:null};
function setup(failure){
    let state={stops:[structuredClone(initial)],activity:'travelling',handoffs:[]},snapshot,released=false;
    const calls=[],routes={},router={get:(p,h)=>routes['get '+p]=h,put:(p,h)=>routes['put '+p]=h};
    const query=async(sql,args=[])=>{
        calls.push(sql);
        if(sql==='BEGIN')snapshot=structuredClone(state);
        if(sql==='ROLLBACK')state=snapshot;
        if(sql.startsWith('SELECT order_id FROM shipment_operations'))return {rows:[{order_id:'ORD-A'}]};
        if(sql.startsWith('SELECT * FROM shipment_stops'))return {rows:structuredClone(state.stops)};
        if(sql.startsWith('INSERT INTO shipment_stops')){
            const keys=['order_id','stop_id','segment','position','location','plate','driver','appointment','actual_at','completed'];
            state.stops=[{...state.stops[0],...Object.fromEntries(keys.map((key,i)=>[key,args[i]]))}];
        }
        if(sql.startsWith('UPDATE shipment_stops'))state.stops[0].released_at=null;
        if(sql.startsWith('UPDATE shipment_legs')){
            if(failure==='migration')throw Object.assign(Error('missing activity_status'),{code:'42703'});
            state.activity=null;
        }
        if(sql.startsWith('INSERT INTO shipment_handoffs')){
            if(failure==='history')throw Error('history unavailable');
            state.handoffs.push(args);
        }
        return {rows:[]};
    };
    const pool={query,connect:async()=>({query,release(){released=true;}})};
    vm.runInNewContext(fs.readFileSync('routes/dispatch-stops.js','utf8'),{module:{exports:{}},require:name=>name==='express'?{Router:()=>router}:name==='../config/db'?pool:name==='../lib/session'?{readSession:()=>null}:require('../lib/handoffs')});
    return {routes,calls,state:()=>state,released:()=>released};
}
const response=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;}});
const request=()=>({headers:{},params:{orderId:'ORD-A'},body:{base:[structuredClone(initial)],stops:[{...initial,appointment:'2026-12-08T10:00',completed:true}]}});

test('deposit save returns canonical Thai time, clears travel and keeps the delivering crew',async()=>{
    const api=setup(),res=response();await api.routes['put /dispatch/stops/:orderId'](request(),res);
    assert.equal(res.code,200);assert.equal(res.body.success,true);
    assert.match(res.body.data[0].actual_at,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    assert.equal(res.body.data[0].appointment,'2026-12-08T10:00:00');assert.equal(res.body.data[0].driver,'คนขับ A');
    assert.equal(res.body.activities.leg2_activity,null);assert.equal(api.state().handoffs.length,1);
    assert.equal(api.calls.at(-1),'COMMIT');assert.equal(api.released(),true);
});

test('missing migration or a late handoff failure rolls back the deposit, time and travel together',async()=>{
    for(const failure of ['migration','history']){
        const api=setup(failure),before=structuredClone(api.state()),res=response();
        await api.routes['put /dispatch/stops/:orderId'](request(),res);
        assert.equal(res.body.success,false);assert.deepEqual(api.state(),before);
        assert.equal(api.calls.at(-1),'ROLLBACK');assert.ok(!api.calls.includes('COMMIT'));assert.equal(api.released(),true);
        if(failure==='migration'){assert.equal(res.code,503);assert.match(res.body.message,/012-dispatch-activity/);}
    }
});

test('a stale yard departure snapshot cannot overwrite a newer departure',async()=>{
    const api=setup(),res=response(),req=request();api.state().stops[0].released_at='2026-12-08T11:00:00';
    await api.routes['put /dispatch/stops/:orderId'](req,res);
    assert.equal(res.code,409);assert.equal(res.body.success,false);
    assert.ok(!api.calls.some(sql=>/^(INSERT|UPDATE|DELETE)/.test(sql)));assert.equal(api.released(),true);
});
