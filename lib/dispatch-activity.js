const {tmsOperationStage} = require('../public/js/modules/booking/operation-status');
const states = new Set(['waiting', 'travelling', 'parked', 'working']);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

function activityPatch(row) {
    const patch = {};
    for (const leg of [1,2,3]) {
        const field = `leg${leg}_activity`;
        if (!own(row, field)) continue;
        const value = row[field] === null || row[field] === '' ? null : row[field];
        if (value !== null && !states.has(value)) throw Object.assign(new Error('สถานะการเดินทางไม่ถูกต้อง'), {status:400});
        patch[field] = value;
    }
    return patch;
}

async function saveDispatchActivity(client, orderId, patch, base = {}) {
    try {
    for (const leg of [1,2,3]) {
        const field = `leg${leg}_activity`;
        if (!own(patch, field)) continue;
        const value = patch[field];
        const prefix = `leg${leg}`;
        await client.query(`INSERT INTO shipment_legs(order_id,step_no,activity_status,plate,driver,appointment,completed,activity_updated_at)
            VALUES($1,$2,$3,$4,$5,$6,$7,timezone('Asia/Bangkok',CURRENT_TIMESTAMP))
            ON CONFLICT(order_id,step_no) DO UPDATE SET activity_status=EXCLUDED.activity_status,activity_updated_at=EXCLUDED.activity_updated_at`,
            [orderId, leg * 2 - 1, value, base[prefix+'_plate']??null,base[prefix+'_driver']??null,base[prefix+'_appointment']??null,base[prefix+'_completed']??null]);
        if (leg > 1 && ['travelling','parked','working'].includes(value)) await client.query(`UPDATE shipment_stops
            SET released_at=timezone('Asia/Bangkok',CURRENT_TIMESTAMP)
            WHERE order_id=$1 AND segment=ANY($2::text[]) AND completed=true AND released_at IS NULL`,
            [orderId, leg === 2 ? ['after_pickup'] : ['after_pickup','after_delivery']]);
    }
    } catch (error) {
        if (error.code === '42703' || error.code === '42P01') throw Object.assign(
            new Error('ยังไม่ได้ติดตั้ง SQL 012-dispatch-activity.sql กรุณารัน migration ก่อนบันทึกสถานะการเดินทาง'), {status:503});
        throw error;
    }
}

function operationalStatus(order) {
    const stage = tmsOperationStage(order);
    if (stage.key === 'completed') return 'รอวางบิล';
    if (stage.key === 'waiting') return 'รอจัดรถ';
    if (stage.key === 'pickup') return 'จัดรถแล้ว';
    return 'กำลังเดินทาง';
}

module.exports = {activityPatch, saveDispatchActivity, operationalStatus};
