(() => {
    const Grid=window.TmsGrid;
    Grid.parseClipboard=text=>{
        const rows=[],row=[];let field='',quoted=false;
        for(let i=0;i<text.length;i++){
            const ch=text[i];
            if(ch==='"'&&(quoted||field==='')){
                if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;
            }else if(!quoted&&(ch==='\t'||ch==='\n'||ch==='\r')){
                row.push(field);field='';if(ch!=='\t'){if(ch==='\r'&&text[i+1]==='\n')i++;rows.push(row.splice(0));}
            }else field+=ch;
        }
        if(field!==''||row.length){row.push(field);rows.push(row);}return rows;
    };
    Grid.prototype.pasteText=function(text){const [r,c]=this.selection||[0,0];return this.pasteMatrix(Grid.parseClipboard(text),r,c);};
    Grid.prototype.pasteMatrix=function(matrix,row,col){
        if(!matrix.length)return false;
        const changes=[],active=this._active(),originalLength=this.source.length;
        // Visible columns only; a hidden column must not receive a pasted neighbour's value.
        const targets=this.order.map((physical,visual)=>({physical,visual})).filter(item=>item.visual>=col&&!this.hidden.has(item.physical));
        try{
            const needed=row+matrix.length-active.length;
            if(needed>0&&!(this.options.minSpareRows>0))throw Error('ข้อมูลที่วางเกินจำนวนแถว กรุณาเพิ่มแถวก่อน');
            if(needed>0){for(let i=0;i<needed;i++)this.source.push(Array.isArray(this.source[0])?Array(this.columns.length).fill(''):{});}
            const mapping=active.concat(Array.from({length:Math.max(0,needed)},(_,i)=>originalLength+i));
            this._pendingActive=mapping;
            for(let ri=0;ri<matrix.length;ri++)for(let ci=0;ci<matrix[ri].length;ci++){
                const target=targets[ci];if(!target)throw Error('ข้อมูลที่วางเกินจำนวนคอลัมน์');
                const physicalRow=mapping[row+ri],meta=this._meta(row+ri,target.physical);if(meta.readOnly)continue;
                const prop=this._prop(target.physical),value=Grid.coerce(this,target.physical,matrix[ri][ci]);
                changes.push([row+ri,prop,this.source[physicalRow]?.[prop],value,physicalRow]);
            }
            this.options.beforeChange?.call(this,changes,'CopyPaste.paste');
            const valid=changes.filter(c=>c[2]!==c[3]);if(!valid.length)return false;
            // Keep one source snapshot for all rows; sorting may change only after the complete paste.
            const patch=valid.map(([r,p,old,value,physical])=>[physical,p,old,value]);
            patch.forEach(([physical,prop,,value])=>this.source[physical][prop]=value);
            this.history.push(patch);this.future=[];
            this.options.afterChange?.call(this,valid.map(c=>c.slice(0,4)),'CopyPaste.paste');
            this._ensureSpare();this._replace();return true;
        }catch(error){if(this.source.length>originalLength)this.source.length=originalLength;throw error;}
        finally { this._pendingActive=null; }
    };
    Grid.prototype._selectionText=function(){
        if(!this.selection)return '';
        const [r,c,er,ec]=this.selection,result=[];
        for(let row=Math.min(r,er);row<=Math.max(r,er);row++){
            const values=[];for(let col=Math.min(c,ec);col<=Math.max(c,ec);col++){
                if(this.hidden.has(this.order[col]))continue;const val=String(this.getDataAtCell(row,col)??'');values.push(/[\t\r\n"]/.test(val)?'"'+val.replace(/"/g,'""')+'"':val);
            }result.push(values.join('\t'));
        }return result.join('\r\n');
    };
    Grid.prototype.copySelection=async function(){try{await navigator.clipboard.writeText(this._selectionText());return true;}catch{this._error(Error('คัดลอกไม่สำเร็จ กรุณาใช้ Ctrl+C'));return false;}};
    Grid.prototype.clearSelection=function(){
        if(!this.selection)return;const [r,c,er,ec]=this.selection,changes=[];
        for(let row=Math.min(r,er);row<=Math.max(r,er);row++)for(let col=Math.min(c,ec);col<=Math.max(c,ec);col++){
            const physical=this.order[col],meta=this._meta(row,physical);if(!meta.readOnly&&!this.hidden.has(physical))changes.push([row,this._prop(physical),this.getDataAtCell(row,col),meta.type==='checkbox'?false:'']);
        }this._change(changes,'edit',true);
    };
    Grid.prototype.cutSelection=async function(){if(await this.copySelection())this.clearSelection();};
    function replay(grid,source,opposite,action){
        const patch=source.pop();if(!patch)return;
        const changes=patch.map(([physical,prop,old,value])=>[grid.toVisualRow(physical),prop,action==='undo'?value:old,action==='undo'?old:value]).filter(c=>c[0]!=null);
        if(changes.length!==patch.length){source.push(patch);throw Error('ล้างตัวกรองก่อนเลิกทำหรือทำซ้ำ');}
        grid._change(changes,action);opposite.push(patch);
    }
    Grid.prototype.undo=function(){replay(this,this.history,this.future,'undo');};
    Grid.prototype.redo=function(){replay(this,this.future,this.history,'redo');};
    Grid.prototype._wireClipboard=function(){
        const root=this.rootElement;
        const editing=event=>event.target.matches?.('input,textarea,select,[contenteditable="true"]');
        const paste=event=>{if(editing(event))return;event.preventDefault();try{this.pasteText(event.clipboardData.getData('text/plain'));}catch(error){this._error(error);}};
        const copy=event=>{if(editing(event))return;event.preventDefault();event.clipboardData.setData('text/plain',this._selectionText());};
        const cut=event=>{if(editing(event))return;copy(event);try{this.clearSelection();}catch(error){this._error(error);}};
        const key=event=>{if(editing(event))return;
            if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();try{event.shiftKey?this.redo():this.undo();}catch(error){this._error(error);}}
            if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){event.preventDefault();try{this.redo();}catch(error){this._error(error);}}
            if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();try{this.clearSelection();}catch(error){this._error(error);}}
        };
        root.addEventListener('paste',paste);root.addEventListener('copy',copy);root.addEventListener('cut',cut);root.addEventListener('keydown',key);
        this._removeClipboard=()=>{root.removeEventListener('paste',paste);root.removeEventListener('copy',copy);root.removeEventListener('cut',cut);root.removeEventListener('keydown',key);};
    };
})();
