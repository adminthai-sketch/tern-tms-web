function fillFleetOptions(select,values,saved,placeholder) {
    select.replaceChildren(new Option(placeholder,''));
    for(const value of [...new Set(values)])select.add(new Option(value,value));
    if(saved && !values.includes(saved))select.add(new Option(saved+' (ข้อมูลเดิม)',saved));
    select.add(new Option(placeholder.includes('คนขับ')?'＋ เพิ่มคนขับใหม่':'＋ เพิ่มทะเบียนใหม่','__new__'));
    select.value=saved||'';
}
window.handleModalTruckChange = function(leg) {
    const select=document.getElementById(`modal-leg${leg}-plate`);
    if(select.value==='__new__'){workspaceNewModalFleet('truck',select,leg);return;}
    const plate=document.getElementById(`modal-leg${leg}-plate`).value;
    const driver=document.getElementById(`modal-leg${leg}-driver`);
    if(fleetAssignments[plate])driver.value=fleetAssignments[plate];
    document.getElementById('dispatch-copy-source').textContent=fleetAssignments[plate]?'คนขับประจำรถ '+plate+': '+fleetAssignments[plate]+' · เปลี่ยนเฉพาะเที่ยวได้':'รถคันนี้ยังไม่มีคนขับประจำ กรุณาเลือกคนขับ';
};
window.handleModalDriverChange = function(leg) {
    const select=document.getElementById(`modal-leg${leg}-driver`);
    if(select.value==='__new__'){workspaceNewModalFleet('driver',select,leg);return;}
    const driver=document.getElementById(`modal-leg${leg}-driver`).value;
    const plate=document.getElementById(`modal-leg${leg}-plate`);
    if(!plate.value && driverAssignments[driver])plate.value=driverAssignments[driver];
    document.getElementById('dispatch-copy-source').textContent='เปลี่ยนคนขับเฉพาะเที่ยวนี้ · ทะเบียนรถและข้อมูลจับคู่หลักยังคงเดิม';
};

// Never replace a paired cell explicitly included in the same paste operation.
function workspaceFleetSuggestions(changes, instance, source) {
    if (source === 'fleet-auto') return [];
    const explicit = new Set(changes.map(([row, field]) => row + ':' + field));
    const suggestions = [];
    for (const [visual, field, old, value] of changes) {
        if (!value || old === value || typeof field !== 'string') continue;
        const isPlate = field.endsWith('_plate'), isDriver = field.endsWith('_driver');
        if (!isPlate && !isDriver) continue;
        const paired = isPlate ? field.replace('_plate','_driver') : field.replace('_driver','_plate');
        const match = (isPlate ? fleetAssignments : driverAssignments)[value];
        const pairedValue = instance?.getDataAtRowProp?.(visual, paired);
        if (match && !explicit.has(visual + ':' + paired) && (isPlate || !pairedValue)) suggestions.push([visual, paired, match]);
    }
    return suggestions;
}
