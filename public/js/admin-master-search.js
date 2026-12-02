// Search hides rows instead of replacing the source data that will be saved.
function filterMasterRows(grid,query){
    const plugin=grid.getPlugin('hiddenRows');
    plugin.showRows(plugin.getHiddenRows());
    const text=String(query||'').trim().toLowerCase();
    if(text){
        const hidden=[];
        grid.getSourceData().forEach((row,physical)=>{
            if(!row.some(cell=>String(cell??'').toLowerCase().includes(text))){
                const visual=grid.toVisualRow(physical);
                if(visual!=null)hidden.push(visual);
            }
        });
        plugin.hideRows(hidden);
    }
    grid.render();
}
