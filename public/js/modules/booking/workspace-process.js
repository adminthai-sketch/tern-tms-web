// Presentation and edits follow the physical process; database leg numbers stay unchanged.
function workspaceProcessNow() {
    return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
}

function workspaceProcessCrew(row,leg) {
    const handoffs=row._handoffs;
    const actual=handoffs&&!handoffs.no_active?[...(handoffs.targets||[handoffs])].filter(crew=>{
        if(!crew.plate&&!crew.driver)return false;
        if(!crew.stop_id)return crew.leg_no<leg;
        const stop=(row.confirmed_stops||[]).find(item=>item.stop_id===crew.stop_id);
        return stop&&(leg===3||stop.segment==='after_pickup');
    }).sort((a,b)=>Number(b.id||0)-Number(a.id||0))[0]:null;
    if(actual){
        const previous='leg'+(leg-1),stop=(row.confirmed_stops||[]).find(item=>item.stop_id===actual.stop_id);
        const rank=actual.stop_id?(stop?.segment==='after_delivery'?4:2):actual.leg_no*2-1;
        if(rank<(leg-1)*2-1&&(tmsOperationDone(row,leg-1)||tmsOperationActualActivity(row[previous+'_activity']))&&(row[previous+'_plate']||row[previous+'_driver']))
            return {plate:row[previous+'_plate'],driver:row[previous+'_driver'],label:leg===3?'โรงงาน':'รับตู้'};
        return {plate:actual.plate,driver:actual.driver,label:'ผู้รับช่วงล่าสุด'};
    }
    return workspaceResolvePreviousCrew(row,leg,(row.confirmed_stops||[]).filter(stop=>stop.completed===true));
}

function workspaceProcessExtraChanges(instance,changes,source) {
    if(!changes||source==='loadData')return [];
    const original=[...changes],extra=new Map();
    const actualFields=['actual_drop_date','actual_load_date','actual_return_date'];
    for(const [visual,field,,value] of original){
        const actualIndex=actualFields.indexOf(field);
        if(actualIndex>=0&&!original.some(change=>change[0]===visual&&change[1]===`leg${actualIndex+1}_completed`)){
            const row=instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
            if(row)extra.set(visual+':actual-completed',[visual,`leg${actualIndex+1}_completed`,row[`leg${actualIndex+1}_completed`]??false,!!value]);
        }
        const match=String(field).match(/^leg([123])_(completed|activity)$/);
        if(!match)continue;
        const row=instance.getSourceDataAtRow(instance.toPhysicalRow(visual));if(!row)continue;
        const leg=Number(match[1]),prefix='leg'+leg;
        const supplied=new Map(original.filter(change=>change[0]===visual).map(change=>[change[1],change[3]]));
        const add=(key,next)=>{if(!supplied.has(key))extra.set(visual+':'+key,[visual,key,row[key]??null,next]);};
        const done=value===true||value==='true';
        if(match[2]==='completed'){
            const actual=actualFields[leg-1];
            if(done&&!row[actual])add(actual,workspaceProcessNow());
            else if((value===false||value==='false')&&row[actual])add(actual,null);
        }
        const starts=match[2]==='completed'?done:tmsOperationActualActivity(value);
        if(starts&&leg>1&&!row[prefix+'_plate']&&!row[prefix+'_driver']&&!supplied.has(prefix+'_plate')&&!supplied.has(prefix+'_driver')){
            const crew=workspaceProcessCrew(row,leg);
            if(crew.plate||crew.driver){add(prefix+'_plate',crew.plate||null);add(prefix+'_driver',crew.driver||null);}
        }
    }
    return [...extra.values()];
}

async function workspaceSetProcessActivity(instance,orderId,leg,value) {
    const editor=instance.getActiveEditor?.();
    if(editor?.isOpened?.()&&!await new Promise(resolve=>editor.finishEditing(false,false,valid=>resolve(valid!==false))))return false;
    if(instance!==hotGridInstance)return false;
    const physical=instance.getSourceData().findIndex(row=>row.order_id===orderId),visual=instance.toVisualRow(physical);
    if(visual==null)return false;
    const row=instance.getSourceDataAtRow(physical),field=`leg${leg}_activity`,next=value||null;
    // HOT rejects properties without a visible column. Store these in the source Order
    // and the same pending patch map used by ordinary editable cells.
    workspaceTrackChanges(instance,[[visual,field,row[field]??null,next]],'process');
    return true;
}

function workspaceMovementLabel(row,leg) {
    const progress=tmsOperationProgress(row,leg);
    if(progress.movement==='done')return leg===2?'เดินทางถึงโรงงานแล้ว':row.mode==='IMPORT'?'เดินทางถึงลานคืนตู้แล้ว':'เดินทางถึงท่าเรือแล้ว';
    const state=row[`leg${leg}_activity`];
    if(state==='to_yard')return 'เดินทางไปลานฝาก';
    if(state==='parked')return 'จอดพัก · ตู้ยังอยู่กับรถ';
    if(state==='travelling')return leg===2?'เดินทางไปโรงงาน':row.mode==='IMPORT'?'เดินทางไปคืนตู้':'เดินทางไปท่าเรือ';
    return tmsOperationActualActivity(state)?'ถึงหน้างานแล้ว':'รอออกเดินทาง';
}

function workspaceMovementRenderer(instance,td,visual,col,prop) {
    td.replaceChildren();const row=instance.getSourceDataAtRow(instance.toPhysicalRow(visual)),leg=prop.endsWith('returns')?3:2;
    const current=row[`leg${leg}_activity`]||'',progress=tmsOperationProgress(row,leg);
    const select=document.createElement('select');select.className='workspace-movement-select';
    select.setAttribute('aria-label',`การเดินทาง ${row.order_id} ขา ${leg}`);
    const target=leg===2?'ไปโรงงาน':row.mode==='IMPORT'?'ไปคืนตู้ที่ลาน':'ไปท่าเรือ';
    const options=[['','รอออกเดินทาง'],['travelling',target],['to_yard','ไปลานฝาก'],['parked','จอดพัก · ตู้ยังอยู่กับรถ']];
    if(progress.movement==='done'){
        const index=options.findIndex(([value])=>value===current),option=[current,'✓ '+workspaceMovementLabel(row,leg)];
        if(index<0)options.push(option);else options[index]=option;
    }else if(current&&!options.some(([value])=>value===current))options.push([current,workspaceMovementLabel(row,leg)]);
    select.replaceChildren(...options.map(([value,label])=>new Option(label,value)));
    select.value=current;select.dataset.state=progress.movement==='done'?'done':current;select.disabled=progress.completed;
    select.onmousedown=event=>event.stopPropagation();
    select.onclick=event=>event.stopPropagation();
    select.onchange=async()=>{select.disabled=true;try{if(!await workspaceSetProcessActivity(instance,row.order_id,leg,select.value))select.value=current;}catch(error){select.value=current;alert('เปลี่ยนสถานะไม่สำเร็จ: '+error.message);}finally{select.disabled=false;}};
    td.append(select);
}

function workspaceProcessActivityRenderer(instance,td,visual,col,prop) {
    td.replaceChildren();const row=instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    const leg=prop.endsWith('returns')?3:2;
    const value=prop.startsWith('_arrival_')?'arrived':prop.startsWith('_working_')?'working':'waiting_unload';
    const label=value==='arrived'?'เช็คอินถึงโรงงาน':value==='working'?(row.mode==='IMPORT'?'กำลังลงสินค้า':'กำลังบรรจุ'):(row.mode==='IMPORT'?'รอคืนตู้':'รอลงตู้');
    const button=workspaceActivityButton(instance,visual,leg,value,label);
    button.disabled=tmsOperationDone(row,leg);td.append(button);
}

function workspaceProcessRowStyle(td,visual,col,prop,value) {
    td.classList.toggle('workspace-row-odd',visual%2===1);
    td.classList.toggle('workspace-row-even',visual%2===0);
    td.classList.toggle('workspace-process-complete',/^leg[123]_completed$/.test(prop)&&(value===true||value==='true'));
    if(typeof workspaceMarkPendingCell==='function')workspaceMarkPendingCell(this,td,visual,prop);
}

function workspaceSuggestModalCrew(leg,value) {
    if(leg<2||!tmsOperationActualActivity(value)||!currentDispatchOrder)return;
    const plate=document.getElementById(`modal-leg${leg}-plate`),driver=document.getElementById(`modal-leg${leg}-driver`);
    if(plate.value||driver.value)return;
    const form={...currentDispatchOrder};
    for(const n of [1,2,3])for(const field of ['plate','driver'])form[`leg${n}_${field}`]=document.getElementById(`modal-leg${n}-${field}`).value;
    const crew=workspaceProcessCrew(form,leg);if(!crew.plate&&!crew.driver)return;
    fillFleetOptions(plate,globalTruckList,crew.plate,'-- เลือกรถ --');fillFleetOptions(driver,globalDriverList,crew.driver,'-- เลือกคนขับ --');
    document.getElementById('dispatch-copy-source').textContent='ใช้รถและคนขับจาก '+crew.label+' · เปลี่ยนเฉพาะขานี้ได้';
}
