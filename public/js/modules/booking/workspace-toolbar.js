// Keep the grid visible by default, while preserving the existing tool handlers.
window.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('dispatch-toolbar');
    const actions = document.getElementById('dispatch-toolbar-actions');
    const filters = document.getElementById('dispatch-filter-row');
    const progress = document.getElementById('dispatch-progress-summary');
    const saveButton = document.getElementById('btn-save-grid');
    const primary = document.getElementById('dispatch-primary-views');
    const section = primary.parentElement;
    const tools = document.createElement('div');
    tools.id = 'dispatch-extra-tools';
    tools.className = 'dispatch-extra-tools';
    const secondary = document.createElement('div');
    secondary.className = 'dispatch-secondary-actions';
    for (const item of [...actions.children]) {
        if (item.id !== 'btn-save-grid' && !item.getAttribute('onclick')?.includes('exportToExcel')) secondary.append(item);
    }
    tools.append(secondary);
    const badge = document.getElementById('save-status-badge');
    actions.append(badge);
    tools.append(document.getElementById('dispatch-quick-tools'));
    for (const item of [...section.children]) {
        if (item.id !== 'dispatch-primary-views' && item.id !== 'dispatch-booking-summary') tools.append(item);
    }
    panel.append(tools);
    const toggle = document.createElement('button');
    toggle.id = 'dispatch-toggle-tools'; toggle.type = 'button';
    toggle.className = 'dispatch-toggle-tools';
    toggle.setAttribute('aria-controls', tools.id);
    let expanded = false;
    try { expanded = localStorage.getItem('dispatch-tools-expanded') === 'true'; } catch {}
    function render() {
        tools.hidden = !expanded;
        toggle.textContent = expanded&&!folded ? '▾ พับเครื่องมือ' : '▸ เครื่องมือเพิ่มเติม';
        toggle.setAttribute('aria-expanded', String(expanded&&!folded));
        requestAnimationFrame(() => hotGridInstance?.refreshDimensions());
    }
    toggle.onclick = () => {
        expanded = !expanded;
        try { localStorage.setItem('dispatch-tools-expanded', String(expanded)); } catch {}
        render();
    };
    actions.append(toggle);

    // Filters and totals remain available; only secondary details/tools can fold.
    const compact=document.createElement('div');compact.className='dispatch-compact-actions';
    const detailPanel=document.createElement('div');detailPanel.id='dispatch-filter-panel';
    detailPanel.className='dispatch-filter-panel';
    section.removeChild(primary);
    const pendingFilter=primary.querySelector('.workspace-view-tabs');
    if(pendingFilter)filters.append(pendingFilter);
    detailPanel.append(document.getElementById('dispatch-booking-summary'),tools);
    compact.append(actions);
    const legend=document.createElement('span');legend.className='dispatch-pending-legend';legend.textContent='■ สีเหลือง = ยังไม่บันทึก';
    const fold=document.createElement('button');fold.type='button';fold.id='dispatch-fold-panel';fold.className='dispatch-toggle-tools';
    fold.setAttribute('aria-controls',detailPanel.id);
    const key='dispatch-panel-folded-'+(workspaceUser.id||'local');
    let folded=false;
    try{folded=localStorage.getItem(key)==='true';}catch{}
    const renderFold=()=>{
        detailPanel.hidden=folded;fold.setAttribute('aria-expanded',String(!folded));
        fold.textContent=folded?'▾ กางรายละเอียด':'▴ พับรายละเอียด';
        toggle.textContent=expanded&&!folded?'▾ พับเครื่องมือ':'▸ เครื่องมือเพิ่มเติม';
        toggle.setAttribute('aria-expanded',String(expanded&&!folded));
        requestAnimationFrame(()=>hotGridInstance?.refreshDimensions());
    };
    fold.onclick=()=>{folded=!folded;try{localStorage.setItem(key,String(folded));}catch{}renderFold();};
    const oldToggle=toggle.onclick;
    toggle.onclick=()=>{
        if(folded){folded=false;expanded=true;try{localStorage.setItem(key,'false');localStorage.setItem('dispatch-tools-expanded','true');}catch{}renderFold();render();}
        else oldToggle();
    };
    const saveActions=document.createElement('div');saveActions.id='dispatch-save-actions';saveActions.className='dispatch-save-actions';
    saveActions.append(badge,saveButton);
    compact.append(legend,fold,saveActions);panel.replaceChildren(compact,filters,progress,detailPanel,primary);
    renderFold();render();
});
