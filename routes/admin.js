const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const crypto = require('crypto');
const {setSessionCookie,requirePermission} = require('../lib/session');
// Exact routes only: login and Booking customer/rate lookups remain independent.
router.get(['/users','/roles'],requirePermission('admin'));
router.post(['/users','/roles','/customers','/rates'],(req,res,next)=>{
    const operational=req.baseUrl==='/api/master-data'&&['/customers','/rates'].includes(req.path);
    return requirePermission(operational?'master_data':'admin')(req,res,next);
});
router.post(['/trucks','/driver_info','/truck_assignments'],requirePermission('master_data'));

// ==========================================
// 🔑 Login
// ==========================================
router.post('/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const hashedPassword = crypto.createHash('sha256').update(password).digest('hex');
        const result = await pool.query(`
            SELECT u.id, u.username, u.full_name, u.status, r.role_name, r.permissions 
            FROM users u LEFT JOIN roles r ON u.role_id = r.id 
            WHERE u.username = $1 AND u.password_hash = $2
        `, [username, hashedPassword]);

        if (result.rows.length === 0) return res.status(401).json({ success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
        
        const user = result.rows[0];
        if (user.status && user.status !== 'ACTIVE') return res.status(403).json({ success: false, message: 'บัญชีผู้ใช้งานนี้ถูกระงับ' });
        setSessionCookie(req,res,user,hashedPassword);

        res.json({
            success: true,
            user: { id: user.id, username: user.username, fullName: user.full_name, role: user.role_name || 'User', permissions: user.permissions || {} }
        });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
// 👤 Users & Roles
// ==========================================
router.get('/users', async (req, res) => {
    try {
        const usersResult = await pool.query('SELECT u.id, u.username, u.full_name, u.email, r.role_name, u.status FROM users u LEFT JOIN roles r ON u.role_id = r.id ORDER BY u.id ASC');
        const rolesResult = await pool.query('SELECT role_name FROM roles ORDER BY id ASC');
        const data = usersResult.rows.map(u => [u.id, u.username, u.full_name, u.email, u.role_name || '', u.status]);
        res.json({ success: true, data: data, roleList: rolesResult.rows.map(r => r.role_name) });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});



router.get('/roles', async (req, res) => {
    try {
        const result = await pool.query('SELECT id, role_name, permissions FROM roles ORDER BY id ASC');
        const data = result.rows.map(r => {
            const p = r.permissions || {};
            return [r.id, r.role_name, p.monitor || false, p.booking || false, p.dispatch || false, p.billing || false, p.admin || false, p.dashboard??p.billing??false,p.master_data===true,p.line_customers===true];
        });
        res.json({ success: true, data: data });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});



// ==========================================
// 🚚 Fleet (รถ / คนขับ) - โครงสร้างใหม่แบบ Enterprise
// ==========================================
router.get('/trucks', async (req, res) => {
    try {
        const result = await pool.query(`SELECT id, plate_number, vehicle_type, status, brand, model FROM trucks ORDER BY id ASC`);
        res.json({ success: true, data: result.rows.map(r => [r.id, r.plate_number, r.vehicle_type, r.status, r.brand, r.model]) });
    } catch (err) { res.status(503).json({ success: false, message: 'โหลดข้อมูลหลังบ้านไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วลองใหม่' }); }
});



router.get('/driver_info', async (req, res) => {
    try {
        const result = await pool.query('SELECT id, driver_name, nickname, phone_number, status FROM drivers ORDER BY id ASC');
        res.json({ success: true, data: result.rows.map(r => [r.id, r.driver_name, r.nickname, r.phone_number, r.status]) });
    } catch (err) { res.status(503).json({ success: false, message: 'โหลดข้อมูลหลังบ้านไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วลองใหม่' }); }
});



router.get('/truck_assignments', async (req, res) => {
    try {
        const query = `
            SELECT ta.id, t.plate_number, t.vehicle_type, d.driver_name 
            FROM truck_assignments ta JOIN trucks t ON ta.truck_id = t.id LEFT JOIN drivers d ON ta.driver_id = d.id ORDER BY ta.id ASC
        `;
        const result = await pool.query(query);
        const trucks = await pool.query('SELECT plate_number, vehicle_type, status FROM trucks');
        const drivers = await pool.query("SELECT driver_name FROM drivers WHERE status = 'ACTIVE'");
        
        res.json({ 
            success: true, 
            data: result.rows.map(r => [r.id, r.plate_number, r.vehicle_type || '', r.driver_name || '']),
            truckList: trucks.rows.filter(t => t.status === 'ACTIVE').map(t => t.plate_number),
            truckTypes: Object.fromEntries(trucks.rows.map(t => [t.plate_number, t.vehicle_type])),
            driverList: drivers.rows.map(d => d.driver_name)
        });
    } catch (err) { res.status(503).json({ success: false, message:'โหลดข้อมูลรถและพนักงานขับรถไม่สำเร็จ กรุณาลองใหม่' }); }
});
    


// ==========================================
// 🏢 Master Data (ลูกค้า / เรทราคา)
// ==========================================
router.get('/customers', async (req, res) => {
    try {
        const result = await pool.query('SELECT id, customer_no, customer_name, short_name, billing_name, phone_number, address, tax_id, credit_term FROM customers ORDER BY id ASC');
        res.json({ success: true, data: result.rows.map(r => [r.id, r.customer_no, r.customer_name, r.short_name, r.billing_name, r.phone_number, r.address, r.tax_id, r.credit_term]) });
    } catch (err) { res.status(503).json({ success: false, message: 'โหลดข้อมูลหลังบ้านไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วลองใหม่' }); }
});



router.get('/rates', async (req, res) => {
    try {
        const query = `
            SELECT r.id, c.short_name, r.job_name, r.origin, r.destination, r.run_type, r.container_count, r.job_type, 
                   r.trip_fee_6w, r.trip_fee_10w, r.trip_fee_12w, r.trip_fee_cash, 
                   r.trans_fee_6w, r.trans_fee_10w, r.trans_fee_12w, r.trans_fee_cash 
            FROM rates r LEFT JOIN customers c ON r.customer_id = c.id ORDER BY r.id ASC
        `;
        const result = await pool.query(query);
        res.json({ success: true, data: result.rows.map(r => [r.id, r.short_name, r.job_name, r.origin, r.destination, r.run_type, r.container_count, r.job_type, r.trip_fee_6w, r.trip_fee_10w, r.trip_fee_12w, r.trip_fee_cash, r.trans_fee_6w, r.trans_fee_10w, r.trans_fee_12w, r.trans_fee_cash]) });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});



require('../lib/admin-master-writers')(router,pool);
module.exports = router;
