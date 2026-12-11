// Keep all master rows independent of the currently searched/filtered grid.
(function(root){
    class AdminMasterStore {
        constructor(width,rows=[]){
            this.width=width;this.rowsByKey=new Map();this.baseline=new Map();this.sequence=0;
            for(const input of rows){
                const cells=this.cells(input);if(!cells.some(value=>value!=null&&value!==''))continue;
                const key=cells[0]?'id:'+cells[0]:'new:'+ ++this.sequence;
                this.rowsByKey.set(key,cells);this.baseline.set(key,JSON.stringify(cells));
            }
        }
        cells(row){return Array.from({length:this.width},(_,i)=>row[i]??null);}
        capture(source){
            const writes=[];
            source.forEach((row,physical)=>{
                const cells=this.cells(row);let key=row[this.width];
                if(!cells.some(value=>value!=null&&String(value).trim()!=='')){
                    if(key&&!this.baseline.has(key))this.rowsByKey.delete(key);return;
                }
                if(!key){key=cells[0]?'id:'+cells[0]:'new:'+ ++this.sequence;writes.push([physical,this.width,key]);}
                this.rowsByKey.set(key,cells);
            });
            return writes;
        }
        rows(query=''){
            const needle=query.trim().toLowerCase();
            return [...this.rowsByKey].filter(([,cells])=>!needle||cells.some(value=>String(value??'').toLowerCase().includes(needle)))
                .map(([key,cells])=>[...cells,key]);
        }
        changed(key){return this.rowsByKey.has(key)&&this.baseline.get(key)!==JSON.stringify(this.rowsByKey.get(key));}
        payload(){return [...this.rowsByKey].filter(([key])=>this.changed(key)).map(([,cells])=>[...cells]);}
        get dirty(){return this.payload().length>0;}
        remove(key){const cells=this.rowsByKey.get(key);this.rowsByKey.delete(key);return cells?.[0]||null;}
    }
    if(typeof module!=='undefined'&&module.exports)module.exports={AdminMasterStore};else root.AdminMasterStore=AdminMasterStore;
})(typeof window==='undefined'?globalThis:window);
