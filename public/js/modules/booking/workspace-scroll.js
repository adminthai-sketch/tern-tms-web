let workspaceScrollScheduled=false;
function workspaceScheduleHorizontal() {
    if(workspaceScrollScheduled)return;
    workspaceScrollScheduled=true;
    requestAnimationFrame(()=>{workspaceScrollScheduled=false;workspaceSyncHorizontal();});
}
function workspaceSyncHorizontal() {
    const holder=document.querySelector('#container-grid-container .ht_master .wtHolder');
    const slider=document.getElementById('dispatch-horizontal-range');
    if(!holder||!slider)return;
    if(!holder.dataset.dispatchScrollBound){holder.dataset.dispatchScrollBound='true';holder.addEventListener('scroll',workspaceSyncHorizontal,{passive:true});}
    const maximum=Math.max(0,holder.scrollWidth-holder.clientWidth),left=holder.scrollLeft;
    slider.max=String(maximum);slider.value=String(Math.min(maximum,left));slider.disabled=maximum<1;
    document.getElementById('dispatch-scroll-left').disabled=left<=0;
    document.getElementById('dispatch-scroll-right').disabled=left>=maximum-1;
    document.getElementById('dispatch-scroll-caption').textContent=maximum<1?'แสดงครบทุกคอลัมน์':'เลื่อนตารางซ้าย–ขวา';
}
window.addEventListener('DOMContentLoaded',()=>{
    const grid=document.getElementById('container-grid-container');
    const navigation=document.createElement('div');navigation.className='dispatch-scroll-navigation';
    const caption=document.createElement('span');caption.id='dispatch-scroll-caption';caption.textContent='เลื่อนตารางซ้าย–ขวา';
    const left=document.createElement('button'),right=document.createElement('button'),slider=document.createElement('input');
    left.id='dispatch-scroll-left';right.id='dispatch-scroll-right';left.textContent='◀';right.textContent='▶';
    for(const button of [left,right])button.type='button';
    left.setAttribute('aria-label','เลื่อนตารางไปทางซ้าย');right.setAttribute('aria-label','เลื่อนตารางไปทางขวา');
    slider.type='range';slider.id='dispatch-horizontal-range';slider.min='0';slider.max='0';slider.step='1';slider.value='0';
    slider.setAttribute('aria-label','ตำแหน่งเลื่อนตารางซ้าย–ขวา');
    const holder=()=>document.querySelector('#container-grid-container .ht_master .wtHolder');
    slider.oninput=()=>{const target=holder();if(target){target.scrollLeft=Number(slider.value);workspaceSyncHorizontal();}};
    const move=direction=>{const target=holder();if(target){target.scrollLeft+=direction*Math.max(180,target.clientWidth*.6);workspaceSyncHorizontal();}};
    left.onclick=()=>move(-1);right.onclick=()=>move(1);
    navigation.append(caption,left,slider,right);grid.parentElement.append(navigation);
    if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(workspaceScheduleHorizontal);observer.observe(grid);}
    window.addEventListener('resize',workspaceScheduleHorizontal);
    workspaceScheduleHorizontal();
});
