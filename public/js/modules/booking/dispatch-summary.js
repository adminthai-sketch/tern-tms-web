(function(root,factory){
    if(typeof module!=='undefined'&&module.exports)module.exports=factory(require('./operation-status').tmsOperationStage);
    else root.TmsDispatchSummary=factory(root.tmsOperationStage);
})(typeof window==='undefined'?globalThis:window,function(stage){
    const complete=order=>stage(order).key==='completed';
    function summarize(allRows,matchingRows=allRows){
        const unique=rows=>new Map(rows.filter(row=>row.order_id).map(row=>[String(row.order_id),row]));
        const all=unique(allRows),matching=unique(matchingRows),groups=new Map();
        for(const [key,row]of matching)if(!all.has(key))all.set(key,row);
        const selectedBookings=new Set([...matching.values()].map(row=>String(row.booking_no||'')).filter(Boolean));
        for(const row of all.values()){
            const booking=String(row.booking_no||'');if(!selectedBookings.has(booking))continue;
            if(!groups.has(booking))groups.set(booking,[]);groups.get(booking).push(row);
        }
        const completedBookings=[...groups.values()].filter(rows=>rows.length>0&&rows.every(complete)).length;
        const completedTrips=[...matching.values()].filter(complete).length;
        return {bookings:{total:groups.size,completed:completedBookings,pending:groups.size-completedBookings},
            trips:{total:matching.size,completed:completedTrips,pending:matching.size-completedTrips}};
    }
    return {summarize,complete};
});
