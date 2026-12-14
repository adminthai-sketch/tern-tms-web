const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../public/js/report-rules'),S=require('../lib/report-settings');
function transaction({existing=0,failHistory=false,failConnect=false}={}){
    const calls=[];let released=0,committed=existing,staged=existing;
    const client={async query(sql,values){calls.push({sql,values});
        if(sql==='BEGIN'){staged=committed;return {rows:[]};}if(sql==='ROLLBACK'){staged=committed;return {rows:[]};}
        if(sql==='COMMIT'){committed=staged;return {rows:[]};}
        if(sql.startsWith('INSERT INTO analytics_report_settings(')){
            if(values[3]===0&&staged===0){staged=1;return {rows:[{revision:1}]};}return {rows:[]};
        }
        if(sql.startsWith('UPDATE')){if(staged===values[3])return {rows:[{revision:++staged}]};return {rows:[]};}
        if(failHistory)throw Error('history failed');return {rows:[]};
    },release(){released++;}};
    return {pool:{async connect(){if(failConnect)throw Error('connect failed');return client;},query(){throw Error('Transaction must use one client');}},calls,get released(){return released;},get committed(){return committed;}};
}
test('monthly settings and history commit together on one client; concurrent revision conflicts roll back',async()=>{
    for(const existing of [0,4]){
        const env=transaction({existing}),result=await S.saveReportSettings(env.pool,'2026-12',R.defaultSettings(),existing,7);
        assert.equal(result.revision,existing+1);assert.equal(env.committed,existing+1);assert.equal(env.released,1);
        assert.equal(env.calls[0].sql,'BEGIN');assert.equal(env.calls.at(-1).sql,'COMMIT');
        const history=env.calls.find(c=>c.sql.includes('INSERT INTO analytics_report_settings_history'));
        assert.equal(history.values[0],'2026-12-01');assert.equal(history.values[1],existing+1);assert.equal(history.values[3],7);
    }
    const conflict=transaction({existing:2});await assert.rejects(S.saveReportSettings(conflict.pool,'2026-12',R.defaultSettings(),1,7),e=>e.status===409);
    assert.equal(conflict.calls.at(-1).sql,'ROLLBACK');assert.equal(conflict.committed,2);assert.equal(conflict.released,1);
    const race=transaction({existing:1});await assert.rejects(S.saveReportSettings(race.pool,'2026-12',R.defaultSettings(),0,7),e=>e.status===409);
    assert.equal(race.committed,1);
});
test('late history failure rolls back the settings, releases connections and failed connections never claim success',async()=>{
    const env=transaction({existing:3,failHistory:true});await assert.rejects(S.saveReportSettings(env.pool,'2026-12',R.defaultSettings(),3,7),/history failed/);
    assert.equal(env.committed,3);assert.equal(env.calls.at(-1).sql,'ROLLBACK');assert.equal(env.released,1);
    const failed=transaction({failConnect:true});await assert.rejects(S.saveReportSettings(failed.pool,'2026-12',R.defaultSettings(),0,7),/connect failed/);
    assert.equal(failed.released,0);assert.equal(failed.calls.length,0);
    const invalid=transaction();await assert.rejects(S.saveReportSettings(invalid.pool,'2026-12',R.defaultSettings(),null,7),e=>e.status===400);assert.equal(invalid.calls.length,0);
});
test('missing settings table supplies explicit unsaved defaults while connection errors remain failures',async()=>{
    const missing=await S.loadReportSettings({query:async()=>{throw Object.assign(Error(),{code:'42P01'});}},'2026-12');
    assert.equal(missing.settings_available,false);assert.equal(missing.revision,0);assert.equal(missing.settings.target,0);
    await assert.rejects(S.loadReportSettings({query:async()=>{throw Error('connection');}},'2026-12'),/connection/);
    for(const month of ['2026-13','2026-12-01',null,{}])assert.throws(()=>S.reportMonth(month));
});
test('report settings API guards admin writes, rejects invalid input before connecting and reports migration or conflicts',async()=>{
    const routes={},guards=[],env=transaction({existing:2}),pool={...env.pool,query:async()=>({rows:[]})};
    const router={get:(path,...handlers)=>routes['GET '+path]=handlers.at(-1),put:(path,...handlers)=>routes['PUT '+path]=handlers.at(-1)};
    vm.runInNewContext(fs.readFileSync('routes/analytics.js','utf8'),{module:{exports:{}},console,require:name=>{
        if(name==='express')return {Router:()=>router};if(name==='../config/db')return pool;
        if(name==='../lib/session')return {requirePermission:p=>{guards.push(p);return ()=>{};}};
        if(name==='../lib/report-settings')return S;if(name==='../lib/vehicle-analytics')return require('../lib/vehicle-analytics');return R;
    }});
    const response=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;},setHeader(){}});
    assert.deepEqual(guards,['dashboard','dashboard','admin']);
    const put=routes['PUT /analytics/report-settings'],invalid=response();await put({body:{month:'oops'}},invalid);assert.equal(invalid.code,400);assert.equal(env.calls.length,0);
    const stale=response();await put({body:{month:'2026-12',revision:1,settings:R.defaultSettings()},sessionUser:{id:7}},stale);assert.equal(stale.code,409);
    pool.connect=async()=>({query:async sql=>{if(sql==='ROLLBACK')return;throw Object.assign(Error(),{code:'42P01'});},release(){}});
    const missing=response();await put({body:{month:'2026-12',revision:0,settings:R.defaultSettings()},sessionUser:{id:7}},missing);assert.equal(missing.code,503);assert.match(missing.body.message,/013-analytics/);
});
