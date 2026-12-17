// Column identities, rather than positions, keep personal views safe after schema changes.
const workspaceLayoutState={data:TmsColumnLayout.empty(),loaded:false,available:false,dirty:false,busy:false,generation:0,loadId:0,message:'กำลังโหลดมุมมองส่วนตัว…'};
function workspaceColumnScope(){
    if(typeof workspaceActiveTab==='undefined'||workspaceActiveTab==='overview')return 'overview';
    const tab=workspaceTabDefinitions.find(item=>item.id===workspaceActiveTab);
    return tab.id+'_'+(workspaceTabSections[tab.id]||tab.initial||tab.sections[0].id);
}
function workspaceCurrentColumnLayout(){
    const data=workspaceLayoutState.data,scope=workspaceColumnScope();
    if(scope==='overview')return data;
    if(!data.views)data.views={};
    if(!data.views[scope]){const {views,...base}=data;data.views[scope]=JSON.parse(JSON.stringify(base));}
    return data.views[scope];
}
function workspaceColumnScopeLabel(){
    if(workspaceColumnScope()==='overview')return 'ภาพรวม';
    const tab=workspaceTabDefinitions.find(item=>item.id===workspaceActiveTab),section=workspaceTabSections[tab.id]||tab.initial||tab.sections[0].id;
    return tab.label+' · '+tab.sections.find(item=>item.id===section).label;
}
function workspaceLayoutDialogSchema(){
    const schema=workspaceLayoutSchema();if(workspaceColumnScope()==='overview')return schema;
    return schema.filter(([key])=>TmsColumnLayout.required.includes(key)||workspaceView[workspaceLayoutGroup(key)]===true);
}
function workspaceRestoreContainerColumns(layout){
    // Earlier saved layouts could not include these fields. Put newly restored fields beside the container number.
    for(const view of [layout,...Object.values(layout.views||{})]){
        let previous='container_1_no';
        for(const field of ['seal_1_no','tare_1','max_gross_1']){
            if(!view.order.includes(field)&&view.order.includes(previous))view.order.splice(view.order.indexOf(previous)+1,0,field);
            previous=field;
        }
        for(const [field,anchor,before]of [['order_rent_date','order_vgm_cutoff',false],['order_demurrage','order_rent_date',false],['actual_return_date','order_return_cutoff',true],['order_detention_date','order_return_cutoff',false]]){
            if(!view.order.includes(field)&&view.order.includes(anchor))view.order.splice(view.order.indexOf(anchor)+(before?0:1),0,field);
        }
    }
    return layout;
}
function workspaceLayoutSchema(){
    return [['_checkbox','เลือก'],['_action','จัดรถ'],['order_id','Order ID'],['booking_no','Booking'],
        ...Object.keys(workspaceGroups).flatMap(key=>typeof workspaceStationFields==='function'?workspaceStationFields(key,true):workspaceGroups[key].fields).filter(([key])=>!workspaceTableExcluded.has(key))];
}
function workspaceLayoutGroup(field){
    if(['_checkbox','_action'].includes(field))return 'manage';
    if(['order_id','booking_no'].includes(field))return 'reference';
    return field.startsWith('_summary_')?field.slice(9):Object.keys(workspaceGroups).find(key=>workspaceGroups[key].fields.some(([name])=>name===field));
}
function workspaceLayoutLabel(group){return group==='manage'?'จัดการ':group==='reference'?'เลขอ้างอิง':workspaceGroupLabel(group);}
function workspaceArrangeColumns(fields){
    const arranged=TmsColumnLayout.arrange(fields,workspaceCurrentColumnLayout(),workspaceLayoutSchema(),workspaceLayoutGroup);
    return {fields:arranged,groups:TmsColumnLayout.headers(arranged,workspaceLayoutGroup,workspaceLayoutLabel)};
}
function workspaceLayoutStatus(){
    const state=workspaceLayoutState,status=document.getElementById('dispatch-layout-status'),save=document.getElementById('dispatch-layout-save');
    if(status)status.textContent=state.message;
    if(save){save.disabled=state.busy||!state.loaded||!state.available;save.textContent=state.busy?'กำลังบันทึกมุมมอง…':'บันทึกมุมมองของฉัน';}
    document.dispatchEvent(new Event('dispatch-layout-status'));
}
function workspaceLayoutChanged(){
    workspaceLayoutState.dirty=true;workspaceLayoutState.generation++;
    workspaceLayoutState.message='มุมมองเปลี่ยนแล้ว · ยังไม่บันทึก';workspaceLayoutStatus();
}
function workspaceLayoutWidth(field,fallback){return workspaceCurrentColumnLayout().widths[field]??fallback;}
function workspaceRememberColumnWidth(instance,size,column){
    const field=instance.colToProp(column);if(typeof field!=='string'||!Number.isFinite(size))return;
    workspaceCurrentColumnLayout().widths[field]=Math.max(45,Math.min(1000,Math.round(size)));workspaceLayoutChanged();
}
function workspaceLayoutGroupsChanged(){
    workspaceLayoutState.data.groups={...workspaceOverviewView};workspaceLayoutChanged();
}
function workspaceBeforeColumnMove(instance,columns,target){
    if(target<2||columns.some(col=>col<2||String(instance.colToProp(col)).startsWith('_summary_'))){
        workspaceLayoutState.message='ช่องเลือกและจัดรถอยู่ซ้ายเสมอ · กางหมวดก่อนลากคอลัมน์';workspaceLayoutStatus();return false;
    }
    if(instance.getActiveEditor()?.isOpened?.()){
        workspaceLayoutState.message='กด Enter ให้จบช่องที่กำลังกรอกก่อนลากคอลัมน์';workspaceLayoutStatus();return false;
    }
}
function workspaceAfterColumnMove(instance,possible,changed){
    if(!possible||!changed)return;
    const schema=workspaceLayoutSchema(),keys=new Set(schema.map(([key])=>key));
    const visible=Array.from({length:instance.countCols()},(_,i)=>instance.colToProp(i));
    const moved=TmsColumnLayout.moveVisible(workspaceCurrentColumnLayout(),visible.filter(key=>keys.has(key)),[...keys]);
    if(workspaceColumnScope()==='overview')workspaceLayoutState.data=moved;else workspaceLayoutState.data.views[workspaceColumnScope()]=moved;
    const labels=new Map(workspaceColumns);workspaceColumns=visible.map(key=>[key,labels.get(key)||key]);workspaceLayoutChanged();
    queueMicrotask(()=>{if(hotGridInstance===instance)workspaceRefresh(false);});
}
async function workspaceApplyColumnLayout(layout,reset=false){
    if(!await workspaceFinishEditing()){alert('กรุณาตรวจช่องที่กำลังกรอกก่อนเปลี่ยนมุมมอง');return false;}
    const validated=TmsColumnLayout.validate(layout);
    if(workspaceColumnScope()==='overview'){
        workspaceLayoutState.data={...validated,...(workspaceLayoutState.data.views?{views:workspaceLayoutState.data.views}:{})};
        workspaceOverviewView={...workspaceDefaultView(),...Object.fromEntries(Object.entries(layout.groups).filter(([key])=>Object.hasOwn(workspaceGroups,key)))};
    }else {workspaceLayoutState.data.views??={};workspaceLayoutState.data.views[workspaceColumnScope()]=validated;}
    if(reset)workspaceActiveTab='overview';
    if(workspaceActiveTab==='overview')workspaceView={...workspaceOverviewView};
    workspaceLayoutChanged();workspaceRefresh(false);return true;
}
async function workspaceLoadColumnLayout(){
    const state=workspaceLayoutState;if(state.busy)return;
    const loadId=++state.loadId,generation=state.generation;
    state.loaded=false;state.message='กำลังโหลดมุมมองส่วนตัว…';workspaceLayoutStatus();
    try{
        const response=await fetch('/api/dispatch/column-layout',{credentials:'same-origin',cache:'no-store'}),result=await response.json();
        if(response.status===401&&typeof tmsShowLoginRecovery==='function')tmsShowLoginRecovery();
        if(loadId!==state.loadId)return;
        if(!response.ok||!result.success)throw Error(result.message||'โหลดมุมมองไม่สำเร็จ');
        if(typeof tmsClearLoginRecovery==='function')tmsClearLoginRecovery();
        state.loaded=true;state.available=result.available;
        if(!state.dirty&&state.generation===generation){
            let layout;
            try{layout=workspaceRestoreContainerColumns(result.layout?TmsColumnLayout.validate(result.layout):TmsColumnLayout.empty());}catch{
                state.message='มุมมองเดิมใช้กับรุ่นนี้ไม่ได้ · ใช้ค่าเริ่มต้นหรือจัดและบันทึกใหม่ได้';workspaceLayoutStatus();return;
            }
            if(await workspaceFinishEditing()&&!state.dirty&&state.generation===generation&&loadId===state.loadId){
                state.data=layout;workspaceOverviewView={...workspaceDefaultView(),...Object.fromEntries(Object.entries(layout.groups).filter(([key])=>Object.hasOwn(workspaceGroups,key)))};
                if(workspaceActiveTab==='overview')workspaceView={...workspaceOverviewView};
                workspaceRefresh(false);
            }
        }
        state.message=!state.available?result.message:state.dirty?'คงมุมมองที่กำลังจัดไว้ · กดบันทึกเมื่อพร้อม':result.layout?'ใช้มุมมองส่วนตัวแล้ว':'ใช้ค่าเริ่มต้น · ยังไม่มีมุมมองส่วนตัว';
    }catch(error){if(loadId!==state.loadId)return;state.available=false;state.message=error.message;}
    if(loadId===state.loadId)workspaceLayoutStatus();
}
async function workspaceSaveColumnLayout(){
    const state=workspaceLayoutState;if(state.busy||!state.loaded||!state.available)return false;
    if(!await workspaceFinishEditing())return false;
    const layout=TmsColumnLayout.complete({...state.data,groups:{...workspaceOverviewView}},workspaceLayoutSchema().map(([key])=>key)),generation=state.generation;
    state.busy=true;workspaceLayoutStatus();
    try{
        const response=await fetch('/api/dispatch/column-layout',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({layout})}),result=await response.json();
        if(response.status===401&&typeof tmsShowLoginRecovery==='function')tmsShowLoginRecovery();
        if(!response.ok||!result.success)throw Error(result.message||'บันทึกมุมมองไม่สำเร็จ');
        if(typeof tmsClearLoginRecovery==='function')tmsClearLoginRecovery();
        if(state.generation===generation){state.data=TmsColumnLayout.validate(result.layout);state.dirty=false;state.message='บันทึกมุมมองของฉันแล้ว';}
        else state.message='บันทึกมุมมองก่อนหน้าแล้ว · ยังมีการจัดใหม่ที่ยังไม่บันทึก';
        return true;
    }catch(error){state.message=error.message;return false;}
    finally{state.busy=false;workspaceLayoutStatus();}
}
async function workspaceOpenSelectedSecondContainer(){
    if(!await workspaceFinishEditing()||!workspaceReady())return;
    const selected=[...workspaceSelected],grid=hotGridInstance;if(!grid)return;
    if(selected.length>1)return alert('เลือกเพียง 1 เที่ยวเพื่อเพิ่มหรือดูตู้ 2');
    const cell=grid.getSelectedLast?.();
    const physical=selected.length?grid.getSourceData().findIndex(row=>row.order_id===selected[0]):cell&&cell[0]>=0?grid.toPhysicalRow(cell[0]):-1;
    if(physical<0||physical==null)return alert('ติ๊กเลือก 1 เที่ยว หรือคลิกช่องในเที่ยวนั้นก่อนกดเพิ่ม / ดูตู้ 2');
    const visual=grid.toVisualRow(physical),row=grid.getSourceDataAtRow(physical);if(visual==null||!row)return;
    // The modal opens existing container 2 folded; this helper reveals it or creates its empty card.
    openDispatchModal(visual);addDispatchSecondContainer();
    document.getElementById('dispatch-container-section').scrollIntoView({block:'start'});
    document.querySelector('#dispatch-containers [data-position="2"] input')?.focus({preventScroll:true});
}
// Keep the older hidden menu action pointing at the same personal account settings.
window.saveGridSettings=workspaceSaveColumnLayout;
window.addEventListener('DOMContentLoaded',()=>{
    const host=document.getElementById('dispatch-toolbar-actions');
    for(const [id,label,action]of [['dispatch-layout-open','⚙ คอลัมน์ / มุมมอง',workspaceOpenColumnLayout],['dispatch-layout-save','บันทึกมุมมองของฉัน',workspaceSaveColumnLayout],['dispatch-second-container','＋ เพิ่ม / ดูตู้ 2',workspaceOpenSelectedSecondContainer]]){
        const button=document.createElement('button');button.type='button';button.id=id;button.className='dispatch-layout-button';button.textContent=label;button.onclick=action;host.append(button);
    }
    const status=document.createElement('span');status.id='dispatch-layout-status';status.className='dispatch-layout-status';status.setAttribute('role','status');host.append(status);
    workspaceLoadColumnLayout();
    window.addEventListener('beforeunload',event=>{if(workspaceLayoutState.dirty){event.preventDefault();event.returnValue='';}});
});
