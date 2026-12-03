const test=require('node:test'),assert=require('node:assert/strict');
const {loadPage}=require('./helpers/ag-grid-page.cjs');
for(const page of ['billing-detail','billing','billing-iv','billing-iv-detail','booking-bulk','booking-list','booking-manage','admin']){
    test(page+' starts its existing workflow with real AG Grid Community and makes no data writes on opening',async()=>{
        const env=await loadPage(page);try{
            assert.deepEqual(env.errors,[]);
            const grids=env.created.filter(grid=>!grid.destroyed);assert.ok(grids.length>0);
            assert.ok(grids.every(grid=>typeof grid.api.getDisplayedRowCount==='function'));assert.equal(env.writes.length,0);
            assert.ok(grids.some(grid=>grid.getSourceData().length>0));
        }finally{await env.close();}
    });
}
