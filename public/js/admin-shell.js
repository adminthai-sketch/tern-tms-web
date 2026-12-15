(() => {
    const operations=document.body.dataset.masterWorkspace==='operations';
    const pages=operations?{'container-sizes':'/master-container-sizes.html'}:{'report-settings':'/admin-report-settings.html','line-settings':'/admin-line.html'};
    const fleet=[['trucks','ข้อมูลรถ','fa-truck'],['driver_info','พนักงานขับรถ','fa-id-card'],['truck_assignments','จับคู่รถ–คนขับ','fa-link']];
    const masters=[['customers','ลูกค้าและชื่อออกบิล','fa-building'],['rates','เรทราคา','fa-tags'],['container-sizes','ขนาด / ประเภทตู้','fa-box']];
    const dedicated=Object.keys(pages).find(key=>location.pathname===pages[key]);
    document.body.classList.add('admin-shell');
    let nav=document.querySelector('nav');
    if(!nav){nav=document.createElement('nav');const main=document.querySelector('main'),layout=document.createElement('div');layout.className='admin-layout';main.before(layout);layout.append(nav,main);}
    nav.className='admin-navigation';nav.setAttribute('aria-label',operations?'ข้อมูลหลัก / รถและคนขับ':'จัดการข้อมูลหลังบ้าน');
    let tabs;
    if(operations){tabs=document.createElement('div');tabs.className='master-workspace-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','เลือกหมวดข้อมูล');document.querySelector('main').prepend(tabs);}
    function render(){
        const general=location.pathname.includes('container-sizes')||['customers','rates'].includes(location.hash.slice(1));
        const groups=operations?[[general?'ข้อมูลหลัก':'รถและคนขับ',general?masters:fleet]]:[
            ['บัญชีและสิทธิ์',[['users','ผู้ใช้งาน','fa-users'],['roles','กลุ่มสิทธิ์','fa-user-shield']]],
            ['แดชบอร์ดและรายงาน',[['report-settings','เป้าหมายและเงื่อนไขรายงาน','fa-chart-line']]],
            ['เชื่อมต่อ LINE',[['line-settings','เชื่อมต่อ LINE / ตั้งค่า OA','fa-brands fa-line']]]
        ];
        nav.replaceChildren();const heading=document.createElement('h2');heading.textContent=operations?'ข้อมูลหลัก / รถและคนขับ':'จัดการข้อมูลหลังบ้าน';heading.className='admin-nav-title';nav.append(heading);
        const hint=document.createElement('p');hint.textContent=operations?'เลือกแท็บและข้อมูลที่ต้องการจัดการ':'บัญชี รายงาน และการเชื่อมต่อระบบ';hint.className='admin-nav-hint';nav.append(hint);
        if(tabs){tabs.replaceChildren();for(const [label,key,selected]of [['รถและคนขับ','trucks',!general],['ข้อมูลหลัก','customers',general]]){
            const link=document.createElement('a');link.href='/master-data.html#'+key;link.textContent=label;link.setAttribute('role','tab');link.setAttribute('aria-selected',String(selected));
            if(location.pathname==='/master-data.html')link.onclick=event=>{event.preventDefault();switchMasterTab(key);};tabs.append(link);
        }}
        for(const [title,items]of groups){
            const section=document.createElement('section'),label=document.createElement('h3');label.textContent=title;section.append(label);
            for(const [key,text,icon]of items){
                const link=document.createElement('a');link.className='sidebar-item';link.id='menu-'+key;link.href=pages[key]||(operations?'/master-data.html#':'/admin.html#')+key;
                const symbol=document.createElement('i');symbol.className=icon.startsWith('fa-brands ')?icon:'fa-solid '+icon;symbol.setAttribute('aria-hidden','true');
                if(key.startsWith('line-'))link.classList.add('admin-line-link');const name=document.createElement('span');name.textContent=text;link.append(symbol,name);
                const current=dedicated===key||location.hash.slice(1)===key||(location.pathname.includes('container-sizes')&&key==='container-sizes');
                if(current){link.classList.add('is-current');link.setAttribute('aria-current','page');}
                if(!dedicated&&!location.pathname.includes('container-sizes')&&!pages[key])link.onclick=event=>{event.preventDefault();switchMasterTab(key);};section.append(link);
            }nav.append(section);
        }
        const home=document.createElement('a');home.href='/index.html';home.className='admin-home';home.textContent='← กลับหน้าหลัก TMS';nav.append(home);
    }
    document.addEventListener('tms:master-tab-changed',render);render();
})();
