const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/js/report-rules');
const row=(type,baht,extra={})=>({day:'2026-12-09',vehicle_type:type,mode:'EXPORT',job_type:'CONTAINER',trips:1,revenue_cents:String(Math.round(baht*100)),...extra});
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.001,`${actual} vs ${expected}`);

test('December 9 report reproduces supplied monthly figures, remaining pace and TERN share without mixing daily totals',()=>{
    const settings=R.defaultSettings();settings.target=30000000;settings.groups.find(g=>g.id==='tern').target=6000000;
    const data=[row('TERN-10',1381906,{day:'2026-12-01'}),row('SUB-RS',123354),row('SUB-สด',1451711),row('SUB-PT',36322),
        row('TERN-10',1278136,{job_type:'DOMESTIC'}),row('SUB-PT',34564,{job_type:'CROSSBORDER'}),row('TERN-LKB',0),row('TERN-10',999999,{day:'2026-12-10'})];
    const result=R.reportModel(data,'2026-12','2026-12-09',settings),tern=result.groups.find(g=>g.id==='tern');
    assert.deepEqual(result.days,{total:31,elapsed:9,remaining:22});
    assert.equal(result.container/100,2993293);assert.equal(result.totals.cents/100,4305993);
    assert.equal(result.totals.dayCents/100,2924087);assert.equal(result.totals.trips,7);
    near(result.goal.average/100,478443.666667);near(result.goal.required/100,1167909.409091);
    assert.equal(result.goal.remainingCents/100,25694007);near(result.goal.progress,14.35331);
    near(tern.goal.average/100,153545.111111);near(tern.goal.required/100,209913.363636);near(tern.goal.requiredPercent,73.146895);
    near(tern.goal.daily/100,6000000/31);assert.notEqual(tern.goal.dailyPercent,tern.goal.requiredPercent);
    near(tern.share,32.092625);near(tern.goal.progress,23.031767);
    const text=R.reportText(result);assert.match(text,/ยอดเฉพาะวันที่เลือก: 2,924,087 บาท/);assert.match(text,/ยอดรวมขนส่งสะสม = 4,305,993/);
    assert.match(text,/478,444 บาท \(9 วัน\)/);assert.match(text,/209,913 บาท\/วัน/);assert.match(text,/73.15%/);
});

test('overlapping types, job categories and unknown types enter only the first matching group',()=>{
    const settings=R.defaultSettings(),result=R.reportModel([row('TERN-LKB',10),row('TERN-6W',20),row('TERN-6W',30,{job_type:'DOMESTIC'}),row('new',40)],'2026-12','2026-12-09',settings);
    assert.equal(result.totals.cents,10000);assert.equal(result.totals.trips,4);
    for(const [id,baht]of [['tern_lkb',10],['tern',20],['domestic',30],['unmapped',40]])assert.equal(result.groups.find(g=>g.id===id).cents,baht*100);
    settings.groups.unshift({...settings.groups[3],id:'priority',label:'จัดก่อน'});
    const priority=R.reportModel([row('TERN-6W',20)],'2026-12','2026-12-09',settings);
    assert.equal(priority.groups.find(g=>g.id==='priority').cents,2000);assert.equal(priority.groups.find(g=>g.id==='tern').cents,0);
});

test('working calendars include zero-activity workdays, exclude holidays and handle completed or empty periods',()=>{
    const settings=R.defaultSettings();settings.day_basis='working';settings.weekdays=[1,2,3,4,5];settings.holidays=['2026-12-07'];
    assert.deepEqual(R.calendar('2026-12','2026-12-09',settings),{total:22,elapsed:6,remaining:16});
    const report=R.reportModel([row('TERN',600)],'2026-12','2026-12-09',settings);assert.equal(report.goal.average/100,100);
    assert.equal(R.daysInMonth('2028-02'),29);assert.equal(R.validDate('2026-02-29'),false);assert.equal(R.validDate('2028-02-29'),true);
    assert.equal(R.goalMetrics(100,2,null,{total:31,elapsed:31,remaining:0}).required,null);
    assert.equal(R.goalMetrics(300,2,null,{total:31,elapsed:31,remaining:0}).required,0);
    assert.equal(R.goalMetrics(0,2,null,{total:31,elapsed:0,remaining:31}).average,null);
    assert.equal(R.goalMetrics(0,0,null,{total:31,elapsed:9,remaining:22}).progress,null);
    assert.equal(R.goalMetrics(10000,1000,50,{total:31,elapsed:2,remaining:29}).dailyPercent,100);
});

test('settings accept only bounded numeric targets and defined rule fields, while preserving zero and null',()=>{
    const settings=R.defaultSettings(),clean=R.validateSettings({...settings,extra:'ignored'},'2026-12');
    assert.equal(clean.target,0);assert.equal(clean.daily_target,null);assert.equal(clean.extra,undefined);
    for(const mutate of [s=>s.target=-1,s=>s.target='3000',s=>s.target=1.234,s=>s.groups[0].share_target=101,
        s=>s.groups[0].rules[0].field='password',s=>s.groups[0].rules[0].value='',s=>s.groups.push(s.groups[0]),
        s=>s.weekdays=[],s=>s.holidays=['2026-11-01'],s=>s.holidays=['2026-12-32']]){
        const value=R.clone(settings);mutate(value);assert.throws(()=>R.validateSettings(value,'2026-12'));
    }
});
