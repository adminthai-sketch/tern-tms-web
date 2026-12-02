/* TMS table contract, implemented with MIT-licensed Tabulator. No database writes here. */
(() => {
    class TmsGrid {
        constructor(element,settings={}) {
            if(!window.Tabulator)throw new Error('โหลด Tabulator ไม่สำเร็จ กรุณารีเฟรชหน้า');
            this.rootElement=element;this.options={...settings};this.source=settings.data||[];
            this.columns=settings.columns||[];this.order=this.columns.map((_,i)=>i);
            this.hidden=new Set(settings.hiddenColumns?.columns||[]);this.hiddenRows=new Set();
            this.conditions=[];this.sorts=[];this.selection=null;this.history=[];this.future=[];
            this._ensureSpare();element.classList.add('tms-grid');
            this.table=new Tabulator(element,{
                data:this._records(),index:'__tmsId',height:settings.height||'100%',
                layout:settings.stretchH==='all'?'fitColumns':'fitDataTable',
                columns:TmsGrid.columnsFor(this),movableColumns:!!settings.manualColumnMove,
                selectableRange:1,selectableRangeColumns:false,selectableRangeRows:false,
                selectableRangeClearCells:false,editTriggerEvent:'dblclick',
                clipboard:false,placeholder:'ไม่พบข้อมูลตามตัวกรอง',
                rowFormatter:row=>this._styleRow(row),
                columnDefaults:{resizable:settings.manualColumnResize!==false,headerSort:settings.columnSorting===true},
                rowContextMenu:TmsGrid.contextMenuFor(this),
            });
            this.ready=new Promise(resolve=>this.table.on('tableBuilt',()=>{
                this.built=true;if(this._columnsPending)this.table.setColumns(TmsGrid.columnsFor(this));for(const col of this.hidden)this.table.getColumn('c'+col)?.hide();this._filter();this._styleHeaders();this._wireClipboard();resolve(this);
            }));
            this.table.on('cellEdited',cell=>{
                const physical=cell.getRow().getData().__physical,col=this._physicalCol(cell.getField());
                const visual=this.toVisualRow(physical),old=this.source[physical]?.[this._prop(col)];
                try{if(!this._change([[visual,this._prop(col),old,cell.getValue()]],'edit',true))cell.setValue(old,true);}
                catch(error){cell.setValue(old,true);this._error(error);}
            });
            this.table.on('cellMouseDown',(event,cell)=>{
                const r=this.toVisualRow(cell.getRow().getData().__physical),c=this._visualCol(cell.getField());
                if(r==null||c<0)return;
                this.selection=event.shiftKey&&this.selection?[this.selection[0],this.selection[1],r,c]:[r,c,r,c];
                this.options.afterOnCellMouseDown?.call(this,event,{row:r,col:c},cell.getElement());
            });
            this.table.on('cellDblClick',(event,cell)=>{
                this.options.afterOnCellMouseDown?.call(this,{detail:2,target:event.target},{row:this.toVisualRow(cell.getRow().getData().__physical),col:this._visualCol(cell.getField())},cell.getElement());
            });
            this.table.on('cellMouseOver',(event,cell)=>this.options.afterOnCellMouseOver?.call(this,event,{row:this.toVisualRow(cell.getRow().getData().__physical),col:this._visualCol(cell.getField())}));
            this.table.on('cellMouseOut',event=>this.options.afterOnCellMouseOut?.call(this,event));
            const rangeChanged=range=>{
                const cells=range.getCells().flat(),start=cells[0],end=cells.at(-1);
                if(start&&end)this.selection=[this.toVisualRow(start.getRow().getData().__physical),this._visualCol(start.getField()),this.toVisualRow(end.getRow().getData().__physical),this._visualCol(end.getField())];
            };
            this.table.on('rangeChanged',rangeChanged);this.table.on('rangeAdded',rangeChanged);
            this.table.on('dataSorted',sorters=>{
                this.sorts=sorters.map(s=>({column:this._visualCol(s.field),sortOrder:s.dir}));this.render();
            });
            this.table.on('columnResized',column=>{
                const i=this._physicalCol(column.getField());if(i<0)return;
                if(!Array.isArray(this.options.colWidths))this.options.colWidths=this.columns.map((_,j)=>this._width(j));
                this.options.colWidths[i]=column.getWidth();this.options.afterColumnResize?.call(this);
            });
            this.table.on('columnMoved',()=>{
                this.order=this.table.getColumns().filter(c=>/^c\d+$/.test(c.getField()||'')).map(c=>this._physicalCol(c.getField()));
                this.options.afterColumnMove?.call(this);
            });
        }
        _prop(col){return this.columns[col]?.data??col;}
        _physicalCol(field){return /^c\d+$/.test(field||'')?Number(field.slice(1)):-1;}
        _visualCol(field){return this.order.indexOf(this._physicalCol(field));}
        _width(col){const widths=this.options.colWidths;return (Array.isArray(widths)?widths[col]:typeof widths==='function'?widths(col):widths)||this.columns[col]?.width||135;}
        _records(){return this.source.map((row,physical)=>this._record(row,physical));}
        _record(row,physical){const item={__tmsId:physical,__physical:physical};this.columns.forEach((_,i)=>item['c'+i]=row[this._prop(i)]??null);return item;}
        _active(){return this._pendingActive|| (this.built?this.table.getRows('active').map(row=>row.getData().__physical):this.source.map((_,i)=>i));}
        _ensureSpare(){
            const min=this.options.minSpareRows||0;if(!min)return;
            let blank=0;for(let i=this.source.length-1;i>=0;i--){if(this.columns.some((_,c)=>![null,undefined,'',false].includes(this.source[i][this._prop(c)])))break;blank++;}
            while(blank++<min)this.source.push(this.source.some(Array.isArray)||!this.columns.some(c=>typeof c.data==='string')?Array(this.columns.length).fill(''):{});
        }
        _styleRow(row){
            const visual=this.toVisualRow(row.getData().__physical);
            const height=typeof this.options.rowHeights==='function'?this.options.rowHeights(visual):this.options.rowHeights;
            if(height)row.getElement().style.minHeight=height+'px';
            row.getElement().classList.toggle('tms-alternate',visual%2===1);
        }
        _styleHeaders(){
            for(const column of this.table.getColumns()){
                const col=this._visualCol(column.getField());if(col<0)continue;
                this.options.afterGetColHeader?.call(this,col,column.getElement());
            }
            for(const group of this.rootElement.querySelectorAll('.tabulator-col-group')){
                const child=group.querySelector('.tabulator-col[tabulator-field]');
                if(child)for(const name of child.classList)if(name.startsWith('workspace-zone-'))group.classList.add(name);
            }
        }
        _error(error){window.alert?.(error.message||String(error));}
        _change(changes,source='edit',user=false){
            this.options.beforeChange?.call(this,changes,source);
            const valid=changes.filter(c=>c[0]!=null&&this.source[this.toPhysicalRow(c[0])]&&c[2]!==c[3]);
            for(const change of valid){
                const col=this.columns.findIndex((_,i)=>this._prop(i)===change[1]);
                if(user){if(this._meta(change[0],col).readOnly)throw Error('ช่องนี้ไม่อนุญาตให้แก้ไข');change[3]=TmsGrid.coerce(this,col,change[3]);}
            }
            if(!valid.length)return false;
            const physical=valid.map(c=>[this.toPhysicalRow(c[0]),c[1],c[2],c[3]]);
            physical.forEach(([p,prop,,value])=>this.source[p][prop]=value);
            if(!['undo','redo','loadData'].includes(source)){this.history.push(physical);this.future=[];}
            this.options.afterChange?.call(this,valid,source);
            const before=this.source.length;this._ensureSpare();
            if(this.source.length!==before)this._replace();else this.render();
            return true;
        }
        _meta(visual,physicalCol){return {...this.columns[physicalCol],...(this.options.cells?.call({instance:this},visual,physicalCol)||{})};}
        _replace(){if(!this.built)return;this.ready=this.table.replaceData(this._records()).then(()=>{this._filter();this._styleHeaders();return this;});}
        _filter(){if(this.built)this.table.setFilter(record=>!this.hiddenRows.has(record.__physical)&&this.conditions.every(condition=>TmsGrid.matches(record['c'+condition.col],condition)));}
        getSourceData(){return this.source;}
        getSourceDataAtRow(physical){return this.source[physical];}
        toPhysicalRow(visual){return this._active()[visual];}
        toVisualRow(physical){const index=this._active().indexOf(physical);return index<0?null:index;}
        colToProp(visual){return this._prop(this.order[visual]);}
        propToCol(prop){return this.order.findIndex(col=>this._prop(col)===prop);}
        toPhysicalColumn(visual){return this.order[visual];}
        toVisualColumn(physical){return this.order.indexOf(physical);}
        getData(){return this._active().map(p=>this.order.map(c=>this.source[p][this._prop(c)]));}
        getDataAtRow(visual){return this.getData()[visual];}
        getDataAtCell(row,col){return this.getDataAtRowProp(row,this.colToProp(col));}
        getDataAtRowProp(row,prop){return this.source[this.toPhysicalRow(row)]?.[prop];}
        countRows(){return this._active().length;}
        countCols(){return this.columns.length;}
        getColHeader(col){const headers=this.order.map(i=>this.options.colHeaders?.[i]??this.columns[i]?.title??this.options.nestedHeaders?.at(-1)?.[i]??String(this._prop(i)));return col===undefined?headers:headers[col];}
        getColWidth(col){return this.built?this.table.getColumn('c'+this.order[col])?.getWidth()||this._width(this.order[col]):this._width(this.order[col]);}
        getSettings(){return {...this.options,columns:this.columns};}
        getSelected(){return this.selection?[this.selection.slice()]:undefined;}
        getSelectedLast(){return this.selection?.slice();}
        selectCell(row,col,endRow=row,endCol=col,scroll=true){
            this.selection=[row,col,endRow,endCol];
            if(this.built){const nativeRow=this.table.getRow(this.toPhysicalRow(row)),column=this.table.getColumn('c'+this.order[col]);
                if(nativeRow&&column&&scroll){this.table.scrollToRow(nativeRow,'nearest',false).catch(()=>{});this.table.scrollToColumn(column,'nearest',false).catch(()=>{});}
            }
        }
        getActiveEditor(){return this._editor||{isOpened:()=>false,finishEditing:(cancel,restore,callback)=>callback?.(true)};}
        setDataAtCell(row,col,value,source){
            const batch=Array.isArray(row)?row:[[row,col,value]],origin=Array.isArray(row)?col:source;
            this.setDataAtRowProp(batch.map(([r,c,v])=>[r,this.colToProp(c),v]),origin);
        }
        setDataAtRowProp(row,prop,value,source){
            const batch=Array.isArray(row)?row:[[row,prop,value]],origin=Array.isArray(row)?prop:source;
            return this._change(batch.map(([r,p,v])=>[r,p,this.getDataAtRowProp(r,p),v]),origin||'edit');
        }
        populateFromArray(row,col,data){return this.pasteMatrix(data,row,col);}
        loadData(data){this.source=data||[];this.history=[];this.future=[];this.hiddenRows.clear();this.selection=null;this._ensureSpare();this._replace();this.options.afterChange?.call(this,null,'loadData');}
        updateSettings(settings){
            Object.assign(this.options,settings);
            if(settings.columns){this.columns=settings.columns;this.order=this.columns.map((_,i)=>i);this.table.setColumns(TmsGrid.columnsFor(this));this._replace();}
            if(settings.hiddenColumns)this.getPlugin('hiddenColumns').hideColumns(settings.hiddenColumns.columns||[]);
            if(settings.data)this.loadData(settings.data);this.render();
        }
        alter(action,index,amount=1){
            this.history=[];this.future=[];
            const physical=this.toPhysicalRow(index)??this.source.length;
            if(action==='remove_row')this.source.splice(physical,amount);
            else if(action.startsWith('insert_row'))this.source.splice(physical+(action.endsWith('below')?1:0),0,...Array.from({length:amount},()=>Array.isArray(this.source[0])?Array(this.columns.length).fill(''):{}));
            else throw Error('Unsupported row operation: '+action);
            this._ensureSpare();this._replace();
        }
        render(){
            if(!this.built||this.destroyed||this._renderQueued)return;
            this._renderQueued=true;queueMicrotask(()=>{
                this._renderQueued=false;if(this.destroyed)return;
                for(const row of this.table.getRows()){const physical=row.getData().__physical;Object.assign(row.getData(),this._record(this.source[physical]||{},physical));row.reformat();row.normalizeHeight();}
                this._styleHeaders();
            });
        }
        refreshDimensions(){if(this.built&&!this.destroyed)this.table.redraw(true);}
        destroy(){this.destroyed=true;this._removeClipboard?.();this.table.destroy();this.rootElement.replaceChildren();}
    }
    window.TmsGrid=TmsGrid;
})();
