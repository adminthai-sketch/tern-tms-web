// Persist the same child rows the dispatch GET reads, even without a legacy sync trigger.
async function saveShipmentLegPatch(client,orderId,patch,base={}) {
    const steps=[['leg1',1,'appointment'],['drop1',2,'location'],['leg2',3,'appointment'],['drop2',4,'location'],['leg3',5,'appointment']];
    for(const [prefix,step,extra] of steps){
        const fields=['plate','driver','completed',extra];
        const provided=fields.map(field=>Object.hasOwn(patch,prefix+'_'+field));
        if(!provided.some(Boolean))continue;
        const values=fields.map((field,index)=>provided[index]?patch[prefix+'_'+field]:(base[prefix+'_'+field]??null));
        await client.query(`INSERT INTO shipment_legs(order_id,step_no,plate,driver,completed,${extra})
            VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(order_id,step_no) DO UPDATE SET
            plate=CASE WHEN $7 THEN EXCLUDED.plate ELSE shipment_legs.plate END,
            driver=CASE WHEN $8 THEN EXCLUDED.driver ELSE shipment_legs.driver END,
            completed=CASE WHEN $9 THEN EXCLUDED.completed ELSE shipment_legs.completed END,
            ${extra}=CASE WHEN $10 THEN EXCLUDED.${extra} ELSE shipment_legs.${extra} END`,[orderId,step,...values,...provided]);
    }
}
module.exports={saveShipmentLegPatch};
