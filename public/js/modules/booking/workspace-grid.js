const workspaceDirty = new Map();
const workspaceSelected = new Set();
const workspaceUser = JSON.parse(localStorage.getItem('tms_user') || '{}');
const workspaceViewKey = 'dispatch-view-v4-' + (workspaceUser.id || 'local');
const workspaceDefaultView = () => ({job:true, pickup:true, container:true, travel_to_factory:true, crew_delivery:true, delivery:true, travel_to_return:true, returns:true, revenue:true, expense:true});
const workspaceTableExcluded = new Set(['_container2']);
let workspaceView = workspaceDefaultView();
let workspacePendingOnly = false;
let workspaceMode = ''; // เก็บโหมดงานของ Booking ที่เลือก

// 🎨 1. ตั้งค่าหมวดหมู่ตารางและสี (แยกรายได้-ค่าใช้จ่าย)
const workspaceGroups = {
    job: { label: 'ข้อมูลงาน', fields: [['_stage','สถานีปัจจุบัน'],['mode','MODE'],['customer_name','ลูกค้า'],['job_owner','เจ้าของงาน'],['origin','ต้นทาง'],['factory','โรงงาน'],['destination','ปลายทาง'],['container_size','ขนาดตู้']] },
    pickup: { label: '1. รับตู้', fields: [['leg1_plate','ทะเบียนรถ'],['leg1_driver','คนขับ'],['_accept_pickup','รับช่วงงาน'],['leg1_appointment','CY DATE'],['order_vgm_cutoff','VGM Cutoff'],['order_rent_date','IM · RENT DATE'],['order_demurrage','IM · DEMURRAGE (Time)'],['leg1_completed','รับตู้แล้ว']] },
    container: { label: '2. ข้อมูลตู้', fields: [['container_1_no','เบอร์ตู้'],['seal_1_no','SEAL'],['tare_1','TARE'],['max_gross_1','MAX GROSS'],['_container_status','สถานะเบอร์ตู้'],['_container2','ตู้ 2 · รายเที่ยว']] },
    travel_to_factory: { label: '3. เดินทาง', fields: [['_movement_delivery','ไปโรงงาน / ลาน / พัก'],['_stop_pickup','ลานฝากก่อนโรงงาน']] },
    crew_delivery: { label: '4. รถ / คนขับ', fields: [['_copy_delivery','ใช้รถ / คนขับเดิม'],['leg2_plate','ทะเบียนรถไปโรงงาน'],['leg2_driver','คนขับไปโรงงาน'],['_accept_delivery','รับช่วงงาน']] },
    delivery: { label: '5. โรงงาน', fields: [['leg2_appointment','เวลานัดโรงงาน'],['_arrival_delivery','เช็คอินถึงโรงงาน'],['_working_delivery','กำลังบรรจุ / ลงสินค้า'],['leg2_completed','บรรจุ / ลงสินค้าเสร็จ']] },
    travel_to_return: { label: 'เดินทางต่อ', fields: [['_movement_returns','เดินทางต่อ / ลาน / พัก'],['_stop_delivery','ลานฝากหลังโรงงาน'],['_copy_returns','ใช้รถ / คนขับเดิม'],['leg3_plate','ทะเบียนรถส่ง / คืนตู้'],['leg3_driver','คนขับส่ง / คืนตู้'],['_accept_returns','รับช่วงงาน']] },
    returns: { label: '6. ส่ง / คืนตู้', fields: [['actual_return_date','IM · RETURN DATE & TIME · คืนตู้จริง'],['order_return_cutoff','Cutoff Time'],['order_detention_date','IM · DETENTION DATE · กำหนดคืนตู้'],['_waiting_returns','รอลงตู้ / รอคืนตู้'],['leg3_completed','ลงตู้เสร็จ / เสร็จงาน']] },
    revenue: { label: 'รายได้ (ลูกค้า)', fields: [['trans_fee','ค่าขนส่ง'],['additional_total','รายได้อื่นรวม'],['additional_notes','หมายเหตุรายได้เพิ่ม'],['iv_no','IV']] },
    expense: { label: 'ค่าใช้จ่าย (ต้นทุน)', fields: [['trip_fee','ค่าเที่ยว'],['port_pass_fee','ค่าผ่านท่า'],['shore_fee','ชอร์'],['lift_fee','ยกตู้'],['deposit_fee','ฝากตู้'],['other_expense','ค่าใช้จ่ายอื่น'],['ar_no','AR']] }
};
const workspaceColors = {job:'slate', pickup:'sky', container:'blue', travel_to_factory:'teal', crew_delivery:'orange', delivery:'orange', travel_to_return:'teal', returns:'purple', revenue:'emerald', expense:'rose'};
const workspaceMoney = ['trip_fee','trans_fee','port_pass_fee','shore_fee','lift_fee','deposit_fee','other_expense'];
const workspaceReadOnly = new Set([...workspaceGroups.job.fields.map(([key])=>key), 'iv_no','ar_no','additional_total','additional_notes']);

// 🏷️ 2. เปลี่ยนชื่อหมวดอัตโนมัติตาม MODE
function workspaceGroupLabel(key) {
    const isImport = workspaceMode === 'IMPORT';
    const dynamicLabels = {
        pickup: isImport ? 'PICK UP · รับตู้หนักที่ท่าเรือ' : 'PICK UP · รับตู้เปล่าที่ลาน',
        container: 'ข้อมูลตู้ · ลงเบอร์ตู้หลังรับตู้',
        travel_to_factory: 'เดินทาง · ไปโรงงาน / ลานฝาก / จอดพัก',
        crew_delivery: 'รถ / คนขับ · ใช้คนเดิมหรือเปลี่ยน',
        delivery: isImport ? 'DELIVERY · เช็คอิน → ลงสินค้า → เสร็จ' : 'DELIVERY · เช็คอิน → บรรจุ → เสร็จ',
        travel_to_return: isImport ? 'หลังโรงงาน · ไปคืนตู้ / ลานฝาก / จอดพัก' : 'หลังโรงงาน · ไปท่าเรือ / ลานฝาก / จอดพัก',
        returns: isImport ? 'RETURN · รอคืนตู้ → คืนตู้เสร็จ' : 'RETURN · รอลงตู้ → ลงตู้เสร็จ / เสร็จงาน'
    };
    if(workspaceMode==='MIXED'&&['pickup','delivery','returns'].includes(key))return ({pickup:'EX รับตู้เปล่า / IM รับตู้หนัก',delivery:'EX โรงงานบรรจุ / IM โรงงานลงสินค้า',returns:'EX ส่งตู้หนักเข้าท่า / IM คืนตู้เปล่าที่ลาน'})[key];
    return (['pickup','delivery','returns'].includes(key)?(isImport?'IM · ':'EX · '):'')+(dynamicLabels[key] || workspaceGroups[key].label);
}

// ⏰ 3. ระบบแจ้งเตือนเวลา (VGM / Cutoff)
function workspaceDeadline(value, now = Date.now()) {
    if (!value) return null;
    const text = String(value).replace(' ','T');
    const deadline = Date.parse(/[zZ]$|[+-]\d{2}:\d{2}$/.test(text) ? text : text+'+07:00');
    if(!Number.isFinite(deadline)) return null;
    const minutes = Math.ceil((deadline - now)/60000);
    
    if (minutes <= 0) return { level: 'overdue', text: 'เลยเวลา '+workspaceDuration(minutes) };
    if (minutes <= 120) return { level: 'red', text: 'เหลือ '+workspaceDuration(minutes) };
    if (minutes <= 180) return { level: 'yellow', text: 'เหลือ '+workspaceDuration(minutes) };
    return { level: 'normal', text: '' };
}

function workspaceReady() {
    if (!workspaceDirty.size) return true;
    alert('⚠️ กรุณาบันทึกช่องที่แก้ไขก่อนเปลี่ยนมุมมองตัวกรอง');
    return false;
}

async function workspaceRequest(url, body) {
    const response = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({user_id:workspaceUser.id, ...body}) });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'บันทึกไม่สำเร็จ');
    return result;
}

function workspaceBuildColumns(all = false) {
    const fields = [['_checkbox','เลือก'],['_action','จัดรถ'],['order_id','Order ID'],['booking_no','Booking']];
    const groups = [{label:'จัดการ',colspan:2},{label:'เลขอ้างอิง',colspan:2}];
    for (const [key, group] of Object.entries(workspaceGroups)) {
        if (all || workspaceView[key] !== false) {
            const source=typeof workspaceStationFields==='function'?workspaceStationFields(key,all):group.fields;
            const selected = all?source:source.filter(([key])=>!workspaceTableExcluded.has(key));
            fields.push(...selected);
            groups.push({label:workspaceGroupLabel(key), colspan:selected.length});
        } else if(typeof workspaceActiveTab==='undefined'||workspaceActiveTab==='overview') {
            fields.push(['_summary_'+key,'สรุปหมวด · กดเพื่อกาง']);groups.push(workspaceGroupLabel(key));
        }
    }
    const result=!all&&typeof workspaceArrangeColumns==='function'?workspaceArrangeColumns(fields):{fields,groups};
    if(!all)workspaceColumns = result.fields;
    return result;
}

function workspaceSummary(row, key) {
    if(key==='job')return [tmsOperationStage(row).label,row.mode,row.customer_name].filter(Boolean).join(' · ');
    if (key === 'revenue') return [row.iv_no, 'รายได้: ฿'+(row.trans_fee||0)].filter(Boolean).join(' · ');
    if (key === 'expense') return [row.ar_no, 'คชจ: ฿'+(row.trip_fee||0)].filter(Boolean).join(' · ');
    if (key === 'container') return [row.container_1_no, row.container_2_no].filter(Boolean).join(' / ');
    if (['travel_to_factory','travel_to_return'].includes(key)) return workspaceMovementLabel(row,key==='travel_to_factory'?2:3);
    if (key === 'crew_delivery') return [row.leg2_plate||'ใช้รถจากช่วงก่อน',row.leg2_driver].filter(Boolean).join(' · ');
    const prefix = {pickup:'leg1', delivery:'leg2', returns:'leg3'}[key];
    if (prefix) return [row[prefix+'_plate'] || 'รอจัดรถ', row[prefix+'_driver'], key==='returns' ? '' : workspaceFormatDateTime(row[prefix+'_appointment']) || 'ยังไม่ระบุ'].filter(Boolean).join(' · ');
    return workspaceGroups[key].fields.map(([field])=>row[field]).filter(Boolean).slice(0,3).join(' · ');
}

initContainerHandsontable = function(data) {
    const modes = [...new Set(data.map(row=>row.mode))];
    workspaceMode = modes.length === 1 ? modes[0] : modes.length?'MIXED':'EXPORT';
    if (hotGridInstance) hotGridInstance.destroy();
    
    const { fields, groups } = workspaceBuildColumns();
    for (const row of data) {
        row._checkbox = workspaceSelected.has(row.order_id);
        row._stage=tmsOperationStage(row).label;
        row._container_status=tmsOperationContainer(row);
        row.additional_total = (row.additional_revenue || []).reduce((sum,item)=>sum+Math.round(Number(item.amount||0)*100),0)/100;
        row.additional_notes = (row.additional_revenue || []).map(item=>[item.type,item.note].filter(Boolean).join(': ')).join(' · ');
        for (const [field, fallback] of [['leg1_appointment','cy_date'],['leg2_appointment',row.mode==='IMPORT'?'unload_date':'load_date'],['order_vgm_cutoff','vgm_cutoff'],['order_return_cutoff','cutoff_time']]) {
            if (row[field] == null) row[field] = row[fallback] || null;
        }
        if(typeof workspacePrepareImport==='function')workspacePrepareImport(row);
        for (const key of Object.keys(workspaceGroups)) row['_summary_'+key] = workspaceSummary(row,key);
    }
    
    let renderedGrid;
    hotGridInstance = new Handsontable(document.getElementById('container-grid-container'), {
        data, 
        columns: fields.map(([field]) => {
            const column = { data: field, readOnly: workspaceReadOnly.has(field) || field.startsWith('_summary') || ['_action','order_id','booking_no'].includes(field) };
            const groupKey = field.startsWith('_summary_') ? field.slice(9) : Object.keys(workspaceGroups).find(key => workspaceGroups[key].fields.some(([prop])=>prop===field));
            column.className = 'workspace-zone-' + (workspaceColors[groupKey] || 'slate');
            const groupFields = fields.filter(([prop]) => prop === '_summary_'+groupKey || workspaceGroups[groupKey]?.fields.some(([key])=>key===prop));
            if (groupFields[0]?.[0] === field) column.className += ' workspace-station-start';
            if (field.includes('appointment')) {
                column.className += ' workspace-time-cell';
                column.renderer = workspaceTimeRenderer;
            }
            if(typeof workspaceImportTimeField==='function'&&workspaceImportTimeField(field))column.renderer=workspaceImportRenderer;
            if (field.startsWith('_copy_')) {
                column.readOnly = true;
                column.renderer = workspaceCopyRenderer;
            }
            if (field === 'additional_total') column.renderer = workspaceRevenueRenderer;
            if (field === 'additional_notes') column.renderer=(instance,td,r,c,p,value,properties)=>{Handsontable.renderers.TextRenderer(instance,td,r,c,p,value,properties);td.title=value||'';};
            if (field === '_container2') {column.readOnly=true;column.renderer=workspaceSecondContainerRenderer;}
            if (field === '_container_status') {column.readOnly=true;column.renderer=workspaceContainerStatusRenderer;}
            if (field.startsWith('_movement_')) {column.readOnly=true;column.renderer=workspaceMovementRenderer;}
            if (/^_(arrival|working|waiting)_/.test(field)) {column.readOnly=true;column.renderer=workspaceProcessActivityRenderer;}
            if (field.startsWith('_accept_')) {column.readOnly=true;column.renderer=workspaceHandoffRenderer;}
            
            // Render Time Warnings
            if(field === 'order_vgm_cutoff' || field === 'order_return_cutoff') {
                column.renderer = (instance, td, r, c, p, value, properties) => {
                    td.classList.remove('deadline-yellow','deadline-red','deadline-overdue');
                    const sourceRow=instance.getSourceDataAtRow(instance.toPhysicalRow(r));
                    if(sourceRow.mode==='IMPORT'){Handsontable.renderers.TextRenderer(instance,td,r,c,p,'—',properties);return;}
                    Handsontable.renderers.TextRenderer(instance, td, r, c, p, workspaceFormatDateTime(value), properties);
                    const row = instance.getSourceDataAtRow(instance.toPhysicalRow(r));
                    td.classList.remove('deadline-yellow','deadline-red','deadline-overdue');
                    const isFinished = field === 'order_vgm_cutoff' ? row.leg1_completed : row.leg3_completed || row.actual_return_date;
                    const warning = isFinished ? null : workspaceDeadline(value);
                    if(warning && warning.level !== 'normal') {
                        td.classList.add('deadline-' + warning.level);
                        td.append(document.createElement('br'), document.createTextNode(warning.text));
                        td.title = field === 'order_vgm_cutoff' ? '🚨 VGM Cutoff' : '🚨 Port Cutoff';
                    }
                };
            }
            if (field === '_checkbox' || field.endsWith('_completed') || field.endsWith('_is_drop') || field === 'is_drop_only') column.type = 'checkbox';
            if (/^leg[123]_completed$/.test(field)) column.renderer = workspaceCompletionRenderer;
            if (workspaceMoney.includes(field)) { column.type = 'numeric'; column.numericFormat = {pattern:'0,0.00'}; }
            if (/^(tare|max_gross)_/.test(field)) { column.type = 'numeric'; column.renderer=workspaceWeightRenderer; }
            if (field.endsWith('_plate') || field.endsWith('_driver')) { column.type = 'autocomplete'; column.source = field.endsWith('_plate') ? globalTruckList : globalDriverList; column.strict = false; }
            if(field==='_stop_pickup'||field==='_stop_delivery') { column.readOnly=true; column.renderer=(instance,td,r)=>{const row=instance.getSourceDataAtRow(instance.toPhysicalRow(r));td.textContent=workspaceStopLabel(row,field==='_stop_pickup'?'after_pickup':'after_delivery');td.title=td.textContent;}; }
            if (field === '_action') {
                column.renderer = (instance, td, r) => {
                    td.replaceChildren(); 
                    const btn = document.createElement('button');
                    btn.innerHTML = '<i class="fa-solid fa-truck-fast"></i> จัดรถ';
                    if(typeof workspaceMarkCompletedTrip==='function')workspaceMarkCompletedTrip(btn,instance.getSourceDataAtRow(instance.toPhysicalRow(r)));
                    btn.className = 'w-full bg-blue-100 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-300 px-2 py-1 rounded shadow-sm text-[10px] font-bold transition-all';
                    btn.onclick = () => openDispatchModal(r);
                    btn.onmousedown = event => { event.preventDefault(); event.stopPropagation(); };
                    td.append(btn);
                };
            }
            return column;
        }), 
        nestedHeaders: [groups, fields.map(([,label])=>label)], rowHeaders: true, fixedColumnsLeft: 2, width: '100%', height: '100%',
        colWidths: fields.map(([field]) => {
            const fallback=field.startsWith('_movement_')?205 : field.startsWith('_stop_')?200 : field==='_container2'||field==='additional_notes'?240 : field==='_checkbox'?45 : field==='_action'?90 : field==='additional_total'?170 : field.startsWith('_summary')?220 : field==='order_id'?140 : field==='booking_no'?140 : field.endsWith('_driver')?160 : field.includes('appointment')||field.includes('cutoff')||field.includes('detention')||field==='actual_return_date'||field==='order_demurrage'?220 : field.endsWith('_completed')?190 : /^_(arrival|working|waiting)_/.test(field)?170 : field==='_container_status'?150 : 110;
            return typeof workspaceLayoutWidth==='function'?workspaceLayoutWidth(field,fallback):fallback;
        }),
        rowHeights: index => workspaceContainerRowHeight(renderedGrid,data,index), columnHeaderHeight: [34, 30], wordWrap: false, manualColumnResize: true, columnSorting: true, filters: true, dropdownMenu: true,
        manualColumnMove: typeof workspaceBeforeColumnMove==='function',
        beforeColumnMove(columns,target){if(typeof workspaceBeforeColumnMove==='function')return workspaceBeforeColumnMove(this,columns,target);},
        afterColumnMove(columns,target,drop,possible,changed){if(typeof workspaceAfterColumnMove==='function')workspaceAfterColumnMove(this,possible,changed);},
        afterGetColHeader: workspaceStationHeader,
        beforeKeyDown: workspaceGridKeyDown,
        afterRenderer: workspaceProcessRowStyle,
        cells(row,col){const field=fields[col]?.[0],item=data[row];return item&&typeof workspaceFieldApplies==='function'&&!workspaceFieldApplies(item,field)?{readOnly:true}:{};},
        afterColumnResize(size,column){if(typeof workspaceRememberColumnWidth==='function')workspaceRememberColumnWidth(this,size,column);if(typeof workspaceScheduleHorizontal==='function')workspaceScheduleHorizontal();},
        afterOnCellMouseDown(event, coords) {
            if(coords.row < 0) return;
            const field = hotGridInstance.colToProp(coords.col);
            const item=hotGridInstance.getSourceDataAtRow(hotGridInstance.toPhysicalRow(coords.row));
            if(field==='_stop_pickup'||field==='_stop_delivery'){openWorkspaceStops(item,{segment:field==='_stop_pickup'?'after_pickup':'after_delivery'});return;}
            if(event.detail===2 && (/(_appointment|_cutoff|actual_.*_date)$/.test(field)||(typeof workspaceImportTimeField==='function'&&workspaceImportTimeField(field)))){workspaceEditTime(coords.row,field);return;}
            if(String(field).startsWith('_summary_'))workspaceToggleGroup(field.slice(9),true);
        },
        licenseKey: 'non-commercial-and-evaluation',
        afterChange(changes, source) {
            workspaceTrackChanges(this,changes,source);
        }
    });
    renderedGrid=hotGridInstance;
    renderDispatchStages(document.getElementById('filter-booking-no').value, data);
    if(typeof workspaceUpdateProgress==='function')workspaceUpdateProgress();
    if(typeof workspaceScheduleHorizontal==='function')workspaceScheduleHorizontal();
};

function workspaceTrackChanges(instance,changes,source) {
    if(!changes||source==='loadData')return;
    const suggestions=workspaceFleetSuggestions(changes,instance,source);
    const all=[...changes,...workspaceProcessExtraChanges(instance,changes,source)];
    const affected=new Set(),writes=[];
    for(const [visual,field,old,value]of all){
        const physical=instance.toPhysicalRow(visual),row=instance.getSourceDataAtRow(physical);
        if(!row||old===value)continue;
        if(field==='_checkbox'){if(value)workspaceSelected.add(row.order_id);else workspaceSelected.delete(row.order_id);continue;}
        if(row[field]!==value)writes.push([physical,field,value]);
        const patch=workspaceDirty.get(row.order_id)||{order_id:row.order_id};
        if(field==='order_detention_date'&&!all.some(change=>change[0]===visual&&change[1]==='order_detention_manual')){
            patch.order_detention_manual=true;row.order_detention_manual=true;
        }
        patch[field]=value===''?null:value;workspaceDirty.set(row.order_id,patch);
        affected.add(physical);
    }
    if(writes.length)instance.setSourceDataAtCell(writes,'process-source');
    const summaries=[];
    for(const physical of affected){
        const row=instance.getSourceDataAtRow(physical);workspaceRefreshRowStatus(row);
        for(const field of ['_stage','_container_status',...Object.keys(workspaceGroups).map(key=>'_summary_'+key)])summaries.push([physical,field,row[field]]);
    }
    if(summaries.length)instance.setSourceDataAtCell(summaries,'process-source');
    if(suggestions.length)instance.setDataAtRowProp(suggestions,'fleet-auto');
    if(typeof workspaceOfferNewFleet==='function')workspaceOfferNewFleet(changes,source);
    editedRowIndices=new Set([...workspaceDirty.keys()]);updateSaveStatusBadge();
    if(typeof workspaceUpdateProgress==='function')workspaceUpdateProgress();
    queueMicrotask(()=>{if(hotGridInstance===instance)instance.render();});
}

focusDispatchColumns = function() {};

renderDispatchStages = function(booking, rows) {
    const host = document.getElementById('dispatch-station-controls'); host.replaceChildren();
    const bookings = typeof TmsFilters === 'undefined' ? [booking].filter(Boolean) : TmsFilters.values(booking);
    const bookingLabel = bookings.length > 1 ? bookings.length+' Booking' : booking;
    document.getElementById('dispatch-booking-summary').textContent = booking ? `${bookingLabel} · ${rows.length} เที่ยว · ${[...new Set(rows.map(row=>row.customer_name).filter(Boolean))].join(', ')}` : 'เลือก Booking จากตัวกรองด้านบนเพื่อทำงานหลายเที่ยว';
    
    workspaceRenderTabs(host);
};

function workspaceRefresh(resetHorizontal=true) {
    const scroll = workspaceCaptureScroll();
    const rows = hotGridInstance?.getSourceData();
    if (rows) initContainerHandsontable(rows);
    else applyFilters();
    // Each tab starts at its own first column; keep row position and Order sorting.
    if (scroll&&resetHorizontal) {scroll.left=0;scroll.anchors=[];}
    workspaceRestoreScroll(scroll);
}
const workspaceOldApply = applyFilters;

applyFilters = function() {
    if(workspaceDirty.size) return;
    dispatchStage = 'all'; 
    workspaceOldApply();
    if(workspacePendingOnly) {
        filteredList = filteredList.filter(row => getDispatchStage(row) !== 'done');
        initContainerHandsontable(filteredList);
    }
};

saveGridChanges = async function() {
    if(!await workspaceFinishEditing()){alert('กรุณาตรวจข้อมูลในช่องที่กำลังแก้ไข');return false;}
    if(typeof workspaceFleetOffers!=='undefined')await workspaceFleetOffers;
    for(const input of document.querySelectorAll('.workspace-second-card input'))if(!input.reportValidity())return false;
    if(!workspaceDirty.size) return true;
    const btn = document.getElementById('btn-save-grid'); btn.disabled = true;
    try {
        const operations = [], finances = [];
        for(const patch of workspaceDirty.values()) {
            const op = {order_id: patch.order_id}, finance = {order_id: patch.order_id};
            for(const [key, value] of Object.entries(patch)) if(key !== 'order_id') (workspaceMoney.includes(key) ? finance : op)[key] = value;
            if(Object.keys(op).length > 1) operations.push(op);
            if(Object.keys(finance).length > 1) finances.push(finance);
        }
        if(finances.length) await workspaceRequest('/api/dispatch/finance', { data: finances });
        if(finances.length) for(const patch of workspaceDirty.values()) for(const key of workspaceMoney) delete patch[key];
        if(operations.length) await workspaceRequest('/api/shipments', { dispatch_patch: true, data: operations });
        
        workspaceDirty.clear(); editedRowIndices.clear(); updateSaveStatusBadge(); await loadContainerGridData(); return true;
    } catch(err) { alert('❌ ' + err.message); return false; }
    finally { btn.disabled = false; }
};

// 🔎 4. ตัวกรองสัมพันธ์กัน (Cascading Filter)
handleCrossFilter = function(event) {
    if(!workspaceReady()) return;
    const ids = ['filter-run-date', 'filter-customer', 'filter-booking-no'];
    const props = ['run_date', 'customer_name', 'booking_no'];
    const changedIndex = ids.indexOf(event?.target?.id || document.activeElement?.id);
    const priority = [changedIndex, ...ids.map((_,i)=>i)].filter((item, i, arr) => item >= 0 && arr.indexOf(item) === i);
    
    let available = rawShipmentList;
    const cleared = [];
    
    for(const idx of priority) {
        const input = document.getElementById(ids[idx]);
        if(!input.value) continue;
        const val = input.value.trim();
        const matching = available.filter(row => (idx === 0 ? String(row[props[0]]||'').slice(0,10) : String(row[props[idx]]||'').trim()) === val);
        if(matching.length > 0) available = matching;
        else { input.value = ''; cleared.push(['วันที่','ลูกค้า','Booking'][idx]); }
    }
    
    updateDropdownOptions(); applyFilters();
    if(cleared.length) document.getElementById('dispatch-stage-help').innerHTML = `<span class="text-rose-600 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> ล้างค่าตัวกรองที่ไม่สัมพันธ์กัน: ${cleared.join(', ')}</span>`;
    else document.getElementById('dispatch-stage-help').textContent = 'เลือกแท็บเพื่อดูรายละเอียดทีละส่วน · ข้อมูลที่กรอกค้างยังอยู่จนกดบันทึก';
};

// เครื่องมือมุมมอง
window.addEventListener('DOMContentLoaded', () => {
    const host = document.getElementById('dispatch-primary-views');
    const tools = document.createElement('div'); tools.className = 'workspace-view-tabs';
    
    const pendingLabel = document.createElement('label'); pendingLabel.className = 'flex items-center gap-1.5 ml-auto text-xs font-bold text-amber-700 bg-amber-50 px-2 py-1 rounded border border-amber-200 cursor-pointer';
    const pendingCb = document.createElement('input'); pendingCb.type = 'checkbox'; pendingCb.className = 'accent-amber-600';
    pendingCb.onchange = () => { if(!workspaceReady()){ pendingCb.checked = !pendingCb.checked; return; } workspacePendingOnly = pendingCb.checked; containerQuickFilter = ''; applyFilters(); };
    pendingLabel.append(pendingCb, document.createTextNode('เฉพาะงานค้าง')); tools.append(pendingLabel);
    host.append(tools);
});
