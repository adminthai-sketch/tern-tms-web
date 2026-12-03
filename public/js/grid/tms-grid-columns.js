(() => {
    const Grid=window.TmsGrid;
    const text=(grid,td,r,c,prop,value)=>{td.textContent=value==null?'':String(value);};
    const numeric=(grid,td,r,c,prop,value)=>{td.textContent=value==null||value===''?'':Number(value).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});};
    Grid.renderers={TextRenderer:text,HtmlRenderer:(grid,td,r,c,prop,value)=>{td.innerHTML=value??'';},NumericRenderer:numeric,DropdownRenderer:text};
    Grid.listValues=(grid,col,query='')=>{
        const source=grid.columns[col]?.source;let values=[];
        if(typeof source==='function')source(query,items=>{values=items||[];});else values=source||[];
        return values;
    };
    Grid.coerce=(grid,col,value)=>{
        const config=grid.columns[col]||{},prop=String(grid._prop(col));
        if(value==null||value==='')return config.type==='checkbox'?false:value;
        if(config.type==='numeric'){
            const number=Number(String(value).replace(/,/g,''));if(!Number.isFinite(number))throw Error('กรุณากรอกตัวเลขใน '+grid.getColHeader(grid.order.indexOf(col)));
            return number;
        }
        if(config.type==='checkbox'){
            if([true,1,'1','true','TRUE'].includes(value))return true;
            if([false,0,'0','false','FALSE'].includes(value))return false;
            throw Error('สถานะต้องเป็น true หรือ false');
        }
        if(config.strict===true&&!Grid.listValues(grid,col).map(String).includes(String(value)))throw Error('กรุณาเลือกค่าจากรายการของ '+grid.getColHeader(grid.order.indexOf(col)));
        if(config.type==='date'||(/(appointment|cutoff)$/.test(prop)&&grid.rootElement.id==='container-grid-container')){
            let stamp=String(value).trim();const local=stamp.match(/^(\d{2})[/-](\d{2})[/-](\d{4})(.*)$/);
            if(local)stamp=`${local[3]}-${local[2]}-${local[1]}${local[4]}`;
            const match=stamp.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2})?)?$/);
            const d=match&&new Date(Date.UTC(+match[1],+match[2]-1,+match[3]));
            if(!match||d.getUTCFullYear()!==+match[1]||d.getUTCMonth()+1!==+match[2]||d.getUTCDate()!==+match[3]||(match[4]&&(+match[4]>23||+match[5]>59)))throw Error('วันเวลาไม่ถูกต้อง ใช้ YYYY-MM-DD หรือ YYYY-MM-DD HH:mm');
            return stamp;
        }
        return value;
    };
    function editor(grid,col){return (cell,onRendered,success,cancel)=>{
        const visual=grid.toVisualRow(cell.getRow().getData().__physical),meta=grid._meta(visual,col);
        if(meta.readOnly)return false;
        const input=document.createElement('input');input.className='tms-cell-editor';input.value=cell.getValue()??'';
        input.type=meta.type==='numeric'?'text':meta.type==='date'?(meta.dateFormat?.includes('HH')?'datetime-local':'date'):'text';
        if(input.type==='datetime-local')input.value=String(cell.getValue()||'').replace(' ','T').slice(0,16);
        if(['dropdown','autocomplete'].includes(meta.type)){
            const list=document.createElement('datalist');list.id='tms-options-'+Math.random().toString(36).slice(2);input.setAttribute('list',list.id);
            const refresh=()=>{list.replaceChildren();for(const value of Grid.listValues(grid,col,input.value)){const option=document.createElement('option');option.value=String(value);list.append(option);}};
            refresh();input.addEventListener('input',refresh);
            input._tmsList=list;
        }
        let open=true;
        const finish=(discard,callback)=>{
            if(!open){callback?.(true);return;}
            try{
                const value=discard?null:Grid.coerce(grid,col,input.value);
                open=false;grid._editor=null;input._tmsList?.remove();
                if(discard)cancel();else success(value);callback?.(true);
            }catch(error){input.setCustomValidity(error.message);input.reportValidity();callback?.(false);}
        };
        grid._editor={isOpened:()=>open,finishEditing:(discard,restore,callback)=>finish(discard,callback)};
        input.addEventListener('input',()=>input.setCustomValidity(''));
        input.addEventListener('keydown',event=>{
            if(event.key==='Enter'){event.preventDefault();event.stopPropagation();finish(false);}
            if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(true);}
        });
        input.addEventListener('blur',()=>finish(false));onRendered(()=>{if(input._tmsList)input.parentElement?.append(input._tmsList);input.focus();input.select?.();});return input;
    };}
    function format(grid,col){return cell=>{
        const physical=cell.getRow().getData().__physical,visual=grid.toVisualRow(physical),meta=grid._meta(visual,col),prop=grid._prop(col);
        const wrapper=document.createElement('div');wrapper.className='tms-cell-content '+(meta.className||'');
        const value=grid.source[physical]?.[prop];
        if(typeof meta.renderer==='function')meta.renderer.call(grid,grid,wrapper,visual,grid.order.indexOf(col),prop,value,meta);
        else if(meta.type==='checkbox'){
            const check=document.createElement('input');check.type='checkbox';check.className='htCheckboxRenderer';check.checked=[true,'true',1,'1'].includes(value);check.disabled=!!meta.readOnly;
            check.setAttribute('aria-label',grid.getColHeader(grid.order.indexOf(col))+' '+(visual+1));
            check.onmousedown=event=>event.stopPropagation();
            check.onchange=()=>{try{grid._change([[visual,prop,value,check.checked]],'edit',true);}catch(error){check.checked=!check.checked;grid._error(error);}};
            wrapper.append(check);
        }else (meta.type==='numeric'?numeric:text)(grid,wrapper,visual,col,prop,value,meta);
        grid.options.afterRenderer?.call(grid,wrapper,visual,grid.order.indexOf(col),prop,value,meta);
        const native=cell.getElement();
        for(const name of native._tmsClasses||[])native.classList.remove(name);
        const classes=[...wrapper.classList].filter(name=>name!=='tms-cell-content');native.classList.add(...classes);native._tmsClasses=classes;
        native.title=wrapper.title||String(value??'');for(const [key,val]of Object.entries(wrapper.dataset))native.dataset[key]=val;
        // Tabulator owns the cell's width/position. Never replace its inline layout styles.
        // Apply presentation classes once, on the cell, instead of painting an inner box too.
        wrapper.className='tms-cell-content';
        return wrapper;
    };}

    Grid.cellContext=params=>({
        getRow:()=>({getData:()=>params.data}),getField:()=>params.colDef.field,
        getValue:()=>params.value,getElement:()=>params.eGridCell,
    });
    class TmsEditor {
        init(params){
            this.params=params;this.value=params.value;this.cancelled=false;
            const grid=params.context.grid,col=grid._physicalCol(params.column.getColId());
            const context=Grid.cellContext({...params,colDef:params.column.getColDef()});
            this.element=editor(grid,col)(context,callback=>this.attached=callback,value=>{
                const visual=grid.toVisualRow(params.data.__physical),prop=grid._prop(col);
                grid._change([[visual,prop,grid.source[params.data.__physical][prop],value]],'edit',true);
                this.value=value;params.stopEditing();
            },()=>{this.cancelled=true;params.stopEditing(true);});
        }
        getGui(){return this.element;}
        afterGuiAttached(){this.attached?.();}
        getValue(){return this.value;}
        isCancelAfterEnd(){return this.cancelled;}
        destroy(){this.element?._tmsList?.remove();}
    }
    class TmsHeader {
        init(params){
            const grid=params.context.grid,col=grid._physicalCol(params.column.getColId());
            this.element=document.createElement('div');this.element.className='tms-ag-header';
            const title=document.createElement('span');title.className='tms-ag-header-title';title.textContent=params.displayName;title.title=params.displayName;
            title.onclick=event=>{if(params.enableSorting)params.progressSort(event.shiftKey);};
            this.element.append(title);
            if(col>=0){const filter=document.createElement('button');filter.type='button';filter.className='tms-ag-filter';filter.textContent='▾';filter.title='กรอง '+params.displayName;filter.setAttribute('aria-label',filter.title);filter.onclick=event=>{event.stopPropagation();Grid.openFilter(grid,col,filter);};this.element.append(filter);}
            grid.options.afterGetColHeader?.call(grid,grid._visualCol(params.column.getColId()),params.eGridHeader);
        }
        getGui(){return this.element;}
    }
    Grid.columnsFor=grid=>{
        const leaves=grid.columns.map((config,col)=>({
            headerName:String(grid.options.colHeaders?.[col]??config.title??grid.options.nestedHeaders?.at(-1)?.[col]??grid._prop(col)),
            field:'c'+col,colId:'c'+col,width:grid._width(col),minWidth:45,maxWidth:420,hide:grid.hidden.has(col),
            pinned:grid.order.indexOf(col)<(grid.options.fixedColumnsLeft||grid.options.fixedColumnsStart||0)?'left':null,
            sortable:grid.options.columnSorting===true,cellDataType:false,
            context:{grid},headerComponent:TmsHeader,wrapHeaderText:true,autoHeaderHeight:true,
            cellRenderer:params=>format(grid,col)(Grid.cellContext(params)),
            cellClassRules:{'tms-range-selected':params=>{const s=grid.selection,c=grid._visualCol(params.column.getColId());return !!s&&params.node.rowIndex>=Math.min(s[0],s[2])&&params.node.rowIndex<=Math.max(s[0],s[2])&&c>=Math.min(s[1],s[3])&&c<=Math.max(s[1],s[3]);}},
            editable:params=>!grid._meta(params.node.rowIndex,col).readOnly&&config.type!=='checkbox'&&!(grid.rootElement.id==='container-grid-container'&&/(appointment|cutoff|actual_.*_date)$/.test(String(grid._prop(col)))),
            cellEditor:TmsEditor,
        }));
        let result=grid.order.map(col=>leaves[col]);
        if(grid.options.nestedHeaders?.length>1){
            let pos=0;result=grid.options.nestedHeaders[0].map(group=>{
                const count=typeof group==='object'?group.colspan||1:1,children=leaves.slice(pos,pos+count);pos+=count;
                const zone=grid.columns[pos-count]?.className?.match(/workspace-zone-\w+/)?.[0]||'';
                return {headerName:typeof group==='object'?group.label:String(group),children,headerClass:'tms-station-group '+zone,marryChildren:true};
            });if(pos<leaves.length)result.push(...leaves.slice(pos));
        }
        if(grid.options.rowHeaders)result.unshift({headerName:'#',colId:'__rownum',valueGetter:p=>p.node.rowIndex+1,width:44,minWidth:44,maxWidth:44,pinned:'left',sortable:false,resizable:false,suppressMovable:true,editable:false,cellClass:'tms-row-number'});
        return result;
    };
})();
