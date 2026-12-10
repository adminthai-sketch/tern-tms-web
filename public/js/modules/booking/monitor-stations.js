// Presentation only: keep the actual activity and completion rules shared with Dispatch.
(function(root) {
    const stageOf = typeof module !== 'undefined' && module.exports
        ? require('./operation-status').tmsOperationStage : tmsOperationStage;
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
        const details = new Map();
        const unique = [...new Map(orders.map(order => [order.order_id, order])).values()];
        for (const order of unique) {
            counts[monitorMainStation(order).key]++;
            const stage = stageOf(order);
            const item = details.get(stage.label) || {label:stage.label, count:0, badge:stage.badge};
            item.count++; details.set(stage.label, item);
        }
        return {counts, details:[...details.values()].sort((a,b) => b.count - a.count || a.label.localeCompare(b.label,'th'))};
    }
    const api = {monitorMainStation, monitorStationSummary};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
