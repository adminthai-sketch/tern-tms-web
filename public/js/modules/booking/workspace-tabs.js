// Start with every group visible; compact tabs are optional shortcuts.
const workspaceTabDefinitions = [
    {id:'overview', label:'ภาพรวม · ทุกหมวด', color:'#365773', sections:[{id:'all', label:'ทุกหมวด', groups:Object.keys(workspaceGroups)}]},
    {id:'pickup', label:'1. รับตู้', color:'#087ca9', sections:[{id:'pickup', label:'PICK UP', groups:['pickup']}]},
    {id:'container', label:'2. ข้อมูลตู้', color:'#4268bc', sections:[{id:'container', label:'ข้อมูลตู้', groups:['container']}]},
    {id:'factory', label:'3. โรงงาน', color:'#b95a16', sections:[
        {id:'travel_to_factory', label:'เดินทาง / ลานฝาก / พัก', groups:['travel_to_factory']},
        {id:'crew_delivery', label:'รถ / คนขับ', groups:['crew_delivery']},
        {id:'delivery', label:'หน้างานโรงงาน', groups:['delivery']}], initial:'delivery'},
    {id:'return', label:'4. ส่ง / คืนตู้', color:'#7851b6', sections:[
        {id:'travel_to_return', label:'เดินทาง / รถ / ลานฝาก', groups:['travel_to_return']},
        {id:'returns', label:'ท่าเรือ / คืนตู้', groups:['returns']}], initial:'returns'},
    {id:'finance', label:'5. การเงิน', color:'#087f60', sections:[
        {id:'revenue', label:'รายได้ (ลูกค้า)', groups:['revenue']},
        {id:'expense', label:'ค่าใช้จ่าย (ต้นทุน)', groups:['expense']}]}
];
let workspaceActiveTab = 'overview';
const workspaceTabSections = {};
let workspaceTabChanging = false;
let workspaceOverviewView=workspaceDefaultView();
async function workspaceSelectTab(tabId, sectionId) {
    if (workspaceTabChanging) return;
    const tab = workspaceTabDefinitions.find(item=>item.id===tabId);
    if (!tab) return;
    const section = tab.sections.find(item=>item.id===(sectionId||workspaceTabSections[tabId]||tab.initial)) || tab.sections[0];
    workspaceTabChanging = true;
    try {
        if (!await workspaceFinishEditing()) {alert('กรุณาตรวจข้อมูลในช่องที่กำลังแก้ไข');return;}
        if(workspaceActiveTab==='overview')workspaceOverviewView={...workspaceView};
        workspaceActiveTab=tabId;workspaceTabSections[tabId]=section.id;
        workspaceView=tabId==='overview'?{...workspaceOverviewView}:Object.fromEntries(Object.keys(workspaceGroups).map(key=>[key,section.groups.includes(key)]));
        workspaceRefresh();
        if(typeof document!=='undefined'){
            const selector=sectionId?`[data-tab="${tabId}"][data-section="${section.id}"]`:`[data-tab="${tabId}"]:not([data-section])`;
            document.querySelector('#dispatch-view-tabs '+selector)?.focus({preventScroll:true});
        }
    } finally {workspaceTabChanging=false;}
}
async function workspaceToggleGroup(key,expanded){
    if(workspaceTabChanging||!Object.hasOwn(workspaceGroups,key))return;
    workspaceTabChanging=true;
    try{
        if(!await workspaceFinishEditing()){alert('กรุณาตรวจข้อมูลในช่องที่กำลังแก้ไข');return;}
        if(workspaceActiveTab!=='overview'){workspaceActiveTab='overview';workspaceView={...workspaceOverviewView};}
        workspaceView[key]=expanded??workspaceView[key]===false;
        workspaceOverviewView={...workspaceView};if(typeof workspaceLayoutGroupsChanged==='function')workspaceLayoutGroupsChanged();workspaceRefresh(false);
    }finally{workspaceTabChanging=false;}
}
function workspaceRenderViewTabs(host){
    if(!host)return;
    host.replaceChildren();
    const tab = workspaceTabDefinitions.find(item=>item.id===workspaceActiveTab);
    const sectionId=workspaceTabSections[tab.id]||tab.initial||tab.sections[0].id;
    const buttons=(items,selected,sub)=>{
        const strip=document.createElement('div');strip.className=sub?'dispatch-detail-subtabs':'dispatch-detail-tabs';
        strip.setAttribute('role','tablist');strip.setAttribute('aria-label',sub?'รายละเอียด '+tab.label:'มุมมองตาราง');
        for(const item of items){
            const button=document.createElement('button');button.type='button';button.textContent=item.label;button.className='dispatch-detail-tab';
            button.setAttribute('role','tab');button.setAttribute('aria-selected',String(item.id===selected));button.setAttribute('aria-controls','container-grid-container');
            button.dataset.tab=sub?tab.id:item.id;if(sub)button.dataset.section=item.id;
            button.style.setProperty('--tab-color',sub?tab.color:item.color);
            button.onclick=()=>workspaceSelectTab(sub?tab.id:item.id,sub?item.id:undefined);strip.append(button);
        }
        strip.addEventListener('keydown',event=>{
            const list=[...strip.querySelectorAll('button')],index=list.indexOf(event.target);if(index<0||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
            event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?list.length-1:(index+(event.key==='ArrowRight'?1:-1)+list.length)%list.length;list[next].focus();list[next].click();
        });
        return strip;
    };
    host.append(buttons(workspaceTabDefinitions,tab.id,false));
    if(tab.sections.length>1)host.append(buttons(tab.sections,sectionId,true));
}
function workspaceRenderTabs(host) {
    host.replaceChildren();workspaceRenderViewTabs(document.getElementById('dispatch-view-tabs'));
    const folds=document.createElement('div');folds.className='dispatch-fold-groups';
    folds.setAttribute('role','group');folds.setAttribute('aria-label','เลือกหมวดคอลัมน์ที่แสดง');
    for(const [key,group]of Object.entries(workspaceGroups)){
        const label=document.createElement('label');label.className='dispatch-group-choice workspace-zone-'+workspaceColors[key];
        const input=document.createElement('input');input.type='checkbox';input.checked=workspaceView[key]!==false;input.dataset.group=key;input.setAttribute('aria-label','แสดง '+group.label);
        const caption=document.createElement('span');caption.textContent=group.label;label.append(input,caption);
        input.onchange=async()=>{await workspaceToggleGroup(key,input.checked);workspaceRenderTabs(host);host.querySelector(`[data-group="${key}"]`)?.focus({preventScroll:true});};
        folds.append(label);
    }
    const reset=document.createElement('button');reset.type='button';reset.textContent='เปิดทุกหมวด';reset.className='dispatch-group-fold';
    reset.onclick=async()=>{if(!await workspaceFinishEditing())return;workspaceActiveTab='overview';workspaceView=workspaceDefaultView();workspaceOverviewView={...workspaceView};if(typeof workspaceLayoutGroupsChanged==='function')workspaceLayoutGroupsChanged();workspaceRefresh(false);};
    folds.append(reset);host.append(folds);
    const summary=document.querySelector('#dispatch-group-menu > summary');
    if(summary)summary.textContent='เลือกหมวดที่แสดง · '+Object.keys(workspaceGroups).filter(key=>workspaceView[key]!==false).length+'/'+Object.keys(workspaceGroups).length;
}
