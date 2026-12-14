(function(root){
    'use strict';
    const fixed=['_checkbox','_action'],required=[...fixed,'order_id','booking_no'];
    const empty=()=>({version:1,order:[],hidden:[],widths:{},groups:{}});
    const key=value=>typeof value==='string'&&/^[_a-z][_a-z0-9]{0,79}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
    function validate(value){
        if(!value||value.version!==1)throw Error('รูปแบบมุมมองไม่ถูกต้อง');
        const list=(items)=>{
            if(!Array.isArray(items)||items.length>180||items.some(v=>!key(v))||new Set(items).size!==items.length)throw Error('รายการคอลัมน์ไม่ถูกต้อง');
            return [...items];
        };
        const object=(v,max)=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>max||Object.keys(v).some(k=>!key(k)))throw Error('การตั้งค่าคอลัมน์ไม่ถูกต้อง');};
        object(value.widths,180);object(value.groups,20);
        if(Object.values(value.widths).some(n=>!Number.isInteger(n)||n<45||n>1000))throw Error('ความกว้างต้องอยู่ระหว่าง 45–1000 พิกเซล');
        if(Object.values(value.groups).some(v=>typeof v!=='boolean'))throw Error('สถานะกาง/พับไม่ถูกต้อง');
        const result={version:1,order:list(value.order),hidden:list(value.hidden).filter(k=>!required.includes(k)),widths:{...value.widths},groups:{...value.groups}};
        if(value.views!==undefined){
            object(value.views,20);result.views={};
            for(const [scope,layout]of Object.entries(value.views)){
                if(!/^(pickup_pickup|container_container|factory_(travel_to_factory|crew_delivery|delivery)|return_(travel_to_return|returns)|finance_(revenue|expense))$/.test(scope)||layout?.views!==undefined)throw Error('มุมมองสถานีไม่ถูกต้อง');
                result.views[scope]=validate(layout);
            }
        }
        return result;
    }
    function complete(layout,keys){
        const known=new Set(keys),order=[...fixed.filter(k=>known.has(k)),...layout.order.filter(k=>known.has(k)&&!fixed.includes(k))];
        order.push(...keys.filter(k=>!order.includes(k)));
        return {...layout,order,hidden:layout.hidden.filter(k=>known.has(k)&&!required.includes(k))};
    }
    function arrange(fields,layout,schema,groupOf){
        const full=complete(layout,schema.map(([key])=>key)),rank=new Map(full.order.map((key,i)=>[key,i]));
        const position=field=>{
            if(rank.has(field))return rank.get(field);
            if(field.startsWith('_summary_')){
                const group=field.slice(9),positions=schema.filter(([key])=>groupOf(key)===group).map(([key])=>rank.get(key));
                return positions.length?Math.min(...positions):999;
            }
            return 999;
        };
        return fields.filter(([key])=>!full.hidden.includes(key)).sort((a,b)=>position(a[0])-position(b[0]));
    }
    function headers(fields,groupOf,labelOf){
        const result=[];let previous;
        for(const [field]of fields){
            const group=groupOf(field);
            if(group===previous)result.at(-1).colspan++;
            else{result.push({label:labelOf(group),colspan:1});previous=group;}
        }
        return result;
    }
    function moveVisible(layout,visible,keys){
        const full=complete(layout,keys),moving=new Set(visible);let i=0;
        return {...full,order:full.order.map(key=>moving.has(key)?visible[i++]:key)};
    }
    const api={empty,validate,complete,arrange,headers,moveVisible,fixed,required};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TmsColumnLayout=api;
})(typeof window!=='undefined'?window:globalThis);
