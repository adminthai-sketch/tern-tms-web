(function () {
    'use strict';
    document.addEventListener('DOMContentLoaded', () => {
        let user;
        try { user = JSON.parse(localStorage.getItem('tms_user') || 'null'); } catch { return; }
        if (!user?.username || !window.TmsWelcomeState?.consume(user)) return;
        const dialog = document.createElement('dialog');
        dialog.id = 'tms-login-welcome'; dialog.className = 'tms-welcome';
        dialog.setAttribute('aria-labelledby', 'tms-welcome-title');
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) dialog.classList.add('tms-welcome-static');
        // All markup is static. The user's name is inserted as plain text below.
        dialog.innerHTML = `
            <div class="tms-welcome-header"><span class="tms-welcome-brand">TERN TMS</span><button type="button" class="tms-welcome-skip" aria-label="ข้ามภาพต้อนรับ ไปเมนูหลัก">ข้าม →</button></div>
            <div class="tms-welcome-copy"><h2 id="tms-welcome-title"></h2><p>พร้อมออกเดินทางไปกับ TERN TMS</p></div>
            <svg class="tms-welcome-scene" viewBox="0 0 960 360" aria-hidden="true" focusable="false">
                <defs>
                    <linearGradient id="tms-sea" x2="0" y2="1"><stop stop-color="#7dd3fc"/><stop offset="1" stop-color="#e0f2fe"/></linearGradient>
                    <linearGradient id="tms-container" x2="0" y2="1"><stop stop-color="#0284c7"/><stop offset="1" stop-color="#0f4c81"/></linearGradient>
                    <pattern id="tms-ribs" width="16" height="70" patternUnits="userSpaceOnUse"><path d="M2 0V70" stroke="#ffffff" stroke-opacity=".14" stroke-width="3"/></pattern>
                </defs>
                <circle cx="750" cy="82" r="33" fill="#e0f2fe"/>
                <g fill="#dbeafe"><rect x="45" y="170" width="150" height="90" rx="5"/><path d="M34 170L120 130L207 170Z"/><rect x="210" y="205" width="95" height="55" rx="4"/></g>
                <path d="M0 261H960" stroke="#cbd5e1" stroke-width="2"/>
                <path d="M0 279H960V360H0Z" fill="url(#tms-sea)"/>
                <path d="M22 333Q60 326 98 333T174 333M414 345Q452 338 490 345T566 345M765 337Q803 330 841 337T917 337" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
                <path d="M0 261H600V283H0Z" fill="#94a3b8"/><path d="M20 269H565" stroke="#f8fafc" stroke-width="3" stroke-dasharray="20 20"/>
                <g fill="#0f4c81"><path d="M840 66H857V272H840Z"/><path d="M294 60H908V76H294Z"/><path d="M848 76L743 256H762L857 92Z"/></g>
                <path d="M303 59L846 16L899 59" fill="none" stroke="#38bdf8" stroke-width="4"/>
                <g><path d="M610 274H936L903 317H649Z" fill="#0f4c81"/><path d="M620 285H927" stroke="#38bdf8" stroke-width="5"/><rect x="852" y="225" width="53" height="49" rx="3" fill="#fff"/><rect x="865" y="210" width="27" height="15" rx="2" fill="#0284c7"/><path d="M862 237H895" stroke="#bae6fd" stroke-width="9"/><text x="763" y="306" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="13" letter-spacing="3">TERN PORT</text></g>
                <g class="tms-intro-truck">
                    <rect x="64" y="235" width="312" height="13" rx="5" fill="#475569"/><rect x="356" y="184" width="80" height="61" rx="10" fill="#0284c7"/>
                    <path d="M390 191H417L430 217H390Z" fill="#bae6fd"/><rect x="365" y="193" width="18" height="24" rx="3" fill="#e0f2fe"/>
                    <rect x="428" y="227" width="17" height="16" rx="3" fill="#0f4c81"/><rect x="435" y="229" width="8" height="5" rx="1" fill="#fef3c7"/>
                    <text x="367" y="232" fill="#fff" font-family="sans-serif" font-size="10" font-weight="bold">TERN</text>
                    <g fill="#1e293b" stroke="#f0f9ff" stroke-width="4"><circle cx="106" cy="250" r="14"/><circle cx="143" cy="250" r="14"/><circle cx="332" cy="250" r="14"/><circle cx="410" cy="250" r="14"/></g>
                    <g fill="#94a3b8"><circle cx="106" cy="250" r="5"/><circle cx="143" cy="250" r="5"/><circle cx="332" cy="250" r="5"/><circle cx="410" cy="250" r="5"/></g>
                </g>
                <g class="tms-intro-hoist"><rect x="209" y="70" width="26" height="13" rx="3" fill="#38bdf8"/><path class="tms-intro-cable" d="M222 76V150" stroke="#475569" stroke-width="3"/></g>
                <g class="tms-intro-load">
                    <path d="M103 158L111 164M341 158L333 164" stroke="#475569" stroke-width="3"/><rect x="98" y="150" width="248" height="9" rx="3" fill="#38bdf8"/>
                    <rect x="92" y="164" width="260" height="70" rx="4" fill="url(#tms-container)"/><rect x="96" y="167" width="252" height="64" fill="url(#tms-ribs)"/>
                    <text x="222" y="207" fill="#fff" text-anchor="middle" font-family="sans-serif" font-size="27" font-weight="bold" letter-spacing="7">TERN</text>
                </g>
            </svg>
            <div class="tms-welcome-footer">ทุกการเดินทาง เชื่อมต่อเป็นหนึ่งเดียว</div><div class="tms-welcome-progress"><span></span></div>`;
        dialog.querySelector('h2').textContent = `ยินดีต้อนรับ คุณ${user.fullName || user.username}`;
        let timer, dismissed = false;
        const dismiss = () => {
            if (dismissed) return;
            dismissed = true; clearTimeout(timer);
            if (dialog.open) dialog.close();
            dialog.remove();
            document.querySelector('main a[href]:not([aria-disabled="true"])')?.focus({preventScroll: true});
        };
        dialog.querySelector('button').addEventListener('click', dismiss);
        dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
        dialog.addEventListener('close', dismiss);
        document.body.append(dialog);
        try {
            dialog.showModal(); dialog.querySelector('button').focus();
            timer = setTimeout(dismiss, 2000);
        } catch { dismiss(); } // Older browsers still reach the menu immediately.
    });
})();
