// Shared by Dispatch, Monitor and the API. Planned appointments/crews are not actual progress.
function tmsOperationActualActivity(value) {
    return ['travelling','to_yard','parked','arrived','working','waiting_unload'].includes(value);
}
function tmsOperationDone(order, leg) {
    const yes = value => value === true || value === 'true';
    const actual = ['actual_drop_date', 'actual_load_date', 'actual_return_date'][leg - 1];
    return yes(order['leg' + leg + '_completed']) || !!order[actual];
}

// Derive substeps from recorded facts; never invent earlier event timestamps.
function tmsOperationProgress(order, leg) {
    const completed=tmsOperationDone(order,leg),activity=order[`leg${leg}_activity`];
    const arrived=['arrived','working','waiting_unload'].includes(activity);
    return {
        completed,
        movement:completed||arrived?'done':tmsOperationActualActivity(activity)?'active':'pending',
        arrived:completed||activity==='working'?'done':activity==='arrived'?'active':'pending',
        working:completed?'done':activity==='working'?'active':'pending',
        waiting_unload:completed?'done':['waiting_unload','arrived','working'].includes(activity)?'active':'pending'
    };
}

function tmsOperationLastLeg(order) {
    if (['IMPORT', 'EXPORT'].includes(String(order.mode || '').toUpperCase())) return 3;
    if (order.is_drop_only === true || order.is_drop_only === 'true') return 1;
    return order.mode === 'TRANSFER' || String(order.job_type || '').toUpperCase() === 'DOMESTIC' ? 2 : 3;
}

function tmsOperationContainer(order) {
    return String(order.container_1_no || '').trim() ? 'ได้เบอร์ตู้แล้ว' : 'ยังไม่ได้เบอร์ตู้';
}

function tmsOperationYard(order) {
    const delivered = tmsOperationDone(order, 2), returned = tmsOperationDone(order, 3);
    if (returned) return null;
    const segment = delivered ? 'after_delivery' : 'after_pickup';
    const stops = order.confirmed_stops || order._dynamicStops || [];
    return stops.filter(stop => stop.segment === segment && (stop.completed === true || stop.completed === 'true') && !stop.released_at)
        .sort((a, b) => b.position - a.position || String(b.stop_id).localeCompare(String(a.stop_id)))[0] || null;
}

function tmsOperationStage(order) {
    const isImport = String(order.mode || '').toUpperCase() === 'IMPORT';
    const last = tmsOperationLastLeg(order);
    const done = leg => tmsOperationDone(order, leg);
    const tones = {waiting:'slate', pickup:'blue', ready:'cyan', transit:'sky', parked:'slate', yard:'orange', delivery:'amber', return:'purple', completed:'emerald'};
    const make = (key, label, leg, detail = {}) => {
        const tone = tones[key];
        return {key, bucket:key === 'waiting' ? 'pickup' : key, label, leg, containerLabel:tmsOperationContainer(order),
            badge:`bg-${tone}-100 text-${tone}-700 border-${tone}-200`, ...detail};
    };
    if (done(last)) return make('completed', 'ปิดงาน', last);
    const hasActualFields = [1,2,3].some(n => Object.hasOwn(order, 'leg' + n + '_completed')) ||
        ['actual_drop_date','actual_load_date','actual_return_date'].some(key => Object.hasOwn(order, key));
    if (!hasActualFields && ['ปิดงาน','คืนตู้แล้ว','รอวางบิล'].includes(order.overall_status)) return make('completed', 'ปิดงาน', last);
    const yard = tmsOperationYard(order);
    if (yard) return make('yard', 'ฝาก' + ((done(2) ? !isImport : isImport) ? 'ตู้หนัก' : 'ตู้เปล่า') + 'ที่ลาน ' + (yard.location || 'ยังไม่ระบุชื่อ'),
        yard.segment === 'after_delivery' ? 3 : 2, {stop:yard});
    let leg = done(2) ? 3 : done(1) ? 2 : 1;
    for (let n = leg; n <= last; n++) if (tmsOperationActualActivity(order['leg' + n + '_activity'])) leg = n;
    const activity = order['leg' + leg + '_activity'];
    const target = leg === 1 ? (isImport ? 'ท่าเรือรับตู้หนัก' : 'ลานรับตู้เปล่า') : leg === 2 ? (order.factory || 'โรงงาน') :
        (isImport ? (order.destination || 'ลานคืนตู้เปล่า') : (order.destination || 'ท่าเรือ'));
    if (activity === 'parked') return make('parked', 'จอดพักพร้อมตู้ · รอไป ' + target, leg);
    if (activity === 'to_yard') {
        const segment=leg===3?'after_delivery':'after_pickup';
        const next=[...(order.confirmed_stops||[])].filter(stop=>stop.segment===segment&&!stop.completed).sort((a,b)=>a.position-b.position)[0];
        return make('transit','กำลังเดินทางไปลานฝาก'+(next?.location?' · '+next.location:''),leg);
    }
    if (activity === 'travelling') return make('transit', 'กำลังเดินทางไป ' + target, leg);
    if (leg === 2 && activity === 'arrived') return make('delivery',isImport?'ถึงโรงงาน · รอลงสินค้า':'ถึงโรงงาน · รอบรรจุ',leg);
    if (leg === 3 && ['waiting_unload','arrived','working'].includes(activity)) return make('return',isImport?'รอคืนตู้เปล่าที่ลาน':'รอลงตู้ที่ท่าเรือ',leg);
    if (activity === 'working') return make(leg === 1 ? 'pickup' : 'delivery',
        leg === 1 ? 'กำลังรับตู้' : (isImport ? 'โรงงาน · กำลังลงสินค้า' : 'โรงงาน · กำลังบรรจุ'), leg);
    if (leg === 3) return make('return', isImport ? 'ลงสินค้าเสร็จ · รอคืนตู้เปล่า' : 'บรรจุเสร็จ · รอส่งตู้หนักเข้าท่า', leg);
    if (leg === 2) return make('ready', 'รับตู้แล้ว · รอไปโรงงาน', leg);
    const planned = order.leg1_plate || order.leg1_driver;
    return make(planned ? 'pickup' : 'waiting', planned ? 'รอรับตู้' : 'รอจัดรถรับตู้', leg);
}

function tmsBookingSummary(orders) {
    const unique = [...new Map(orders.map(order => [order.order_id, order])).values()];
    const counts = {pickup:0, ready:0, transit:0, parked:0, yard:0, delivery:0, return:0, completed:0, waiting:0, container:0};
    let containers = 0;
    for (const order of unique) {
        const stage = tmsOperationStage(order);
        counts[stage.bucket]++;
        if (stage.key === 'waiting') counts.waiting++;
        if (!String(order.container_1_no || '').trim() && String(order.job_type || '').toUpperCase() !== 'DOMESTIC') counts.container++;
        if (String(order.job_type || '').toUpperCase() !== 'DOMESTIC') containers += 1 + Number(!!(
            String(order.container_2_no || '').trim() || String(order.seal_2_no || '').trim() || Number(order.tare_2) > 0 || Number(order.max_gross_2) > 0));
    }
    return {total:unique.length, containers, counts};
}

if (typeof module !== 'undefined' && module.exports) module.exports = {tmsOperationStage, tmsOperationDone, tmsOperationProgress, tmsOperationLastLeg, tmsOperationYard, tmsBookingSummary,tmsOperationActualActivity,tmsOperationContainer};
