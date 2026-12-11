// Presentation only: keep the actual activity and completion rules shared with Dispatch.
(function(root) {
    const stageOf = typeof module !== 'undefined' && module.exports
        ? require('./operation-status').tmsOperationStage : tmsOperationStage;
    const done = typeof module !== 'undefined' && module.exports
        ? require('./operation-status').tmsOperationDone : tmsOperationDone;
    const lastLeg = typeof module !== 'undefined' && module.exports
        ? require('./operation-status').tmsOperationLastLeg : tmsOperationLastLeg;
    const stations = {
        pickup: {key:'pickup', label:'PICK UP', badge:'bg-blue-100 text-blue-800 border-blue-200'},
        delivery: {key:'delivery', label:'DELIVERY', badge:'bg-orange-100 text-orange-800 border-orange-200'},
        return: {key:'return', label:'RETURN', badge:'bg-purple-100 text-purple-800 border-purple-200'},
        completed: {key:'completed', label:'ปิดงาน', badge:'bg-emerald-100 text-emerald-800 border-emerald-200'}
    };
    function monitorMainStation(order) {
        const stage = stageOf(order);
        return stations[stage.key === 'completed' ? 'completed' : stage.leg === 3 ? 'return' : stage.leg === 2 ? 'delivery' : 'pickup'];
    }
    function monitorStationSummary(orders) {
        const counts = {pickup:0, delivery:0, return:0, completed:0};
        const progress = Object.fromEntries(Object.keys(counts).map(key=>[key,{done:0,total:0}]));
        const unique = [...new Map(orders.map(order => [order.order_id, order])).values()];
        for (const order of unique) {
            counts[monitorMainStation(order).key]++;
            for(const [key,leg] of [['pickup',1],['delivery',2],['return',3]]){
                if(lastLeg(order)<leg)continue;
                progress[key].total++;
                if(done(order,leg))progress[key].done++;
            }
            progress.completed.total++;
            if(stageOf(order).key==='completed')progress.completed.done++;
        }
        return {counts,progress};
    }
    function monitorProgressText(progress) {return progress.total?`${progress.done}/${progress.total}`:'—';}
    function monitorReturnCompletionLabel(order) {
        return String(order.mode||'').toUpperCase()==='IMPORT'?'คืนตู้เสร็จ':'ลงตู้เสร็จ';
    }
    function monitorStageLabel(order,stage=stageOf(order)) {
        return stage.key==='completed'&&lastLeg(order)===3&&done(order,3)?monitorReturnCompletionLabel(order):stage.label;
    }
    const api = {monitorMainStation, monitorStationSummary, monitorProgressText,monitorReturnCompletionLabel,monitorStageLabel};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
