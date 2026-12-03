// Station presentation and copy actions use visual-to-physical row mapping after sorting.
function workspaceStopLabel(row) {
    const stops = typeof getRowStops === 'function' ? getRowStops(row) : (row.confirmed_stops || row._dynamicStops || []);
    if (!stops.length) return '＋ เพิ่มจุดฝาก';
    const names = [...stops].sort((a,b)=>a.segment.localeCompare(b.segment)||a.position-b.position).map(stop=>stop.location||'ยังไม่ระบุลาน');
    return 'ฝาก: '+names.join(' → ')+' · แก้ไข';
}

function workspaceHasSecondContainer(row) {
    return ['container_2_no','seal_2_no','pop_2_no'].some(key=>String(row[key]||'').trim()) ||
        ['tare_2','max_gross_2'].some(key=>Number(row[key])>0);
}

function workspaceOpenContainers(visual, addSecond) {
    if (!workspaceReady()) return;
    openDispatchModal(visual);
    if (addSecond) addDispatchSecondContainer();
    document.getElementById('dispatch-container-section').scrollIntoView({block:'start'});
    const position = addSecond ? '2' : '1';
    document.querySelector('#dispatch-containers [data-position="'+position+'"] input')?.focus({preventScroll:true});
}

function workspaceCaptureScroll() {
    const holder = document.querySelector('#container-grid-container .ag-body-viewport');
    const horizontal = document.querySelector('#container-grid-container .ag-body-horizontal-scroll-viewport') || holder;
    if (!holder || !hotGridInstance) return null;
    const widths = workspaceColumns.map((_,index)=>hotGridInstance.getColWidth(index));
    let start = 0;
    const anchors = workspaceColumns.map(([field], index)=>{
        const item = {field, offset:start-horizontal.scrollLeft};
        start += widths[index]; return item;
    }).filter(item=>item.offset>=0);
    const selected=hotGridInstance.getSelectedLast?.();
    const selectedRow=selected&&selected[0]>=0?hotGridInstance.getSourceDataAtRow(hotGridInstance.toPhysicalRow(selected[0])):null;
    const sorting=hotGridInstance.getPlugin?.('columnSorting')?.getSortConfig?.()||[];
    return {left:horizontal.scrollLeft,top:holder.scrollTop,anchors,
        selected:selectedRow?{id:selectedRow.order_id,field:hotGridInstance.colToProp(selected[1])}:null,
        sorting:sorting.map(item=>({...item,field:workspaceColumns[item.column]?.[0]}))};
}

function workspaceRestoreScroll(saved) {
    if (!saved) return;
    const grid = hotGridInstance;
    requestAnimationFrame(()=>{
        if (hotGridInstance !== grid) return;
        const holder = document.querySelector('#container-grid-container .ag-body-viewport');
        const horizontal = document.querySelector('#container-grid-container .ag-body-horizontal-scroll-viewport') || holder;
        if (!holder) return;
        if(saved.sorting?.length){
            const configs=saved.sorting.map(item=>({column:workspaceColumns.findIndex(([field])=>field===item.field),sortOrder:item.sortOrder})).filter(item=>item.column>=0);
            grid.getPlugin?.('columnSorting')?.sort(configs);
        }
        if(saved.selected){
            const physical=grid.getSourceData().findIndex(row=>row.order_id===saved.selected.id);
            const col=workspaceColumns.findIndex(([field])=>field===saved.selected.field);
            if(physical>=0&&col>=0){const visual=grid.toVisualRow(physical);if(visual!=null)grid.selectCell(visual,col,visual,col,false,false);}
        }
        const anchor = saved.anchors.find(item=>workspaceColumns.some(([field])=>field===item.field));
        let left = saved.left;
        if (anchor) {
            const index = workspaceColumns.findIndex(([field])=>field===anchor.field);
            left = workspaceColumns.slice(0,index).reduce((sum,_,col)=>sum+grid.getColWidth(col),0)-anchor.offset;
        }
        horizontal.scrollLeft = Math.max(0,left);
        holder.scrollTop = saved.top;
    });
}

function workspaceDuration(totalMinutes) {
    const minutes=Math.max(0,Math.floor(Math.abs(totalMinutes)));
    const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),rest=minutes%60;
    return [days?days+' วัน':'',hours?hours+' ชม.':'',rest||(!days&&!hours)?rest+' นาที':''].filter(Boolean).join(' ');
}

function workspaceTimeRenderer(instance, td, r, c, prop, value, properties) {
    TmsGrid.renderers.TextRenderer(instance, td, r, c, prop, value, properties);
    td.replaceChildren();
    const label = document.createElement('strong');
    const stamp = workspaceFormatDateTime(value);
    label.textContent = stamp ? stamp.split(' / ')[1] || '' : '＋ ระบุวันเวลา';
    const hint = document.createElement('small');
    hint.textContent = stamp ? stamp.split(' / ')[0] : 'ดับเบิลคลิกเพื่อเลือก';
    td.title = 'ดับเบิลคลิกเพื่อเลือกวันเวลา';
    td.append(hint, document.createElement('br'), label);
}

function workspaceFormatDateTime(value) {
    if (!value) return '';
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!match) return String(value);
    return `${match[3]}-${match[2]}-${match[1]}` + (match[4] ? ` / ${match[4]}:${match[5]}` : '');
}

function workspaceRevenueRenderer(instance, td, visual, col, prop, value, properties) {
    TmsGrid.renderers.TextRenderer(instance,td,visual,col,prop,value,properties);
    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
    td.replaceChildren();
    const amount = document.createElement('span');
    amount.textContent = Number(value||0).toLocaleString('th-TH',{minimumFractionDigits:2});
    const button = document.createElement('button');
    button.type='button'; button.textContent='＋ เพิ่ม / แก้ไข';
    button.className='workspace-revenue-button ml-1';
    button.setAttribute('aria-label','เพิ่มหรือแก้ไขรายได้อื่น '+row.order_id);
    button.onmousedown=event=>{event.preventDefault();event.stopPropagation();};
    button.onclick=event=>{event.stopPropagation();openWorkspaceRevenue(row.order_id);};
    td.append(amount,button);
}

function workspaceStationHeader(col, th) {
    if (col < 0) return;
    for (const name of [...th.classList]) if (name.startsWith('workspace-zone-')) th.classList.remove(name);
    th.classList.remove('workspace-station-start');
    const field = workspaceColumns[col]?.[0];
    const group = Object.keys(workspaceGroups).find(key => field === '_summary_'+key || workspaceGroups[key].fields.some(([prop])=>prop===field));
    if (!group) return;
    th.classList.add('workspace-zone-'+workspaceColors[group]);
    const previous = workspaceColumns[col-1]?.[0];
    if (!workspaceGroups[group].fields.some(([prop])=>prop===previous)) th.classList.add('workspace-station-start');
}

function workspaceCopyRenderer(instance, td, visual, col, prop, value, properties) {
    TmsGrid.renderers.TextRenderer(instance, td, visual, col, prop, value, properties);
    td.replaceChildren();
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = '↳ ดึงรถ + คนขับ';
    button.className = 'workspace-copy-button';
    button.onmousedown = event => { event.preventDefault(); event.stopPropagation(); };
    button.onclick = async event => {
        event.stopPropagation(); button.disabled = true;
        const row = instance.getSourceDataAtRow(instance.toPhysicalRow(visual));
        try {
            const orderId=row.order_id;
            const source = await workspacePreviousCrew(row, prop === '_copy_delivery' ? 2 : 3);
            if (!source.plate && !source.driver) { alert('ขาก่อนหน้ายังไม่มีทะเบียนรถหรือคนขับ'); return; }
            const target = prop === '_copy_delivery' ? 'leg2' : 'leg3';
            if(hotGridInstance!==instance)return;
            const latest=instance.getSourceData().find(item=>item.order_id===orderId);
            if(!latest)return;
            const existing = latest[target+'_plate'] || latest[target+'_driver'];
            if (existing && !confirm('แทนที่รถและคนขับด้วยข้อมูลจาก '+source.label+'?')) return;
            const current = instance.toVisualRow(instance.getSourceData().findIndex(item=>item.order_id===row.order_id));
            if (current == null) return;
            instance.setDataAtRowProp([[current,target+'_plate',source.plate||null],[current,target+'_driver',source.driver||null]],'crew-copy');
            document.getElementById('dispatch-stage-help').textContent = row.order_id+' · ดึงรถและคนขับจาก '+source.label+' แล้ว กรุณากดบันทึกตาราง';
        } catch (error) { alert(error.message); }
        finally { button.disabled = false; }
    };
    td.append(button);
}

async function workspacePreviousCrew(row, target) {
    // หากเปิดใน Modal อยู่ ให้ดึงจากลานแวะที่กำลังคีย์ใน Modal ก่อน
    const modal = typeof document !== 'undefined' ? document.getElementById('dispatch-modal') : null;
    const modalOpen = modal && !modal.classList.contains('hidden');
    if (modalOpen && typeof collectModalStopsPayload === 'function') {
        return workspaceResolvePreviousCrew(row, target, collectModalStopsPayload());
    }
    if (typeof workspaceStopsDirty !== 'undefined' && workspaceStopsDirty.has(row.order_id)) {
        return workspaceResolvePreviousCrew(row, target, workspaceStopsDirty.get(row.order_id));
    }
    const response = await fetch('/api/dispatch/stops/'+encodeURIComponent(row.order_id));
    const result = await response.json();
    if (!response.ok || !result.success || !Array.isArray(result.data)) throw new Error(result.message || 'โหลดข้อมูลลานแวะไม่สำเร็จ กรุณาลองใหม่');
    return workspaceResolvePreviousCrew(row, target, result.data);
}

function workspaceResolvePreviousCrew(row, target, stops = []) {
    const meaningful = crew => String(crew.plate||'').trim() || String(crew.driver||'').trim();
    const segment = target === 2 ? 'after_pickup' : 'after_delivery';

    // ดึงรถจาก "คนไปรับออก (pickup_plate)" ของลานแวะจุดสุดท้ายก่อน ถ้ายังไม่ได้ระบุค่อยดูคนเอาไปลง
    const candidates = stops
        .filter(item => item.segment === segment)
        .sort((a, b) => b.position - a.position)
        .flatMap(stop => [
            { plate: stop.pickup_plate ?? stop.plate, driver: stop.pickup_driver ?? stop.driver, label: `คนไปรับจากลานแวะ (${stop.location || '#' + stop.position})` },
            { plate: stop.drop_plate, driver: stop.drop_driver, label: `คนเอาลงลานแวะ (${stop.location || '#' + stop.position})` }
        ]);

    const previous = 'leg' + (target - 1);
    candidates.push({ plate: row[previous+'_plate'], driver: row[previous+'_driver'], label: target === 2 ? 'ขา 1 PICK UP' : 'ขา 2 DELIVERY' });
    if (target === 3) candidates.push(workspaceResolvePreviousCrew(row, 2, stops));
    return candidates.find(meaningful) || { plate: null, driver: null, label: 'ขาก่อนหน้า' };
}
