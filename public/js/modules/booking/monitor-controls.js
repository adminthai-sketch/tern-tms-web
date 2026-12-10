document.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('monitor-controls');
    const button = document.getElementById('monitor-controls-toggle');
    if (!panel || !button) return;
    let storageKey = 'tms.monitor.controls:default';
    let collapsed = false;
    try {
        const user = JSON.parse(localStorage.getItem('tms_user') || '{}');
        storageKey = 'tms.monitor.controls:' + (user.id || user.username || 'default');
        collapsed = localStorage.getItem(storageKey) === 'collapsed';
    } catch { /* View controls still work when storage is unavailable. */ }
    const render = () => {
        panel.hidden = collapsed;
        button.setAttribute('aria-expanded', String(!collapsed));
        button.textContent = collapsed ? '▾ กางแผงด้านบน' : '▴ พับแผงด้านบน';
        button.title = collapsed ? 'แสดงสรุปงานและตัวกรอง' : 'ซ่อนสรุปงานและตัวกรอง เพื่อเพิ่มพื้นที่ตาราง';
    };
    button.addEventListener('click', () => {
        collapsed = !collapsed;
        render();
        try { localStorage.setItem(storageKey, collapsed ? 'collapsed' : 'expanded'); } catch {}
    });
    render();
});
