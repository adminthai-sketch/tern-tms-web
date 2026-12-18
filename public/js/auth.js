function clearAutofilledSearch(event) {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.type === 'search' && field.matches(':autofill')) {
        field.value = '';
    }
}

document.addEventListener('input', clearAutofilledSearch, true);
document.addEventListener('focus', clearAutofilledSearch, true);

if (!document.getElementById('tms-menu-access-style')) {
    const style = document.createElement('link');
    style.id = 'tms-menu-access-style'; style.rel = 'stylesheet';
    style.href = '/css/menu-access.css?v=20261218';
    document.head.append(style);
}

let tmsAccessNoticeTimer;
function showMenuAccessNotice() {
    document.getElementById('tms-access-notice')?.remove();
    clearTimeout(tmsAccessNoticeTimer);
    const notice = document.createElement('div');
    notice.id = 'tms-access-notice'; notice.className = 'tms-access-notice';
    notice.setAttribute('role', 'alert');
    const message = document.createElement('span');
    message.textContent = 'บัญชีนี้ยังไม่มีสิทธิ์เข้าเมนูนี้ กรุณาติดต่อผู้ดูแลระบบ';
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'ปิดข้อความ');
    close.addEventListener('click', () => notice.remove());
    notice.append(message, close); document.body.append(notice);
    tmsAccessNoticeTimer = setTimeout(() => notice.remove(), 7000);
}

function setMenuAccess(el, allowed) {
    if (!el.tmsOriginalLink) {
        el.tmsOriginalLink = {href: el.getAttribute('href'), title: el.getAttribute('title'),
            role: el.getAttribute('role'), tabindex: el.getAttribute('tabindex')};
        const guard = event => {
            if (el.getAttribute('aria-disabled') !== 'true') return;
            if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
            event.preventDefault(); event.stopImmediatePropagation(); showMenuAccessNotice();
        };
        el.addEventListener('click', guard, true);
        el.addEventListener('keydown', guard, true);
    }
    el.classList.remove('hidden');
    el.style.display = el.classList.contains('flex') ? 'flex' : 'block';
    el.classList.toggle('tms-menu-locked', !allowed);
    if (allowed) {
        for (const [name, value] of Object.entries(el.tmsOriginalLink)) {
            if (value === null) el.removeAttribute(name); else el.setAttribute(name, value);
        }
        el.removeAttribute('aria-disabled'); el.querySelector('.tms-menu-lock')?.remove();
    } else {
        el.removeAttribute('href'); el.setAttribute('aria-disabled', 'true');
        el.setAttribute('role', 'link'); el.setAttribute('tabindex', '0');
        el.title = 'บัญชีนี้ยังไม่มีสิทธิ์เข้าเมนูนี้ กรุณาติดต่อผู้ดูแลระบบ';
        if (!el.querySelector('.tms-menu-lock')) {
            const lock = document.createElement('span'); lock.className = 'tms-menu-lock';
            lock.setAttribute('aria-hidden', 'true'); lock.textContent = '🔒'; el.append(lock);
        }
    }
}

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
    let user;
    try { user = JSON.parse(localStorage.getItem('tms_user') || 'null'); } catch {}
    if (!user?.username) {
        window.location.href = '/login.html';
        return;
    }

    // 2. ดึงข้อมูลสิทธิ์และตำแหน่ง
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
        // Booking staff retain their existing access to the shared dispatch workspace.
        { id: 'menu-dispatch', allowed: p.dispatch || p.booking || isAdmin },
        { id: 'menu-billing', allowed: p.billing || isAdmin }
    ];

    menuConfig.forEach(menu => {
        const el = document.getElementById(menu.id);
        if (el) {
            setMenuAccess(el, !!menu.allowed);
            if(menu.allowed&&menu.id==='menu-monitor'&&p.billing&&!p.monitor&&!isAdmin)el.href='/booking-monitor.html?view=billing';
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
    } else if (currentPath === '/booking-manage.html') {
        isAllowed = p.dispatch || p.booking || isAdmin;
        pageName = 'จัดการตู้และจัดรถ';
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
    window.TmsWelcomeState?.clear();
    localStorage.removeItem('tms_user');
    fetch('/api/logout',{method:'POST'}).finally(()=>{window.location.href='/login.html';});
};
