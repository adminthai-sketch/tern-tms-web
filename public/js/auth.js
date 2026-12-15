function clearAutofilledSearch(event) {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.type === 'search' && field.matches(':autofill')) {
        field.value = '';
    }
}

document.addEventListener('input', clearAutofilledSearch, true);
document.addEventListener('focus', clearAutofilledSearch, true);

// Shared typography for authenticated screens, including third-party table widgets.
if (!document.getElementById('tms-prompt-font')) {
    const font = document.createElement('link');
    font.id = 'tms-prompt-font'; font.rel = 'stylesheet';
    font.href = '/css/tms-typography.css?v=20261123b';
    document.head.append(font);
}
// public/js/auth.js
document.addEventListener('DOMContentLoaded', () => {
    // 1. ตรวจสอบการล็อกอิน (ถ้ายังไม่ล็อกอิน เตะกลับไปหน้า login)
    const savedUser = localStorage.getItem('tms_user');
    if (!savedUser) {
        window.location.href = '/login.html';
        return;
    }

    // 2. ดึงข้อมูลสิทธิ์และตำแหน่ง
    const user = JSON.parse(savedUser);
    const p = user.permissions || {};
    const roleUpper = (user.role || '').toUpperCase();
    const isAdmin = p.admin || roleUpper === 'ADMIN';

    // 3. แสดงชื่อและตำแหน่งบน Header ของทุกหน้าที่มีการเรียกใช้
    const nameEl = document.getElementById('user-fullname');
    if (nameEl) nameEl.innerText = user.fullName || user.username;
    
    const roleBadgeEl = document.getElementById('user-role-badge');
    if (roleBadgeEl) roleBadgeEl.innerText = roleUpper;

    // 4. จัดการเปิด/ปิดเมนู Sidebar (ถ้าหน้านั้นมีเมนูเหล่านี้อยู่)
    const menuConfig = [
        { id: 'menu-dashboard', allowed: (p.dashboard??p.billing) || isAdmin },
        { id: 'menu-admin', allowed: isAdmin },
        { id: 'menu-master-data', allowed: p.master_data || isAdmin },
        { id: 'menu-line-customers', allowed: p.line_customers || isAdmin },
        { id: 'menu-monitor', allowed: p.monitor || p.billing || isAdmin },
        { id: 'menu-booking', allowed: p.booking || isAdmin },
        { id: 'menu-dispatch', allowed: p.dispatch || isAdmin },
        { id: 'menu-billing', allowed: p.billing || isAdmin }
    ];

    menuConfig.forEach(menu => {
        const el = document.getElementById(menu.id);
        if (el) {
            if (menu.allowed) {
                el.classList.remove('hidden');
                if(menu.id==='menu-monitor'&&p.billing&&!p.monitor&&!isAdmin)el.href='/booking-monitor.html?view=billing';
                // ให้แสดงผลตามโครงสร้างเดิม (เช่น flex)
                el.style.display = el.classList.contains('flex') ? 'flex' : 'block';
            } else {
                el.classList.add('hidden');
                el.style.display = 'none';
            }
        }
    });

    // 5. 🛡️ เช็คสิทธิ์การเข้าใช้งาน "หน้าปัจจุบัน" (ป้องกันการแอบพิมพ์ URL เข้ามา)
    const currentPath = window.location.pathname.toLowerCase();
    let isAllowed = true;
    let pageName = "";

    if (currentPath === '/dashboard.html') {
        isAllowed=(p.dashboard??p.billing)||isAdmin;
        pageName='แดชบอร์ด';
    } else if (currentPath==='/master-data.html'||currentPath==='/master-container-sizes.html') {
        isAllowed=p.master_data||isAdmin;pageName='ข้อมูลหลัก / รถและคนขับ';
    } else if (currentPath==='/line-customers.html') {
        isAllowed=p.line_customers||isAdmin;pageName='จับคู่ลูกค้า LINE';
    } else if (currentPath.includes('/admin')) {
        isAllowed = isAdmin;
        pageName = "จัดการข้อมูลหลังบ้าน";
    } else if (currentPath === '/line-share.html') {
        isAllowed=p.dispatch||p.monitor||p.billing||isAdmin;
        pageName='ส่งสรุปให้ลูกค้า';
    } else if (currentPath === '/booking-monitor.html' || currentPath.includes('/monitor')) {
        isAllowed = p.monitor || p.billing || isAdmin;
        pageName = 'มอนิเตอร์';
    } else if (currentPath.includes('/booking')) {
        isAllowed = p.booking || isAdmin;
        pageName = "สร้างบุคกิ้ง";
    } else if (currentPath.includes('/dispatch')) {
        isAllowed = p.dispatch || isAdmin;
        pageName = "จัดรถ (Dispatch)";
    } else if (currentPath.includes('/billing') || currentPath.includes('/print-invoice')) {
        // 🌟 เพิ่ม /print-invoice ตรงนี้แล้วครับ! 🌟
        isAllowed = p.billing || isAdmin;
        pageName = "ระบบบัญชี (Billing)";
    }

    if (!isAllowed) {
        alert(`⛔ คุณไม่มีสิทธิ์เข้าถึงหน้า ${pageName}`);
        window.location.href = '/index.html'; // ดีดกลับไปหน้าแรก
        return;
    }
});

// 6. ฟังก์ชัน Global สำหรับกดปุ่ม Logout ออกจากระบบ
window.logout = function() {
    localStorage.removeItem('tms_user');
    fetch('/api/logout',{method:'POST'}).finally(()=>{window.location.href='/login.html';});
};
