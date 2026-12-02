const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('yard shortcuts remain visible beside the Booking summary when secondary tools are folded',()=>{
    const nodes={};
    function element(id){return nodes[id]={id,children:[],hidden:false,classList:{},setAttribute(){},getAttribute(){return null;},append(...items){for(const item of items){if(item.parentElement)item.parentElement.children=item.parentElement.children.filter(child=>child!==item);this.children.push(item);item.parentElement=this;}}};}
    const section=element('section'),panel=element('dispatch-toolbar'),actions=element('dispatch-toolbar-actions'),primary=element('dispatch-primary-views'),route=element('dispatch-route-actions');
    const summary=element('dispatch-booking-context');
    section.append(summary,route,primary,element('dispatch-stage-tabs'));
    route.append(element('route-after-pickup'),element('route-after-delivery'));
    actions.append(element('dispatch-yard-pickup'),element('dispatch-yard-delivery'),element('btn-save-grid'),element('btn-workspace-billing'),element('other'));
    element('save-status-badge');element('dispatch-quick-tools');
    let ready;const ctx=vm.createContext({window:{addEventListener:(name,fn)=>ready=fn},document:{getElementById:id=>nodes[id],createElement:()=>element('new-'+Object.keys(nodes).length)},localStorage:{getItem:()=>null,setItem(){}},requestAnimationFrame:fn=>fn(),hotGridInstance:null});
    vm.runInContext(fs.readFileSync('public/js/modules/booking/workspace-toolbar.js','utf8'),ctx);ready();
    assert.equal(nodes['dispatch-yard-pickup'].parentElement.id,'route-after-pickup');
    assert.equal(nodes['dispatch-yard-delivery'].parentElement.id,'route-after-delivery');
    assert.equal(route.parentElement,section);
    assert.equal(summary.parentElement,section);
    assert.equal(nodes['btn-workspace-billing'].parentElement,actions);
    const tools=panel.children.find(node=>node.id==='dispatch-extra-tools');assert.equal(tools.hidden,true);
    actions.children.find(node=>node.id==='dispatch-toggle-tools').onclick();assert.equal(route.parentElement,section);
});
test('visual stripes alternate after a row moves without removing warning or station classes',()=>{
    const classes=new Set(['workspace-zone-sky','deadline-overdue','workspace-row-odd']);
    const td={dataset:{},classList:{remove:(...names)=>names.forEach(name=>classes.delete(name)),add:name=>classes.add(name)}};
    const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('public/js/modules/booking/workspace-colors.js','utf8'),ctx);
    ctx.workspaceStripeCell(td,0);assert.ok(classes.has('workspace-row-even'));assert.ok(!classes.has('workspace-row-odd'));
    ctx.workspaceStripeCell(td,1);assert.ok(classes.has('workspace-row-odd'));assert.ok(classes.has('deadline-overdue'));assert.ok(classes.has('workspace-zone-sky'));
});
