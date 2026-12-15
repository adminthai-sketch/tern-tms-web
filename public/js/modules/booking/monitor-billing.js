(function(root){
    const state={rows:[],status:'',error:false};
    function access(){
        let user={};try{user=JSON.parse(localStorage.getItem('tms_user')||'{}');}catch{}
        const p=user.permissions||{},admin=String(user.role||'').toUpperCase()==='ADMIN'||p.admin===true;
        return {monitor:admin||p.monitor===true,billing:admin||p.billing===true};
    }
    const el=id=>document.getElementById(id);
    function setup(){
        const rights=access();
        ['btn-scope-active','btn-scope-all','monitor-kpis'].forEach(id=>{el(id).hidden=!rights.monitor;});
        return rights;
    }
    function view(scope){
        if(scope==='billing')el('filter-status-text').classList.add('hidden');
        el('monitor-operational-table').hidden=scope==='billing';
        el('monitor-billing-panel').hidden=scope!=='billing';
        el('monitor-kpis').hidden=scope==='billing'||!access().monitor;
        for(const name of ['active','all','billing']){
            const button=el('btn-scope-'+name),selected=name===scope;
            button.className='px-2.5 py-1 rounded-md transition-all '+(selected?'bg-blue-600 text-white shadow-sm':'text-slate-600 hover:text-slate-900');
            button.setAttribute('aria-pressed',String(selected));
        }
    }
    async function load(month,isCurrent){
        state.rows=[];state.status='กำลังโหลดงานปิดแล้ว...';state.error=false;render();
        try{
            const [year,m]=month.split('-');
            const result=await tmsAuthenticatedRequest('/api/monitor/closed-bookings?'+new URLSearchParams({year,month:m}));
            if(!isCurrent())return;
            state.rows=result.data;state.status='';
        }catch(error){if(!isCurrent())return;state.error=true;state.status=error.message;}
        render();
    }
    function filtered(){
        const date=el('filter-run-date').value,mode=el('filter-mode').value,
            customer=el('filter-customer').value.trim().toLowerCase(),search=el('filter-search').value.trim().toLowerCase();
        return state.rows.filter(b=>(!date||b.run_date===date)&&(!mode||b.mode===mode)&&
            (!customer||b.customer_name.toLowerCase().includes(customer))&&(!search||
            [b.booking_no,b.job_name,...b.orders.flatMap(o=>[o.order_id,...o.container_numbers])].join(' ').toLowerCase().includes(search)));
    }
    function cell(row,text,classes=''){
        const td=document.createElement('td');td.className='px-3 py-3 text-sm '+classes;td.textContent=text;row.append(td);return td;
    }
    function render(){
        const body=el('monitor-billing-body');body.replaceChildren();
        const rows=filtered(),rights=access();
        el('monitor-billing-summary').textContent=state.status||(rows.length+' Booking · ปิดแล้ว '+rows.reduce((s,b)=>s+b.completed,0)+' เที่ยว · รอออก IV '+rows.reduce((s,b)=>s+b.pending,0)+' เที่ยว');
        el('monitor-billing-summary').classList.toggle('text-red-700',state.error);
        if(!rows.length){const tr=document.createElement('tr');const td=cell(tr,state.status||'ไม่พบงานปิดแล้วตามตัวกรอง','text-center text-slate-500');td.colSpan=8;body.append(tr);return;}
        for(const b of rows){
            const tr=document.createElement('tr');tr.className='odd:bg-white even:bg-emerald-50/60';
            const booking=cell(tr,b.booking_no,'font-bold text-blue-900');
            const mode=document.createElement('small');mode.className='block text-slate-500 font-normal';mode.textContent=b.mode;booking.append(mode);
            cell(tr,b.run_date.split('-').reverse().join('/')+(b.carryover?' · ยกมา':''),'whitespace-nowrap');
            cell(tr,b.customer_name);cell(tr,b.job_name);
            cell(tr,b.completed+' / '+b.total,'text-center font-bold text-emerald-700');
            cell(tr,b.pending+' เที่ยว','text-center font-bold text-amber-700');
            cell(tr,'มี IV '+b.billed+' / '+b.total,'text-center');
            const action=cell(tr,'','whitespace-nowrap');
            if(rights.billing){
                const link=document.createElement('a');link.href='/billing-detail.html?'+new URLSearchParams({booking:b.booking_no,month:b.run_date.slice(0,7)});
                link.className='inline-block rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-medium px-3 py-2';link.textContent='ไปวางบิล →';action.append(link);
            }else action.textContent='เฉพาะผู้มีสิทธิ์วางบิล';
            body.append(tr);
        }
    }
    root.TmsMonitorBilling={access,setup,view,load,render};
})(window);
