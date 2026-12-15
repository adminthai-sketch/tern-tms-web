(function(root){
    'use strict';
    const fields=['trips','completed_trips','billed_trips','pending_trips','base_cents','extra_cents','revenue_cents','billed_cents','pending_cents','cost_cents','cost_recorded_trips'];
    function empty(){return Object.fromEntries(fields.map(key=>[key,0]));}
    function numeric(value){const number=Number(value??0);if(!Number.isSafeInteger(number))throw Error('ยอดรายงานเกินขอบเขตที่แสดงได้ กรุณาตรวจข้อมูล');return number;}
    function sum(rows){const result=empty();for(const row of rows)for(const key of fields)result[key]=numeric(result[key]+row.current[key]);return result;}
    function model(rows){
        const customers=new Map();
        for(const row of rows){
            const key=row.customer_id===null?'unassigned':String(row.customer_id);
            if(!customers.has(key))customers.set(key,{key,name:row.customer_name,billingName:row.billing_name,current:empty(),previous:empty(),routes:[],vehicleTypes:[]});
            const customer=customers.get(key),period=row.period==='previous'?'previous':'current';
            for(const field of fields)customer[period][field]=numeric(row[field]);
            if(period==='current'){customer.name=row.customer_name;customer.billingName=row.billing_name;customer.routes=row.routes||[];customer.vehicleTypes=row.vehicle_types||[];}
        }
        const data=[...customers.values()];return {customers:data,total:sum(data)};
    }
    function growth(current,previous){return previous>0?(current-previous)/previous*100:null;}
    const api={model,sum,growth};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TmsCustomerReport=api;
})(typeof globalThis!=='undefined'?globalThis:this);
