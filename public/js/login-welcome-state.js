(function (root) {
    'use strict';
    const key = 'tms-login-welcome-v1', maxAge = 120000;
    root.TmsWelcomeState = {
        clear() { try { root.sessionStorage.removeItem(key); } catch {} },
        mark(user) {
            try {
                if (!user?.id) return;
                root.sessionStorage.setItem(key, JSON.stringify({userId: String(user.id), createdAt: Date.now()}));
            } catch {} // Optional decoration must never block login.
        },
        consume(user) {
            try {
                const value = root.sessionStorage.getItem(key);
                root.sessionStorage.removeItem(key);
                if (!value || !user?.id) return false;
                const marker = JSON.parse(value), age = Date.now() - marker.createdAt;
                return marker.userId === String(user.id) && Number.isFinite(age) && age >= 0 && age <= maxAge;
            } catch { return false; }
        }
    };
})(window);
