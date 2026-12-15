// 🌟 โค้ดส่วนนี้จะสั่งเปิดแท็บ "ผู้ใช้งาน" อัตโนมัติเมื่อเข้ามาหน้า Admin
window.addEventListener('DOMContentLoaded', () => {
            const requested = location.hash.slice(1);
            if(!operationsMaster&&operationsTypes.includes(requested)){location.replace('/master-data.html#'+requested);return;}
            switchMasterTab(Object.hasOwn(masterConfigs, requested) ? requested : operationsMaster?'trucks':'users');
        });

        // --- 📊 State & Configs ---
        let masterStore=null,masterSaving=false,masterLoading=false,masterReloadRequired=false;
        let currentMasterType = 'users';
        let hotMasterInstance = null;
        let originalTableData = []; 
        let deletedIdsList = []; 
        let globalRolesList = ['Admin', 'User', 'Operation']; 
        let globalTruckList = [];
        let globalDriverList = [];
        let globalTruckTypes = {};
        let globalCustomersList = []; 
        let customerEditingKey=null;
        const operationsMaster=typeof document!=='undefined'&&document.body?.dataset.masterWorkspace==='operations';
        const operationsTypes=['trucks','driver_info','truck_assignments','customers','rates'];

        const masterConfigs = {
            users: {
                title: 'จัดการผู้ใช้งานระบบ (Users)', icon: 'fa-users', endpoint: '/api/users',
                headers: ['ID', 'Username', 'ชื่อ-นามสกุล', 'อีเมล', 'กลุ่มสิทธิ์ (Role)', 'สถานะ'],
                columns: [
                    { readOnly: true, className: 'bg-slate-50 htCenter' }, { type: 'text' }, { type: 'text' }, { type: 'text' }, 
                    { type: 'dropdown', source: function(query, process) { process(globalRolesList); } }, 
                    { type: 'dropdown', source: ['ACTIVE', 'INACTIVE'] }
                ]
            },
            roles: {
                title: 'จัดการกลุ่มสิทธิ์ (Roles)', icon: 'fa-user-shield', endpoint: '/api/roles',
                headers: ['ID', 'ชื่อกลุ่มสิทธิ์', 'มอนิเตอร์', 'บุคกิ้ง', 'จัดรถ', 'วางบิล', 'แอดมิน', 'แดชบอร์ด', 'ข้อมูลหลัก / รถและคนขับ', 'จับคู่ลูกค้า LINE'],
                columns: [ 
                    { readOnly: true, className: 'bg-slate-50 htCenter' }, { type: 'text' }, { type: 'checkbox', className: 'htCenter htMiddle' }, 
                    { type: 'checkbox', className: 'htCenter htMiddle' }, { type: 'checkbox', className: 'htCenter htMiddle' }, 
                    { type: 'checkbox', className: 'htCenter htMiddle' }, { type: 'checkbox', className: 'htCenter htMiddle' },
                    { type: 'checkbox', className: 'htCenter htMiddle' },
                    { type: 'checkbox', className: 'htCenter htMiddle' }, { type: 'checkbox', className: 'htCenter htMiddle' }
                ]
            },
            trucks: {
                title: 'จัดการข้อมูลรถ (Trucks)', icon: 'fa-truck', endpoint: '/api/trucks',
                headers: [
                    'ID', 'ป้ายทะเบียน', 'ประเภทรถ', 'สถานะ', 'ยี่ห้อรถ (Brand)', 'รุ่น (Model)'
                ],
                columns: [
                    { readOnly: true, className: 'bg-slate-50 htCenter' }, 
                    { type: 'text', className: 'font-bold text-primary' }, 
                    { type: 'text', className: 'htCenter' },
                    { type: 'dropdown', source: ['ACTIVE', 'INACTIVE', 'MAINTENANCE'], className: 'htCenter font-bold' },
                    { type: 'text' }, { type: 'text' }
                ]
            },
            driver_info: {
                title: 'จัดการพนักงานขับรถ (Drivers)', icon: 'fa-id-card', endpoint: '/api/driver_info',
                headers: ['ID', 'ชื่อ-นามสกุล', 'ชื่อเล่น', 'เบอร์โทรศัพท์', 'สถานะ'],
                columns: [
                    { readOnly: true, className: 'bg-slate-50 htCenter' }, { type: 'text' }, { type: 'text' }, { type: 'text' }, 
                    { type: 'dropdown', source: ['ACTIVE', 'INACTIVE', 'RESIGNED'] }
                ]
            },
            truck_assignments: {
                title: 'จับคู่รถและคนขับประจำคัน (Assignments)', icon: 'fa-link', endpoint: '/api/truck_assignments',
                headers: ['ID', 'ป้ายทะเบียนรถ', 'ประเภทรถ', 'คนขับประจำคัน'],
                columns: [
                    { readOnly: true, className: 'bg-slate-50 htCenter' }, 
                    { type: 'dropdown', strict: true, source: function(query, process) { process(globalTruckList); }, className: 'font-bold text-primary' }, 
                    { type: 'text', readOnly: true, className: 'htMiddle bg-slate-50' }, 
                    { type: 'dropdown', strict: true, source: function(query, process) { process(globalDriverList); } }  
                ]
            },
            customers: {
                title: 'ลูกค้าและชื่อออกบิล', icon: 'fa-building', endpoint: '/api/customers',
                headers: ['ID', 'รหัสลูกค้า (No.)', 'ชื่อบริษัทเต็ม', 'ชื่อย่อ (ใช้ค้นหา)', 'ชื่อเปิดบิล (Billing)', 'เบอร์ติดต่อ', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เครดิต (วัน)'],
                columns: [
                    { readOnly: true, className: 'bg-slate-50 htCenter' }, { type: 'text' }, { type: 'text' }, { type: 'text', className: 'font-bold text-primary' }, 
                    { type: 'text' }, { type: 'text' }, { type: 'text' }, { type: 'text' }, { type: 'numeric', className: 'htCenter font-bold text-emerald-700' }
                ]
            },
            rates: {
                title: 'จัดการเรทราคา (Rates)', icon: 'fa-hand-holding-dollar', endpoint: '/api/rates',
                headers: [
                    "ID", "ลูกค้า", "ชื่องาน", "ต้นทาง", "ปลายทาง", "รูปแบบวิ่ง", "จำนวนตู้", 
                    "ประเภทงาน",
                    "ค่าเที่ยว 6W", "ค่าเที่ยว 10W", "ค่าเที่ยว 12W", "ค่าเที่ยว(สด)", 
                    "ค่าขนส่ง 6W", "ค่าขนส่ง 10W", "ค่าขนส่ง 12W", "ค่าขนส่ง(สด)"
                ],
                columns: [
                    { readOnly: true, className: 'bg-slate-50 htCenter' }, 
                    { type: 'autocomplete', strict: true, filter: true, source: function(query, process) { process(globalCustomersList); }, className: 'font-bold text-primary' }, 
                    { type: 'text', className: 'font-bold' }, { type: 'text' }, { type: 'text' }, { type: 'text' }, { type: 'numeric', className: 'htCenter' },
                    { type: 'dropdown', source: ['Domestic', 'CONTAINER'], className: 'htCenter' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-orange-700' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-orange-700' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-orange-700' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-orange-700' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-blue-700 font-bold' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-blue-700 font-bold' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-blue-700 font-bold' }, 
                    { type: 'numeric', numericFormat: { pattern: '0,0.00' }, className: 'text-blue-700 font-bold' }  
                ]
            }
        };
        if(operationsMaster)for(const key of operationsTypes)masterConfigs[key].endpoint='/api/master-data/'+key;

        function getUIState(tableName) {
            const user = JSON.parse(localStorage.getItem('tms_user'));
            if (!user) return {};
            return JSON.parse(localStorage.getItem(`tms_ui_${tableName}_${user.username}`)) || {};
        }

        function saveUIState(tableName, stateData) {
            const user = JSON.parse(localStorage.getItem('tms_user'));
            if (!user) return;
            const existing = getUIState(tableName);
            localStorage.setItem(`tms_ui_${tableName}_${user.username}`, JSON.stringify({ ...existing, ...stateData }));
        }

        async function switchMasterTab(type,force=false) {
            if(operationsMaster&&!operationsTypes.includes(type))return;
            if(masterLoading||(masterSaving&&!force))return;
            if(!force&&hotMasterInstance){if(!await finishMasterEditing())return;captureMasterRows();}
            if(!force&&(masterStore?.dirty||deletedIdsList.length)&&!confirm('มีข้อมูลยังไม่บันทึก ต้องการออกจากหมวดนี้โดยไม่บันทึกหรือไม่?'))return;
            if (!Object.hasOwn(masterConfigs, type)) return;
            const previousType=currentMasterType;masterLoading=true;
            history.replaceState(null, '', '#'+type);
            document.dispatchEvent(new CustomEvent('tms:master-tab-changed'));
            currentMasterType = type;
            document.getElementById('btn-save-master').disabled=true;
            const cfg = masterConfigs[type];

            document.getElementById('table-title').innerHTML = `<i class="fa-solid ${cfg.icon}"></i> ${cfg.title}`;
            document.getElementById('global-search').value = ''; 

            document.querySelectorAll('.sidebar-item').forEach(b => {
                b.classList.remove('bg-emerald-50', 'text-emerald-700', 'border-r-4', 'border-emerald-600', 'font-semibold');
                b.classList.add('text-slate-600');
            });
            const activeBtn = document.getElementById('menu-' + type);
            if(activeBtn) activeBtn.classList.add('bg-emerald-50', 'text-emerald-700', 'border-r-4', 'border-emerald-600', 'font-semibold');

            if (type === 'rates') {
                try {
                    const custRes = await fetch(operationsMaster?'/api/master-data/customers':'/api/customers',{cache:'no-store'});
                    const custResult = await custRes.json();
                    if (custResult.success && custResult.data) {
                        globalCustomersList = custResult.data.map(c => c[3]).filter(Boolean); 
                    }
                } catch(e) {}
            }

            try {
                let rawRows = [];
                const response = await fetch(cfg.endpoint,{cache:'no-store'});
                if(!response.ok)throw Error('โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่');
                if (response.ok) {
                    const result = await response.json();
                    if(!result.success)throw Error(result.message||'โหลดข้อมูลไม่สำเร็จ');
                    if(!Array.isArray(result.data))throw Error('ข้อมูลตอบกลับไม่ครบ กรุณาลองโหลดใหม่');
                    if(currentMasterType!==type)return;
                    if (result.success && Array.isArray(result.data)) {
                        rawRows = result.data;
                    }
                    if (type === 'users' && result.roleList) globalRolesList = result.roleList;
                    if (type === 'truck_assignments') {
                        if (result.truckList) globalTruckList = result.truckList;
                        if (result.driverList) globalDriverList = result.driverList;
                        globalTruckTypes=result.truckTypes||{};
                    }
                }

                masterStore=new AdminMasterStore(cfg.headers.length,rawRows);deletedIdsList=[];
                let safeData=masterStore.rows();
                if(!safeData.length)safeData=[new Array(cfg.headers.length+1).fill(null)];

                if (hotMasterInstance) {
                    hotMasterInstance.destroy();
                    hotMasterInstance = null;
                }

                let dynamicHeaders = [...cfg.headers, 'จัดการ'];
                let dynamicColumns = [...cfg.columns, { 
                    readOnly: true, 
                    renderer: function(instance, td, row) {
                        td.innerHTML = (type==='customers'?`<button class="btn-action-edit" onclick="editMasterCustomer(${row})" title="แก้ไขข้อมูลลูกค้า">แก้ไข</button>`:'')+`<button class="btn-action-delete" onclick="deleteSingleRow(${row})" title="ลบรายการนี้"><i class="fa-solid fa-trash"></i> ลบ</button>`;
                        td.className = 'htCenter htMiddle';
                        return td;
                    }
                }];

                originalTableData = JSON.parse(JSON.stringify(safeData)); 
                const uiState = getUIState('master_' + type);

                document.body.classList.toggle('admin-roles-view',type==='roles');
                hotMasterInstance = new TmsGrid(document.getElementById('hot-master-container'), {
                    data: safeData,
                    colHeaders: dynamicHeaders,
                    columns: dynamicColumns,
                    rowHeaders: true, minSpareRows: 1, width: '100%', height: '100%',
                    manualColumnResize: true, manualColumnMove: true, filters: true,
                    dropdownMenu: ['filter_by_condition', 'filter_by_value', 'filter_action_bar', '---------', 'clear_column'],
                    hiddenColumns: { columns: uiState.hiddenColumns || [], indicators: true },
                    colWidths: type==='roles'?[50,200,110,100,100,100,100,110,150,150,80]:uiState.colWidths || undefined,
                    rowHeights:type==='roles'?48:undefined,
                    columnHeaderHeight:type==='roles'?48:undefined,
                    stretchH: ['rates','roles'].includes(type) ? 'all' : 'none',
                    cells: function(row, col) {
                        let cp = {};
                        if (this.instance) {
                            let rData = this.instance.getSourceDataAtRow(this.instance.toPhysicalRow(row));
                            if(rData&&masterStore.changed(rData[cfg.headers.length]))cp.className='ht-unsaved';
                        }
                        return cp;
                    },
                    afterChange: function(changes, source) {
                        if(!changes||['loadData','master-key'].includes(source))return;
                        if(type==='truck_assignments'&&source!=='fleet-type')for(const [row,prop,old,value]of changes)
                            if(Number(prop)===1&&old!==value)this.setDataAtRowProp(row,2,globalTruckTypes[value]||'','fleet-type');
                        captureMasterRows();this.render();
                        if(type==='roles'&&typeof adminRenderRoleSummary==='function')adminRenderRoleSummary(masterStore.rows());
                    },

                    afterColumnResize: function() { saveUIState('master_' + currentMasterType, { colWidths: this.getPlugin('manualColumnResize').manualColumnWidths }); }
                });
                masterReloadRequired=false;
                if(typeof adminRenderRoleSummary==='function')adminRenderRoleSummary(type==='roles'?rawRows:null);
                document.getElementById('btn-save-master').disabled=false;
            } catch (err) {
                currentMasterType=previousType;history.replaceState(null,'','#'+previousType);
                const previous=masterConfigs[previousType];
                document.getElementById('table-title').textContent=previous.title;
                document.getElementById('btn-save-master').disabled=!hotMasterInstance;
                alert(err.message);
            } finally {masterLoading=false;}
        }

        function captureMasterRows(){
            if(!hotMasterInstance||!masterStore)return;
            const writes=masterStore.capture(hotMasterInstance.getSourceData());
            if(writes.length)hotMasterInstance.setSourceDataAtCell(writes,'master-key');
            originalTableData=masterStore.rows();
        }
        async function finishMasterEditing(){
            const editor=hotMasterInstance?.getActiveEditor?.();
            return !editor?.isOpened?.()||await new Promise(resolve=>editor.finishEditing(false,false,valid=>resolve(valid!==false)));
        }
        document.getElementById('global-search').addEventListener('input',async function(e){
            if(!hotMasterInstance||masterSaving||masterLoading)return;
            if(!await finishMasterEditing())return;
            captureMasterRows();hotMasterInstance.loadData(masterStore.rows(e.target.value));
        });
        async function addNewRow(){
            if(!hotMasterInstance||masterSaving||masterLoading||masterReloadRequired)return;
            if(!await finishMasterEditing())return;
            captureMasterRows();document.getElementById('global-search').value='';
            hotMasterInstance.loadData(masterStore.rows());hotMasterInstance.alter('insert_row',0);
            hotMasterInstance.selectCell(0,hotMasterInstance.propToCol(1));
        }

        function openAddModal() {
            if(!hotMasterInstance||masterSaving||masterLoading||masterReloadRequired)return;
            customerEditingKey=null;
            const cfg = masterConfigs[currentMasterType];
            const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
            let html = '';
            cfg.headers.forEach((h, index) => {
                let colCfg = cfg.columns[index];
                if (colCfg.readOnly) return; 
                html += `<div><label class="block text-sm font-semibold text-slate-700 mb-1">${h}</label>`;
                if (colCfg.type === 'dropdown' || colCfg.type === 'autocomplete') {
                    let sourceList = typeof colCfg.source === 'function' ? 
                                     (index === 1 && currentMasterType === 'truck_assignments' ? globalTruckList : 
                                      index === 3 && currentMasterType === 'truck_assignments' ? globalDriverList : 
                                      index === 1 && currentMasterType === 'rates' ? globalCustomersList : globalRolesList) 
                                     : colCfg.source;
                    let opts = sourceList ? sourceList.map(o => `<option value="${escape(o)}">${escape(o)}</option>`).join('') : '';
                    html += `<select id="add-input-${index}" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm"><option value="">-- เลือก --</option>${opts}</select>`;
                } else if(colCfg.type==='checkbox'){
                    html += `<input type="checkbox" id="add-input-${index}" class="w-5 h-5 accent-emerald-600">`;
                } else if(currentMasterType==='customers'&&index===6){
                    html += `<textarea id="add-input-${index}" rows="3" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="ที่อยู่สำหรับออกบิล"></textarea>`;
                } else {
                    html += `<input type="text" id="add-input-${index}" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm" placeholder="ระบุ ${h}...">`;
                }
                html += `</div>`;
            });
            document.getElementById('add-form-inputs').innerHTML = html;
            document.getElementById('add-form-inputs').onsubmit=event=>{event.preventDefault();submitAddForm();};
            document.querySelector('#add-modal h3').textContent=currentMasterType==='customers'?'เพิ่มลูกค้าและชื่อออกบิล':'เพิ่มข้อมูลใหม่';
            document.querySelector('#add-modal button[onclick="submitAddForm()"]').textContent='นำข้อมูลลงตาราง';
            if(currentMasterType==='customers'){
                for(const index of [2,3])document.getElementById('add-input-'+index).required=true;
                const credit=document.getElementById('add-input-8');credit.type='number';credit.min='0';credit.max='3650';credit.step='1';
                document.getElementById('add-input-5').type='tel';
            }
            document.getElementById('add-modal').classList.remove('hidden');
        }

        async function editMasterCustomer(row){
            if(currentMasterType!=='customers'||!hotMasterInstance||!await finishMasterEditing())return;
            captureMasterRows();const cfg=masterConfigs.customers,source=hotMasterInstance.getSourceDataAtRow(hotMasterInstance.toPhysicalRow(row));
            openAddModal();if(!source?.[cfg.headers.length])return;customerEditingKey=source[cfg.headers.length];
            document.querySelector('#add-modal h3').textContent='แก้ไขลูกค้าและชื่อออกบิล';
            for(let index=1;index<cfg.headers.length;index++)document.getElementById('add-input-'+index).value=source[index]??'';
        }

        function closeAddModal() { document.getElementById('add-modal').classList.add('hidden'); }

        function submitAddForm() {
            if(!hotMasterInstance||masterSaving||masterLoading||masterReloadRequired)return;
            if(!document.getElementById('add-form-inputs').reportValidity())return;
            const cfg = masterConfigs[currentMasterType];
            let newRow = [];
            cfg.headers.forEach((h, index) => {
                if (cfg.columns[index].readOnly) {
                    newRow.push('');
                } else {
                    const input=document.getElementById(`add-input-${index}`);newRow.push(cfg.columns[index].type==='checkbox'?input.checked:input.value);
                }
            });
            let target=0;
            if(currentMasterType==='customers'&&customerEditingKey){
                const physical=hotMasterInstance.getSourceData().findIndex(row=>row[cfg.headers.length]===customerEditingKey);
                if(physical<0){alert('ไม่พบรายการที่แก้ไข กรุณาปิดฟอร์มแล้วเลือกใหม่');return;}
                target=hotMasterInstance.toVisualRow(physical);if(target==null||target<0){alert('รายการนี้ถูกซ่อน กรุณาล้างตัวกรองก่อนแก้ไข');return;}
            }else hotMasterInstance.alter('insert_row',0);
            hotMasterInstance.setDataAtRowProp(newRow.flatMap((value,prop)=>cfg.columns[prop].readOnly?[]:[[target,prop,value]]),'popup-add');
            closeAddModal();
        }

        function deleteSingleRow(row) {
            if (!hotMasterInstance||masterSaving||masterLoading||masterReloadRequired) return;
            captureMasterRows();
            const deleting=hotMasterInstance.getSourceDataAtRow(hotMasterInstance.toPhysicalRow(row));
            const caption=currentMasterType==='customers'?`ลูกค้า ${deleting[3]||deleting[2]||''} (ID ${deleting[0]||'ยังไม่บันทึก'})`:'ข้อมูลแถวนี้';
            if (confirm(`⚠️ ยืนยันการลบ${caption}ใช่หรือไม่?\n\nระบบจะลบเมื่อกด "บันทึกตาราง" · ลูกค้าที่มีงานอ้างอิงจะลบไม่ได้`)) {
                const source=hotMasterInstance.getSourceDataAtRow(hotMasterInstance.toPhysicalRow(row));
                const idVal=masterStore.remove(source[masterConfigs[currentMasterType].headers.length]);
                if (idVal && String(idVal).trim() !== '') deletedIdsList.push(idVal); 

                hotMasterInstance.alter('remove_row', row, 1);
                originalTableData=masterStore.rows();
            }
        }

        function deleteSelectedRow() {
            if (!hotMasterInstance||masterSaving||masterLoading||masterReloadRequired) return;
            captureMasterRows();
            const selected = hotMasterInstance.getSelected(); 
            if (selected && selected.length > 0) {
                const startRow = Math.max(0,Math.min(selected[0][0], selected[0][2]));
                const endRow = Math.min(hotMasterInstance.countRows()-1,Math.max(selected[0][0], selected[0][2]));
                const amount = endRow - startRow + 1;
                if(amount<1)return;
                if (confirm(`⚠️ ยืนยันการลบข้อมูลจำนวน ${amount} แถว ใช่หรือไม่?\n\n(ระบบจะลบออกจากหน้าจอชั่วคราว ให้คุณกดปุ่ม "บันทึกตาราง" เพื่อลบจริง)`)) {
                    for (let i = startRow; i <= endRow; i++) {
                        const source=hotMasterInstance.getSourceDataAtRow(hotMasterInstance.toPhysicalRow(i));
                        const idVal=masterStore.remove(source[masterConfigs[currentMasterType].headers.length]);
                        if (idVal && String(idVal).trim() !== '') deletedIdsList.push(idVal);
                    }
                    hotMasterInstance.alter('remove_row', startRow, amount);
                    originalTableData=masterStore.rows();
                }
            } else { alert('🖱️ ลากคลุมแถวในตารางที่ต้องการลบก่อนครับ'); }
        }

        async function saveCurrentMaster(){
            if(masterSaving||masterLoading)return;
            if(masterReloadRequired){await switchMasterTab(currentMasterType,true);return;}
            if(!hotMasterInstance)return;
            if(!await finishMasterEditing())return alert('กรุณาตรวจช่องที่กำลังแก้ไข');
            captureMasterRows();
            const type=currentMasterType,cfg=masterConfigs[type],cleanData=masterStore.payload();
            if(!cleanData.length&&!deletedIdsList.length)return alert('ไม่มีข้อมูลแก้ไขที่ต้องบันทึก');
            const btn=document.getElementById('btn-save-master'),originalText=btn.innerHTML;
            masterSaving=true;btn.disabled=true;btn.innerHTML='กำลังบันทึก...';
            hotMasterInstance.updateSettings({readOnly:true});
            try{
                const response=await fetch(cfg.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:cleanData,deletedIds:deletedIdsList})});
                const result=await response.json();
                if(!response.ok||!result.success){
                    if(response.status===401&&typeof tmsShowLoginRecovery==='function')tmsShowLoginRecovery();
                    throw Error(result.message||'บันทึกไม่สำเร็จ กรุณาลองใหม่');
                }
                masterReloadRequired=true;deletedIdsList=[];
                await switchMasterTab(type,true);
                alert('✅ '+result.message+(masterReloadRequired?' · โหลดรายการใหม่ไม่สำเร็จ กดบันทึกอีกครั้งเพื่อโหลดข้อมูลโดยไม่ส่งซ้ำ':''));
            }catch(error){alert('❌ '+error.message);}
            finally{
                masterSaving=false;btn.innerHTML=originalText;btn.disabled=false;
                hotMasterInstance?.updateSettings({readOnly:false});
            }
        }
        window.addEventListener('beforeunload',event=>{
            if(!masterReloadRequired&&(masterStore?.dirty||deletedIdsList.length)){event.preventDefault();event.returnValue='';}
        });

        function openColToggleModal() {
            const plugin = hotMasterInstance.getPlugin('hiddenColumns');
            const hiddenCols = plugin.getHiddenColumns() || [];
            let html = '';
            masterConfigs[currentMasterType].headers.forEach((header, index) => {
                const isChecked = !hiddenCols.includes(index) ? 'checked' : '';
                html += `
                    <label class="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:bg-emerald-50 cursor-pointer transition-colors">
                        <input type="checkbox" class="w-5 h-5 accent-emerald-600 rounded" ${isChecked} onchange="toggleMasterColumn(${index}, this.checked)">
                        <span class="font-medium text-slate-700 text-sm">${header}</span>
                    </label>`;
            });
            document.getElementById('col-toggle-container').innerHTML = html;
            document.getElementById('col-toggle-modal').classList.remove('hidden');
        }

        function closeColToggleModal() { document.getElementById('col-toggle-modal').classList.add('hidden'); }

        function toggleMasterColumn(colIndex, isVisible) {
            const plugin = hotMasterInstance.getPlugin('hiddenColumns');
            if (isVisible) plugin.showColumns([colIndex]); else plugin.hideColumns([colIndex]);
            hotMasterInstance.render();
            saveUIState('master_' + currentMasterType, { hiddenColumns: plugin.getHiddenColumns() || [] });
        }
