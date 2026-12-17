// Calendar dates in Thailand; do not convert a date-only value through the browser timezone.
(function(root){
    const own=(row,key)=>Object.prototype.hasOwnProperty.call(row,key);
    const yes=value=>value===true||value==='true';
    function date(value){
        if(value==null||value==='')return null;
        const match=String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/);if(!match)return null;
        const result=match[1]+'-'+match[2]+'-'+match[3],stamp=new Date(result+'T00:00:00Z');
        return Number.isFinite(stamp.getTime())&&stamp.toISOString().slice(0,10)===result?result:null;
    }
    function plusThree(value){const day=date(value);if(!day)return null;const stamp=new Date(day+'T00:00:00Z');stamp.setUTCDate(stamp.getUTCDate()+3);return stamp.toISOString().slice(0,10);}
    function detention(row){
        if(yes(row.order_detention_manual))return date(row.order_detention_date);
        if(yes(row.detention_manual))return date(row.detention_date);
        return plusThree(own(row,'leg2_appointment')&&row.leg2_appointment!=null?row.leg2_appointment:row.unload_date);
    }
    const api={date,plusThree,detention,yes};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TmsImportDates=api;
})(typeof window!=='undefined'?window:globalThis);
