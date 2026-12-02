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
        native.title=wrapper.title||'';for(const [key,val]of Object.entries(wrapper.dataset))native.dataset[key]=val;
        // Tabulator owns the cell's width/position. Never replace its inline layout styles.
        // Apply presentation classes once, on the cell, instead of painting an inner box too.
        wrapper.className='tms-cell-content';
        return wrapper;
    };}
    Grid.columnsFor=grid=>{
        const leaves=grid.columns.map((config,col)=>({
            title:String(grid.options.colHeaders?.[col]??config.title??grid.options.nestedHeaders?.at(-1)?.[col]??grid._prop(col)),
            field:'c'+col,width:grid._width(col),minWidth:45,visible:!grid.hidden.has(col),
            frozen:grid.order.indexOf(col)<(grid.options.fixedColumnsLeft||grid.options.fixedColumnsStart||0),
            headerSort:grid.options.columnSorting===true,formatter:format(grid,col),variableHeight:true,
            editable:cell=>!grid._meta(grid.toVisualRow(cell.getRow().getData().__physical),col).readOnly,
            editor:config.type==='checkbox'||(grid.rootElement.id==='container-grid-container'&&/(appointment|cutoff|actual_.*_date)$/.test(String(grid._prop(col))))?false:editor(grid,col),
            headerMenu:()=>Grid.filterMenu(grid,col),
        }));
        let result=grid.order.map(col=>leaves[col]);
        if(grid.options.nestedHeaders?.length>1){
            let pos=0;result=grid.options.nestedHeaders[0].map(group=>{
                const count=typeof group==='object'?group.colspan||1:1,children=leaves.slice(pos,pos+count);pos+=count;
                const frozen=children.every(child=>child.frozen);children.forEach(child=>delete child.frozen);
                return {title:typeof group==='object'?group.label:String(group),columns:children,frozen};
            });if(pos<leaves.length)result.push(...leaves.slice(pos));
        }
        if(grid.options.rowHeaders)result.unshift({title:'#',field:'__rownum',formatter:'rownum',width:44,frozen:true,headerSort:false,resizable:false,editor:false});
        return result;
    };
})();
