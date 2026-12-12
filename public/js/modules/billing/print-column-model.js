(function(root){
    const columns=[
        ['seq','ลำดับ',40],['date','วันที่',75],['jobname','ชื่องาน',70,'chk-jobname'],['cartype','ประเภทรถ',45,'chk-cartype'],
        ['plate','ทะเบียนรถ',55],['driver','ชื่อคนขับ',60,'chk-driver'],['container','เบอร์ตู้',80],['size','ขนาดตู้',35],
        ['origin','ต้นทาง',65,'chk-origin'],['dest','ปลายทาง',65,'chk-dest'],['weight','น้ำหนัก',60,'chk-weight'],
        ['trip','ค่าบรรทุก',60,'chk-trip'],['port','ผ่านท่า',50,'chk-port'],['deposit','ค่าฝาก',45,'chk-deposit'],
        ['lift','ค่ายก',45,'chk-lift'],['shore','ค่าชอร์',50,'chk-shore'],['tax_port','ภาษีผ่านท่า',50,'chk-tax'],
        ['tax_lift','ภาษีค่ายก',50,'chk-tax'],['tax_shore','ภาษีค่าชอร์',50,'chk-tax'],['remark','หมายเหตุ',90]
    ].map(([key,label,width,legacy])=>({key,label,width,legacy}));
    const keys=columns.map(column=>column.key);
    function normalizePrintColumns(layout={}){
        const saved=layout?.print_columns_v1;
        const order=Array.isArray(saved?.order)?[...new Set(saved.order.filter(key=>keys.includes(key)))]:[];
        order.push(...keys.filter(key=>!order.includes(key)));
        const hidden=new Set(Array.isArray(saved?.hidden)?saved.hidden.filter(key=>keys.includes(key)):
            columns.filter(column=>column.legacy&&layout?.[column.legacy]===false).map(column=>column.key));
        if(hidden.size===keys.length)hidden.delete('seq');
        const widths=Object.fromEntries(columns.map(column=>{
            const width=Number(saved?.widths?.[column.key]);return [column.key,Number.isFinite(width)&&width>=24&&width<=400?width:column.width];
        }));
        return {version:1,order,hidden:[...hidden],widths};
    }
    class InvoicePrintColumnModel {
        constructor(layout){this.load(layout);}
        load(layout){this.state=normalizePrintColumns(layout);}
        get visible(){return this.state.order.filter(key=>!this.state.hidden.includes(key));}
        snapshot(){return JSON.parse(JSON.stringify(this.state));}
        show(key,visible){
            if(!keys.includes(key))return false;
            if(!visible&&this.visible.length===1&&this.visible[0]===key)return false;
            this.state.hidden=this.state.hidden.filter(item=>item!==key);if(!visible)this.state.hidden.push(key);return true;
        }
        move(key,direction){
            const index=this.state.order.indexOf(key),target=index+direction;
            if(index<0||target<0||target>=keys.length)return;
            [this.state.order[index],this.state.order[target]]=[this.state.order[target],this.state.order[index]];
        }
        width(key,value){if(keys.includes(key)&&Number.isFinite(Number(value))&&Number(value)>=24&&Number(value)<=400)this.state.widths[key]=Number(value);}
    }
    const api={invoicePrintColumnDefinitions:columns,normalizePrintColumns,InvoicePrintColumnModel};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else Object.assign(root,api);
})(typeof window==='undefined'?globalThis:window);
