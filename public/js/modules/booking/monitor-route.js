// Compact route is presentation only; it never changes operation or completion data.
(function(root){
    const operation=typeof module!=='undefined'&&module.exports?require('./operation-status'):root;
    const stations=typeof module!=='undefined'&&module.exports?require('./monitor-stations'):root;
    const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    function model(row){
        const imported=String(row.mode).toUpperCase()==='IMPORT',stage=operation.tmsOperationStage(row),last=operation.tmsOperationLastLeg(row);
        const labels=imported?['รับตู้หนัก','โรงงานลงสินค้า','คืนตู้เปล่า']:['รับตู้เปล่า','โรงงานบรรจุ','ส่งตู้เข้าท่า'];
        const nodes=labels.slice(0,last).map((label,index)=>{const leg=index+1;return {leg,label,state:operation.tmsOperationDone(row,leg)?'done':stage.key!=='completed'&&stage.leg===leg?'current':'pending'};});
        return {mode:imported?'IM':row.mode==='EXPORT'?'EX':row.mode||'',nodes,status:stations.monitorStageLabel(row,stage),container:operation.tmsOperationContainer(row)};
    }
    function html(row){
        const route=model(row),nodes=route.nodes.map(node=>`<li class="monitor-route-step is-${node.state}"${node.state==='current'?' aria-current="step"':''}><span class="monitor-route-marker" aria-hidden="true">${node.state==='done'?'✓':node.state==='current'?'🚛':'•'}</span><span>${escape(node.label)}</span></li>`).join('');
        const stops=(row.confirmed_stops||[]).map(stop=>(stop.completed?'✓ ':'')+(stop.location||'ยังไม่ระบุลาน')).join(' → ');
        return `<div class="monitor-route" aria-label="${escape(route.mode+' · '+route.status)}"><ol class="monitor-route-track">${nodes}</ol><div class="monitor-route-caption"><span title="${escape(route.status)}">${escape(route.status)}</span><details class="monitor-route-more"><summary>รายละเอียด</summary><div><strong>${escape(route.mode+' · '+route.status)}</strong><p>${escape(route.container)}</p>${stops?`<p>ลานฝาก: ${escape(stops)}</p>`:''}<p>สถานะอิงการบันทึกหน้างาน</p></div></details></div></div>`;
    }
    const api={monitorRouteModel:model,monitorRouteHtml:html};if(typeof module!=='undefined'&&module.exports)module.exports=api;else Object.assign(root,api);
})(typeof window!=='undefined'?window:globalThis);
