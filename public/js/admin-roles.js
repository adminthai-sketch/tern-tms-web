window.adminRenderRoleSummary=function(rows){
    let panel=document.getElementById('admin-role-summary');
    if(!panel){
        panel=document.createElement('section');panel.id='admin-role-summary';panel.className='admin-role-summary';panel.setAttribute('aria-label','สรุปกลุ่มสิทธิ์');
        document.getElementById('hot-master-container').parentElement.before(panel);
    }
    panel.hidden=!rows;if(!rows)return;
    const groups=rows.filter(row=>String(row[1]||'').trim());panel.replaceChildren();
    const isAdmin=row=>row[6]===true||String(row[1]).toUpperCase()==='ADMIN';
    for(const [label,count,tone]of [['กลุ่มสิทธิ์ทั้งหมด',groups.length,'blue'],['เข้าแดชบอร์ดได้',groups.filter(row=>isAdmin(row)||(row[7]??row[5])===true).length,'teal'],['กลุ่มผู้ดูแลระบบ',groups.filter(isAdmin).length,'purple']]){
        const card=document.createElement('div');card.className='admin-role-card role-'+tone;
        const caption=document.createElement('span');caption.textContent=label;const total=document.createElement('strong');total.textContent=count;
        card.append(caption,total);panel.append(card);
    }
    const hint=document.createElement('p');hint.className='admin-role-hint';hint.textContent='✓ ติ๊กเพื่ออนุญาตแต่ละเมนู · สีเหลือง = ยังไม่บันทึก · กดบันทึกตารางเมื่อปรับเสร็จ · ผู้ดูแลระบบเข้าถึงได้ทุกเมนู';panel.append(hint);
};
