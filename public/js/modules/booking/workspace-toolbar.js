// One compact work bar; move existing controls instead of rebuilding their values/handlers.
window.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('dispatch-toolbar');
    const actions = document.getElementById('dispatch-toolbar-actions');
    const filters = document.getElementById('dispatch-filter-row');
    const progress = document.getElementById('dispatch-progress-summary');
    const saveButton = document.getElementById('btn-save-grid');
    const primary = document.getElementById('dispatch-primary-views');
    const section = primary.parentElement;
    const badge = document.getElementById('save-status-badge');
    const node=(tag,text,className)=>{const item=document.createElement(tag);if(text!==undefined)item.textContent=text;if(className)item.className=className;return item;};
    const compact=document.createElement('div');compact.className='dispatch-compact-actions';
    const dates=node('div',undefined,'dispatch-date-filters');dates.id='dispatch-date-filters';
    const date=document.getElementById('filter-run-date'),datePicker=date.nextElementSibling;
    dates.append(document.getElementById('filter-month').parentElement,date);
    if(datePicker?.classList.contains('tms-filter'))dates.append(datePicker);
    for(const id of ['filter-customer','filter-booking-no']){
        const input=document.getElementById(id),picker=input.nextElementSibling;dates.append(input);
        if(picker?.classList.contains('tms-filter'))dates.append(picker);
    }
    dates.append(document.getElementById('global-search'));
    const clear=filters.querySelector('[onclick="clearAllFilters()"]');if(clear)dates.append(clear);
    const view=node('div',undefined,'dispatch-view-tabs');view.id='dispatch-view-tabs';view.setAttribute('aria-label','มุมมองตาราง');
    const fold=node('button',undefined,'dispatch-toggle-tools');fold.type='button';fold.id='dispatch-fold-panel';fold.setAttribute('aria-controls','dispatch-filter-panel');
    fold.title='เปิดเครื่องมือและตัวเลือกเพิ่มเติม · วันที่ ลูกค้า Booking และค้นหาใช้งานได้ตลอด';
    const viewRow=node('div',undefined,'dispatch-view-row');viewRow.append(view,fold);
    compact.append(dates,progress,viewRow);

    const detailPanel=node('div',undefined,'dispatch-filter-panel');detailPanel.id='dispatch-filter-panel';
    const pendingFilter=primary.querySelector('.workspace-view-tabs');
    filters.append(document.getElementById('dispatch-quick-tools'));
    if(pendingFilter)filters.append(pendingFilter);
    const tools=node('div',undefined,'dispatch-extra-tools');tools.id='dispatch-extra-tools';
    tools.append(actions);
    const groups=node('details',undefined,'dispatch-group-menu');groups.id='dispatch-group-menu';groups.append(node('summary','เลือกหมวดที่แสดง'),primary);actions.append(groups);
    for(const item of [...section.children]){
        if(item.id==='dispatch-booking-summary')continue;
        if(item.tagName==='BUTTON')actions.append(item);
        else if(item.tagName==='DIV'&&item.querySelector('button'))for(const child of [...item.children])actions.append(child);
        else tools.append(item);
    }
    detailPanel.append(filters,tools,document.getElementById('dispatch-booking-summary'));
    panel.replaceChildren(compact,detailPanel);

    const dock=node('div',undefined,'dispatch-grid-actions');dock.id='dispatch-grid-actions';
    const caption=node('div','ตารางเที่ยววิ่ง','dispatch-grid-caption');caption.append(node('small','■ สีเหลือง = ยังไม่บันทึก'));
    const saveActions=node('div',undefined,'dispatch-save-actions');saveActions.id='dispatch-save-actions';saveActions.append(badge,saveButton);dock.append(caption,saveActions);
    document.querySelector('.dispatch-grid-shell').prepend(dock);
    const key='dispatch-toolbar-expanded-v2-'+(workspaceUser.id||'local');let expanded=false;
    try{expanded=localStorage.getItem(key)==='true';}catch{}
    function render(){
        const saved=typeof workspaceCaptureScroll==='function'?workspaceCaptureScroll():null;
        detailPanel.hidden=!expanded;fold.textContent=expanded?'▴ พับเมนู':'▾ กางเมนู';fold.setAttribute('aria-expanded',String(expanded));
        if(!expanded)groups.open=false;
        requestAnimationFrame(()=>{hotGridInstance?.refreshDimensions();if(saved&&typeof workspaceRestoreScroll==='function')workspaceRestoreScroll(saved);if(typeof workspaceScheduleHorizontal==='function')workspaceScheduleHorizontal();});
    }
    fold.onclick=()=>{expanded=!expanded;try{localStorage.setItem(key,String(expanded));}catch{}render();};
    if(typeof workspaceRenderTabs==='function')workspaceRenderTabs(document.getElementById('dispatch-station-controls'));
    render();
});
