(() => {
    const Grid=window.TmsGrid;
    Grid.matches=(value,condition)=>{
        const text=String(value??''),wanted=condition.values||[];
        switch(condition.name){
            case 'eq':return text===String(wanted[0]??'');
            case 'neq':return text!==String(wanted[0]??'');
            case 'contains':return text.toLowerCase().includes(String(wanted[0]??'').toLowerCase());
            case 'in':case 'by_value':return wanted.map(String).includes(text);
            case 'empty':return value==null||text==='';
            case 'not_empty':return value!=null&&text!=='';
            case 'gt':return Number(value)>Number(wanted[0]);
            case 'lt':return Number(value)<Number(wanted[0]);
            default:throw Error('Unknown grid filter: '+condition.name);
        }
    };
    Grid.prototype.getPlugin=function(name){
        const grid=this;
        const fields=ids=>ids.map(i=>'c'+grid.order[i]);
        if(name==='hiddenColumns')return {
            getHiddenColumns:()=>grid.order.map((c,i)=>grid.hidden.has(c)?i:-1).filter(i=>i>=0),
            hideColumns:ids=>{ids.forEach(i=>grid.hidden.add(grid.order[i]));if(grid.built)grid.api.setColumnsVisible(fields(ids),false);},
            showColumns:ids=>{ids.forEach(i=>grid.hidden.delete(grid.order[i]));if(grid.built)grid.api.setColumnsVisible(fields(ids),true);},
        };
        if(name==='hiddenRows')return {
            getHiddenRows:()=>grid.source.map((_,i)=>grid.hiddenRows.has(i)?i:-1).filter(i=>i>=0),
            hideRows:ids=>{ids.forEach(i=>grid.hiddenRows.add(i));grid._filter();},
            showRows:ids=>{ids.forEach(i=>grid.hiddenRows.delete(i));grid._filter();},
        };
        if(name==='manualColumnResize')return {manualColumnWidths:grid.order.map((_,i)=>grid.getColWidth(i))};
        if(name==='manualColumnMove')return {
            columnsMapper:{getIndexesSequence:()=>grid.order.slice()},
            moveColumns:(sequence,target=0)=>{
                if(sequence.length===grid.columns.length&&new Set(sequence).size===sequence.length)grid.order=sequence.slice();
                else {const moving=sequence.map(i=>grid.order[i]);grid.order=grid.order.filter(i=>!moving.includes(i));grid.order.splice(target,0,...moving);}
                if(grid.built)grid.api.setGridOption('columnDefs',Grid.columnsFor(grid));else grid._columnsPending=true;
            },
        };
        if(name==='columnSorting')return {
            getSortConfig:()=>grid.sorts.slice(),
            sort:config=>{const sorts=Array.isArray(config)?config:[config];grid.sorts=sorts;grid.api.applyColumnState({state:sorts.map(s=>({colId:'c'+grid.order[s.column],sort:s.sortOrder||'asc'})),defaultState:{sort:null}});},
            clearSort:()=>grid.api.applyColumnState({defaultState:{sort:null}}),
        };
        if(name==='filters')return {
            clearConditions:()=>{grid.conditions=[];},
            addCondition:(col,name,values)=>grid.conditions.push({col:grid.order[col],name,values}),
            removeConditions:col=>{grid.conditions=grid.conditions.filter(c=>c.col!==grid.order[col]);},
            filter:()=>grid._filter(),
        };
        if(name==='copyPaste')return {copy:()=>grid.copySelection(),paste:text=>grid.pasteText(text)};
        throw Error('Unsupported TMS grid plugin: '+name);
    };
    Grid.filterMenu=(grid,col)=>{
        const menu=document.createElement('div');menu.className='tms-filter-menu';menu.onclick=event=>event.stopPropagation();
        const search=document.createElement('input');search.type='search';search.placeholder='ค้นหาค่าในคอลัมน์…';search.setAttribute('aria-label','ค้นหาค่าตัวกรอง');
        const list=document.createElement('div');list.className='tms-filter-values';
        const unique=[...new Set(grid.source.map(row=>String(row[grid._prop(col)]??'')))].sort((a,b)=>a.localeCompare(b,'th'));
        const current=grid.conditions.find(c=>c.col===col&&c.name==='in'),selected=new Set(current?current.values:unique);
        const render=()=>{
            list.replaceChildren();for(const value of unique.filter(v=>v.toLowerCase().includes(search.value.toLowerCase()))){
                const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=selected.has(value);
                input.onchange=()=>input.checked?selected.add(value):selected.delete(value);label.append(input,document.createTextNode(value||'(ว่าง)'));list.append(label);
            }
        };
        search.oninput=render;render();
        const all=document.createElement('button');all.type='button';all.textContent='เลือกทั้งหมด';all.onclick=()=>{unique.forEach(v=>selected.add(v));render();};
        const clear=document.createElement('button');clear.type='button';clear.textContent='ล้างค่า';clear.onclick=()=>{selected.clear();render();};
        const apply=document.createElement('button');apply.type='button';apply.textContent='ใช้ตัวกรอง';apply.className='tms-filter-apply';apply.onclick=()=>{
            grid.conditions=grid.conditions.filter(c=>c.col!==col);
            if(selected.size!==unique.length)grid.conditions.push({col,name:'in',values:[...selected]});
            grid._filter();grid._closeMenu?.();
        };
        menu.append(search,all,clear,list,apply);
        return [{label:menu,action:event=>event.stopPropagation()},{label:'ล้างตัวกรองคอลัมน์นี้',action:()=>{grid.conditions=grid.conditions.filter(c=>c.col!==col);grid._filter();}}];
    };

    Grid.openPopup=(grid,content,anchor,event)=>{
        grid._closeMenu?.();const popup=document.createElement('div');popup.className='tms-grid-menu';popup.append(content);document.body.append(popup);
        const bounds=anchor?.getBoundingClientRect();popup.style.left=Math.min((event?.clientX??bounds?.left??20),window.innerWidth-280)+'px';popup.style.top=Math.min((event?.clientY??bounds?.bottom??80),window.innerHeight-380)+'px';
        const outside=e=>{if(!popup.contains(e.target)&&e.target!==anchor)grid._closeMenu?.();};
        grid._closeMenu=()=>{popup.remove();document.removeEventListener('mousedown',outside);grid._closeMenu=null;};
        queueMicrotask(()=>document.addEventListener('mousedown',outside));
    };
    Grid.openFilter=(grid,col,anchor)=>Grid.openPopup(grid,Grid.filterMenu(grid,col)[0].label,anchor);
    Grid.openContextMenu=(grid,event)=>{
        const items=Grid.contextMenuFor(grid);if(!items)return;const content=document.createElement('div');
        for(const item of items){const button=document.createElement('button');button.type='button';button.textContent=item.label;button.onclick=()=>{item.action(event);grid._closeMenu?.();};content.append(button);}
        Grid.openPopup(grid,content,null,event);
    };
    Grid.contextMenuFor=grid=>{
        if(!grid.options.contextMenu)return false;
        const actions={
            row_above:{label:'เพิ่มแถวด้านบน',action:()=>grid.alter('insert_row_above',grid.selection?.[0]??0)},
            row_below:{label:'เพิ่มแถวด้านล่าง',action:()=>grid.alter('insert_row_below',grid.selection?.[0]??0)},
            remove_row:{label:'ลบแถวที่เลือก',action:()=>{if(grid.selection)grid.alter('remove_row',grid.selection[0]);}},
            undo:{label:'เลิกทำ',action:()=>grid.undo()},redo:{label:'ทำซ้ำ',action:()=>grid.redo()},
            copy:{label:'คัดลอก',action:()=>grid.copySelection()},cut:{label:'ตัด',action:()=>grid.cutSelection()},
        };
        if(Array.isArray(grid.options.contextMenu))return grid.options.contextMenu.map(k=>actions[k]).filter(Boolean);
        const custom=grid.options.contextMenu.items||{};
        return Object.entries(custom).map(([key,value])=>{
            if(value===true)return actions[key];if(!value||key.startsWith('separator'))return null;
            return {label:value.name||key,action:()=>value.callback?.call(grid,key,grid.getSelected())};
        }).filter(Boolean);
    };
})();
