// Move existing cells and totals together; changing columns never recalculates money.
(function(){
    const table=document.getElementById('detail-table'),definitions=invoicePrintColumnDefinitions;
    const model=new InvoicePrintColumnModel(),byKey=new Map(definitions.map(column=>[column.key,column]));
    table.classList.add('invoice-custom-columns');
    [...table.querySelector('thead tr').children].forEach((cell,index)=>{cell.dataset.printColumn=definitions[index].key;cell.style.width='';});
    function footer(){
        const oldLabel=document.getElementById('tf-desc-span');if(!oldLabel)return;
        const oldRow=oldLabel.parentElement,values=new Map();
        for(const key of ['weight','trip','port','deposit','lift','shore'])values.set(key,oldRow.querySelector('.col-'+key));
        [...oldRow.querySelectorAll('.col-tax')].forEach((cell,index)=>values.set(['tax_port','tax_lift','tax_shore'][index],cell));
        values.set('remark',oldRow.lastElementChild);
        const labelRow=document.createElement('tr'),label=document.createElement('td');
        label.id='invoice-print-total-label';label.textContent='ยอดรวมทั้งสิ้น (GRAND TOTAL)';label.className='invoice-total-label';labelRow.append(label);
        const totalRow=document.createElement('tr');totalRow.className=oldRow.className;
        for(const column of definitions){
            const cell=values.get(column.key)?.cloneNode(true)||document.createElement('td');
            cell.dataset.printColumn=column.key;cell.classList.add('invoice-total-value');totalRow.append(cell);
        }
        table.tFoot.replaceChildren(labelRow,totalRow);
    }
    function apply(){
        footer();
        const visible=model.visible,total=visible.reduce((sum,key)=>sum+model.state.widths[key],0);
        for(const row of table.querySelectorAll('tbody tr')){
            if(row.children.length===definitions.length&&!row.children[0].dataset.printColumn)
                [...row.children].forEach((cell,index)=>cell.dataset.printColumn=definitions[index].key);
        }
        const rows=table.querySelectorAll('thead tr, tbody tr, tfoot tr');
        for(const row of rows){
            const cells=new Map([...row.children].filter(cell=>cell.dataset.printColumn).map(cell=>[cell.dataset.printColumn,cell]));
            if(!cells.size)continue;
            for(const key of model.state.order){const cell=cells.get(key);if(cell){cell.hidden=!visible.includes(key);cell.style.display=cell.hidden?'none':'';row.append(cell);}}
        }
        let group=table.querySelector('colgroup');if(!group){group=document.createElement('colgroup');table.prepend(group);}
        group.replaceChildren(...visible.map(key=>{const col=document.createElement('col');col.style.width=(model.state.widths[key]/total*100)+'%';return col;}));
        const label=document.getElementById('invoice-print-total-label');if(label)label.colSpan=visible.length;
        for(const id of new Set(definitions.map(column=>column.legacy).filter(Boolean))){
            const input=document.getElementById(id);if(!input)continue;
            const group=definitions.filter(column=>column.legacy===id),shown=group.filter(column=>visible.includes(column.key)).length;
            input.checked=shown===group.length;input.indeterminate=shown>0&&shown<group.length;
        }
    }
    const dialog=document.createElement('dialog');dialog.className='invoice-column-dialog no-print';dialog.setAttribute('aria-label','จัดคอลัมน์หน้าพิมพ์อินวอย');
    const heading=document.createElement('h2');heading.textContent='จัดคอลัมน์หน้าพิมพ์อินวอย';
    const help=document.createElement('p');help.textContent='ติ๊กคอลัมน์ที่ต้องการ ใช้ ↑ ↓ จัดลำดับ และปรับสัดส่วนความกว้าง · ยอดเงินยังคงเดิม';
    const host=document.createElement('div');host.className='invoice-column-list';
    const actions=document.createElement('div');actions.className='invoice-column-actions';
    const button=(label,callback)=>{const element=document.createElement('button');element.type='button';element.textContent=label;element.onclick=callback;return element;};
    const message=document.createElement('p');message.className='invoice-column-message';message.setAttribute('role','status');
    function render(){
        host.replaceChildren();
        for(const [index,key]of model.state.order.entries()){
            const column=byKey.get(key),row=document.createElement('div');row.className='invoice-column-row';row.dataset.columnKey=key;
            const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=model.visible.includes(key);
            check.onchange=()=>{if(!model.show(key,check.checked)){check.checked=true;message.textContent='ต้องแสดงอย่างน้อย 1 คอลัมน์';return;}message.textContent='';apply();};
            label.append(check,document.createTextNode(column.label));
            const width=document.createElement('input');width.type='number';width.min='24';width.max='400';width.step='1';width.value=model.state.widths[key];
            width.setAttribute('aria-label','สัดส่วนความกว้าง '+column.label);width.title='สัดส่วนความกว้าง · ปรับให้พอดีกระดาษโดยอัตโนมัติ';
            width.onchange=()=>{if(!width.reportValidity())return;model.width(key,width.value);apply();};
            const up=button('↑',()=>{model.move(key,-1);apply();render();host.querySelector(`[data-column-key="${key}"] .invoice-column-up`)?.focus({preventScroll:true});});
            const down=button('↓',()=>{model.move(key,1);apply();render();host.querySelector(`[data-column-key="${key}"] .invoice-column-down`)?.focus({preventScroll:true});});
            up.className='invoice-column-up';down.className='invoice-column-down';up.disabled=index===0;down.disabled=index===definitions.length-1;
            up.setAttribute('aria-label','เลื่อน '+column.label+' ขึ้น');down.setAttribute('aria-label','เลื่อน '+column.label+' ลง');
            row.append(label,width,up,down);host.append(row);
        }
    }
    actions.append(button('เลือกทั้งหมด',()=>{model.state.hidden=[];apply();render();}),button('คืนค่าเริ่มต้น',()=>{model.load({});apply();render();}),
        button('เสร็จแล้ว · ดูตัวอย่าง',()=>dialog.close()));
    dialog.append(heading,help,host,message,actions);document.body.append(dialog);
    const opener=button('⚙ จัดคอลัมน์หน้าพิมพ์',()=>{render();dialog.showModal();});opener.id='invoice-print-columns-open';opener.className='invoice-columns-open';
    document.getElementById('invoice-print-actions').prepend(opener);
    window.invoicePrintColumns={load(layout){model.load(layout);apply();},apply,
        snapshot:()=>model.snapshot(),toggleLegacy(id){
            const checked=document.getElementById(id).checked;
            for(const column of definitions.filter(column=>column.legacy===id))model.show(column.key,checked);
            apply();
        }};
    window.addEventListener('beforeprint',apply);
    apply();
})();
