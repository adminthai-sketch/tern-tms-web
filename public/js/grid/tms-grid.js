/* TMS grid contract backed exclusively by MIT-licensed AG Grid Community. */
(() => {
 class TmsGrid {
  constructor(element,settings={}) {
   if(!window.agGrid)throw Error('โหลด AG Grid ไม่สำเร็จ กรุณารีเฟรชหน้า');
   this.rootElement=element;this.options={...settings};this.source=settings.data||[];this.columns=settings.columns||[];
   this.order=this.columns.map((_,i)=>i);this.hidden=new Set(settings.hiddenColumns?.columns||[]);this.hiddenRows=new Set();
   this.conditions=[];this.sorts=[];this.selection=null;this.history=[];this.future=[];this._ensureSpare();element.classList.add('tms-grid');
   element.style.height=typeof settings.height==='number'?settings.height+'px':settings.height||'100%';
   let resolveReady;this.ready=new Promise(resolve=>resolveReady=resolve);
   const theme=agGrid.themeQuartz.withParams({fontFamily:'Prompt, sans-serif',fontSize:12,headerFontSize:11,rowHeight:48,headerHeight:42,headerBackgroundColor:'#f1f5f9',headerTextColor:'#334155',borderColor:'#e2e8f0',oddRowBackgroundColor:'#f8fafc',rowHoverColor:'#edf5ff',accentColor:'#2563eb',wrapperBorderRadius:10});
   this.api=agGrid.createGrid(element,{
    theme,context:{grid:this},rowData:this._records(),columnDefs:TmsGrid.columnsFor(this),getRowId:p=>String(p.data.__tmsId),
    defaultColDef:{resizable:settings.manualColumnResize!==false,sortable:settings.columnSorting===true,cellDataType:false},
    animateRows:false,suppressMovableColumns:!settings.manualColumnMove,stopEditingWhenCellsLoseFocus:false,
    getRowHeight:p=>typeof this.options.rowHeights==='function'?this.options.rowHeights(p.node.rowIndex):this.options.rowHeights||48,
    isExternalFilterPresent:()=>true,doesExternalFilterPass:node=>!this.hiddenRows.has(node.data.__physical)&&this.conditions.every(c=>TmsGrid.matches(node.data['c'+c.col],c)),
    onGridReady:event=>queueMicrotask(()=>{this.api=event.api;this.table=this.api;this.built=true;if(this._columnsPending)this.api.setGridOption('columnDefs',TmsGrid.columnsFor(this));this._filter();this._wireClipboard();resolveReady(this);document.fonts?.ready.then(()=>{if(!this.destroyed)this.fitContent();});}),
    onCellValueChanged:event=>{
     const physical=event.data.__physical,col=this._physicalCol(event.column.getColId()),visual=this.toVisualRow(physical),oldValue=this.source[physical]?.[this._prop(col)];
     if(col<0)return;
     try{if(!this._change([[visual,this._prop(col),oldValue,event.newValue]],'edit',true))this.render();}catch(error){event.data['c'+col]=oldValue;this.render();this._error(error);}
    },
    onCellMouseDown:event=>this._mouse(event),
    onCellDoubleClicked:event=>this.options.afterOnCellMouseDown?.call(this,{detail:2,target:event.event?.target},{row:event.rowIndex,col:this._visualCol(event.column.getColId())},event.event?.target),
    onCellMouseOver:event=>{if(event.event?.buttons===1&&this.selection){this.selection=[this.selection[0],this.selection[1],event.rowIndex,this._visualCol(event.column.getColId())];this.api.refreshCells({force:true});}this.options.afterOnCellMouseOver?.call(this,event.event,{row:event.rowIndex,col:this._visualCol(event.column.getColId())});},
    onCellMouseOut:event=>this.options.afterOnCellMouseOut?.call(this,event.event),
    onCellContextMenu:event=>{event.event?.preventDefault();TmsGrid.openContextMenu?.(this,event.event);},
    onSortChanged:()=>{if(!this.api)return;this.sorts=this.api.getColumnState().filter(c=>c.sort).map(c=>({column:this._visualCol(c.colId),sortOrder:c.sort}));},
    onColumnResized:event=>{if(!event.finished||!this.api)return;this.options.colWidths=this.columns.map((_,i)=>this.api.getColumn('c'+i)?.getActualWidth());this.options.afterColumnResize?.call(this);},
    onColumnMoved:event=>{if(!event.finished||!this.api)return;this.order=this.api.getAllGridColumns().map(c=>this._physicalCol(c.getColId())).filter(c=>c>=0);this.options.afterColumnMove?.call(this);},
    overlayNoRowsTemplate:'<span class="tms-empty">ไม่พบข้อมูลตามตัวกรอง</span>',
   });
   this.table=this.api;
  }
  _mouse(event){const col=this._visualCol(event.column.getColId());if(col<0)return;this.selection=event.event?.shiftKey&&this.selection?[this.selection[0],this.selection[1],event.rowIndex,col]:[event.rowIndex,col,event.rowIndex,col];this.options.afterOnCellMouseDown?.call(this,event.event,{row:event.rowIndex,col},event.event?.target);}
  _prop(col){return this.columns[col]?.data??col;}
  _physicalCol(field){return /^c\d+$/.test(field||'')?Number(field.slice(1)):-1;}
  _visualCol(field){return this.order.indexOf(this._physicalCol(field));}
  _width(col){return TmsGrid.contentWidth(this,col);}
  _records(){return this.source.map((row,physical)=>this._record(row,physical));}
  _record(row,physical){const record={__tmsId:physical,__physical:physical};this.columns.forEach((_,i)=>record['c'+i]=row[this._prop(i)]??null);return record;}
  _active(){if(this._pendingActive)return this._pendingActive;if(!this.built)return this.source.map((_,i)=>i);const rows=[];this.api.forEachNodeAfterFilterAndSort(node=>rows.push(node.data.__physical));return rows;}
        _ensureSpare(){
            const min=this.options.minSpareRows||0;if(!min)return;
            let blank=0;for(let i=this.source.length-1;i>=0;i--){if(this.columns.some((_,c)=>![null,undefined,'',false].includes(this.source[i][this._prop(c)])))break;blank++;}
            while(blank++<min)this.source.push(this.source.some(Array.isArray)||!this.columns.some(c=>typeof c.data==='string')?Array(this.columns.length).fill(''):{});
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

  _replace(){if(!this.built)return;this.api.setGridOption('rowData',this._records());this._filter();this.ready=Promise.resolve(this);}
  _filter(){if(this.built)this.api.onFilterChanged();}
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

  getColWidth(col){return this.api?.getColumn('c'+this.order[col])?.getActualWidth()||this._width(this.order[col]);}
  getSettings(){return {...this.options,columns:this.columns};}
  getSelected(){return this.selection?[this.selection.slice()]:undefined;}
  getSelectedLast(){return this.selection?.slice();}
  selectCell(row,col,endRow=row,endCol=col,scroll=true){this.selection=[row,col,endRow,endCol];if(this.built){if(scroll){this.api.ensureIndexVisible(row);this.api.ensureColumnVisible('c'+this.order[col]);}this.api.setFocusedCell(row,'c'+this.order[col]);}}
  getActiveEditor(){return this._editor||{isOpened:()=>false,finishEditing:(cancel,restore,callback)=>{this.api?.stopEditing(cancel);callback?.(true);}};}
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
  updateSettings(settings){Object.assign(this.options,settings);if(settings.columns){this.columns=settings.columns;this.order=this.columns.map((_,i)=>i);this.api.setGridOption('columnDefs',TmsGrid.columnsFor(this));this._replace();}if(settings.hiddenColumns)this.getPlugin('hiddenColumns').hideColumns(settings.hiddenColumns.columns||[]);if(settings.data)this.loadData(settings.data);this.render();}
        alter(action,index,amount=1){
            this.history=[];this.future=[];
            const physical=this.toPhysicalRow(index)??this.source.length;
            if(action==='remove_row')this.source.splice(physical,amount);
            else if(action.startsWith('insert_row'))this.source.splice(physical+(action.endsWith('below')?1:0),0,...Array.from({length:amount},()=>Array.isArray(this.source[0])?Array(this.columns.length).fill(''):{}));
            else throw Error('Unsupported row operation: '+action);
            this._ensureSpare();this._replace();
        }

  render(){if(!this.built||this.destroyed||this._renderQueued)return;this._renderQueued=true;queueMicrotask(()=>{this._renderQueued=false;if(this.destroyed)return;this.api.forEachNode(node=>Object.assign(node.data,this._record(this.source[node.data.__physical]||{},node.data.__physical)));this.api.refreshCells({force:true});this.api.resetRowHeights();});}
  refreshDimensions(){if(this.built&&!this.destroyed)this.api.refreshCells({force:true});}
  fitContent(){this.api.setColumnWidths(this.columns.map((_,i)=>({key:'c'+i,newWidth:TmsGrid.contentWidth(this,i)})));}
  destroy(){this.destroyed=true;this._removeClipboard?.();this._closeMenu?.();this.api.destroy();this.rootElement.replaceChildren();}
 }
 window.TmsGrid=TmsGrid;
})();
