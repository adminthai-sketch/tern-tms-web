let stopEditorDirty = false;
window.openWorkspaceStops = async function(order,options={}) {
    if (!workspaceReady()) return;
    const {dialog,close} = workspaceDialog('เส้นทางฝากตู้ · '+order.order_id);
    const host=document.createElement('div');dialog.append(host);dialog.showModal();
    const listKey=crypto.randomUUID();
    for(const [name,values]of [['plates',globalTruckList],['drivers',globalDriverList]]){
        const list=document.createElement('datalist');list.id='stop-'+name+'-'+listKey;
        for(const value of values)list.append(new Option(value,value));dialog.append(list);
    }
    close.onclick=()=>{if(!stopEditorDirty||confirm('ปิดโดยไม่บันทึกจุดฝาก?'))dialog.close();};
    let stops=[],base=[];
    const input=(row,field,label,type='text')=>{
        const wrapper=document.createElement('label');wrapper.className='text-xs flex flex-col gap-1';wrapper.textContent=label;
        const element=document.createElement('input');element.type=type;element.className='border rounded p-2';
        element.dataset.stopField=field;
        if(field==='plate'||field==='driver')element.setAttribute('list','stop-'+(field==='plate'?'plates':'drivers')+'-'+listKey);
        if(type==='checkbox')element.checked=row[field];else element.value=type==='datetime-local'?String(row[field]||'').replace(' ','T').slice(0,16):row[field]||'';
        element.onchange=()=>{
            const old=row[field];row[field]=type==='checkbox'?element.checked:element.value||null;stopEditorDirty=true;
            if(field==='plate' && fleetAssignments[row.plate])row.driver=fleetAssignments[row.plate];
            if(field==='driver' && !row.plate && driverAssignments[row.driver])row.plate=driverAssignments[row.driver];
            if(field==='plate'||field==='driver'){
                const card=element.closest('section');
                for(const key of ['plate','driver']){const paired=card?.querySelector(`[data-stop-field="${key}"]`);if(paired)paired.value=row[key]||'';}
                workspaceOfferNewFleet([[0,'stop_'+field,old,row[field]]],'edit');
            }
        };
        wrapper.append(element);return wrapper;
    };
    function render(){
        host.replaceChildren();
        for(const [segment,before,after] of [['after_pickup','PICK UP · รับตู้','DELIVERY · โรงงาน'],['after_delivery','DELIVERY · โรงงาน','RETURN · ส่งหรือคืนตู้']]){
            if(options.segment&&segment!==options.segment)continue;
            const heading=document.createElement('h3');heading.textContent=before+' → '+after;heading.className='font-bold bg-blue-50 p-3 my-3';host.append(heading);
            const items=stops.filter(stop=>stop.segment===segment).sort((a,b)=>a.position-b.position);
            items.forEach((stop,index)=>{
                const card=document.createElement('section');card.className='border border-amber-300 rounded p-3 my-2';
                const title=document.createElement('p');title.textContent='จุดฝาก '+(index+1)+' · รถที่นำตู้มาถึงจุดนี้';title.className='font-bold mb-2';card.append(title);
                if(stop._copiedFrom){const source=document.createElement('small');source.textContent='ดึงรถและคนขับจาก '+stop._copiedFrom+' · แก้เฉพาะจุดนี้ได้';card.append(source);}
                if(stop.released_at){const released=document.createElement('p');released.textContent='รับตู้จากลานไปต่อแล้ว';released.className='text-xs text-emerald-700';card.append(released);}
                const fields=document.createElement('div');fields.className='grid grid-cols-2 gap-2';
                for(const args of [['location','ลาน / สถานที่'],['plate','ทะเบียนรถ'],['driver','คนขับ'],['appointment','เวลานัด','datetime-local'],['actual_at','เวลาฝากจริง','datetime-local'],['completed','ฝากสำเร็จ','checkbox']])fields.append(input(stop,...args));card.append(fields);
                const active=workspaceTargetHandoff(order,{stop_id:stop.stop_id});
                const accept=document.createElement('button');accept.textContent=active?'✓ รับช่วงแล้ว · แก้ไข':'รับช่วงรถนำตู้มาฝาก';accept.className='workspace-handoff-button border rounded px-2 py-1 mt-2'+(active?' is-accepted':'');
                accept.onclick=async()=>{if(stopEditorDirty)return alert('กรุณาบันทึกจุดฝากก่อนยืนยันรถ');accept.disabled=true;try{if(active)workspaceEditHandoff(order,{stop_id:stop.stop_id},active,stop,render);else{await workspaceAcceptCrew(order,{stop_id:stop.stop_id},stop);render();}}finally{accept.disabled=false;}};
                card.append(accept);
                for(const [label,action]of [
                    ['ใช้รถจากจุดก่อน',()=>{const previous=items[index-1];const prefix=segment==='after_pickup'?'leg1':'leg2';stop.plate=previous?previous.plate:order[prefix+'_plate'];stop.driver=previous?previous.driver:order[prefix+'_driver'];alert('ใช้ข้อมูลจาก '+(previous?previous.location||'จุดฝากก่อนหน้า':before));}],
                    ['↑',()=>{if(index>0)[items[index].position,items[index-1].position]=[items[index-1].position,items[index].position];}],
                    ['↓',()=>{if(index<items.length-1)[items[index].position,items[index+1].position]=[items[index+1].position,items[index].position];}],
                    ['นำจุดนี้ออก',()=>{if(confirm('นำจุดฝากนี้ออกจากเส้นทาง?'))stops=stops.filter(item=>item!==stop);}]
                ]){const button=document.createElement('button');button.textContent=label;button.className='border rounded px-2 py-1 mr-2 mt-2';button.onclick=()=>{action();stopEditorDirty=true;render();};card.append(button);}host.append(card);
            });
            const add=document.createElement('button');add.textContent='＋ แทรกจุดฝากก่อน '+after;add.className='border border-amber-400 rounded p-2 text-amber-900';add.onclick=()=>{
                const source=workspaceResolvePreviousCrew(order,segment==='after_pickup'?2:3,stops);
                stops.push({stop_id:crypto.randomUUID(),segment,position:(items.at(-1)?.position??-1)+1,completed:false,
                    plate:source.plate||null,driver:source.driver||null,_copiedFrom:source.label});stopEditorDirty=true;render();
            };host.append(add);
        }
        const save=document.createElement('button');save.textContent='บันทึกจุดฝากทั้งหมด';save.className='block bg-blue-800 text-white rounded p-3 my-4';save.onclick=async()=>{
            await workspaceFleetOffers;
            save.disabled=true;
            try{
                const response=await fetch('/api/dispatch/stops/'+encodeURIComponent(order.order_id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({stops,base})});
                const result=await response.json();if(!response.ok||!result.success)throw new Error(result.message);
                if(!Array.isArray(result.data))throw new Error('บันทึกแล้วแต่ข้อมูลตอบกลับไม่ครบ กรุณารีเฟรชหน้าเพื่อตรวจสอบ');
                stopEditorDirty=false;workspaceApplySavedStops(order,result);
                try{await workspaceLoadHandoffs(rawShipmentList);}catch{alert('บันทึกจุดฝากแล้ว แต่โหลดข้อมูลรับช่วงไม่สำเร็จ กรุณารีเฟรช');}
                dialog.close();hotGridInstance.render();
            }catch(error){alert(error.message);}finally{save.disabled=false;}
        };host.append(save);
    }
    try{
        const response=await fetch('/api/dispatch/stops/'+encodeURIComponent(order.order_id),{cache:'no-store'});const result=await response.json();
        if(!response.ok||!result.success)throw new Error(result.message);
        stops=structuredClone(result.data);base=structuredClone(result.data);stopEditorDirty=false;render();
    }catch(error){host.textContent=error.message;}
};
window.addEventListener('DOMContentLoaded',()=>{
    const button=document.createElement('button');button.className='border border-amber-400 bg-amber-50 text-amber-900 rounded px-3 py-2';button.textContent='จัดเส้นทาง / เพิ่มจุดฝาก';
    button.onclick=()=>{const selected=rawShipmentList.filter(row=>workspaceSelected.has(row.order_id));if(selected.length!==1)return alert('เลือกหนึ่งเที่ยวเพื่อจัดจุดฝาก');openWorkspaceStops(selected[0]);};
    document.getElementById('dispatch-primary-views').parentElement.append(button);
});

function workspaceApplySavedStops(order,result) {
    const apply=row=>{
        row.confirmed_stops=structuredClone(result.data);row._dynamicStops=row.confirmed_stops;row.stop_count=result.data.length;
        Object.assign(row,result.activities||{});workspaceRefreshRowStatus(row);
    };
    for(const group of [[order],rawShipmentList,typeof filteredList!=='undefined'?filteredList:[]])
        for(const row of group)if(row.order_id===order.order_id)apply(row);
    // getSourceData() may return snapshots. Commit the saved fields to the real source by Order ID,
    // using physical indexes so a sorted/filtered visual row never updates a different Order.
    const grid=hotGridInstance,writes=[];
    grid?.getSourceData?.().forEach((row,physical)=>{
        if(row.order_id!==order.order_id)return;apply(row);
        const fields=['confirmed_stops','_dynamicStops','stop_count',...Object.keys(result.activities||{}),
            ...Object.keys(row).filter(key=>key==='_stage'||key==='_container_status'||key.startsWith('_summary_'))];
        for(const key of fields)writes.push([physical,key,row[key]]);
    });
    if(writes.length)grid.setSourceDataAtCell(writes,'loadData');
    grid?.render(); // Show the committed stop immediately, even while handoff details are loading.
}
