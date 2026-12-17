const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function routesFor(file, pool) {
    const routes = {};
    const router = {};
    for (const method of ['get', 'post', 'put', 'delete']) {
        router[method] = (url, handler) => { routes[method + ' ' + url] = handler; };
    }
    const context = {
        module: { exports: {} }, console: { error() {} },
        require(name) {
            if (name === 'express') return { Router: () => router };
            if (name === '../config/db') return pool;
            if (name === '../lib/handoffs') return require('../lib/handoffs');
            if (name === '../lib/session') return {readSession:()=>null};
            if (name === '../lib/shipment-leg-writes') return require('../lib/shipment-leg-writes');
            if (name === '../lib/dispatch-activity') return require('../lib/dispatch-activity');
            if (name === '../lib/import-schedule') return require('../lib/import-schedule');
            throw new Error('Unexpected dependency: ' + name);
        }
    };
    vm.runInNewContext(read(file), context, { filename: file });
    return routes;
}

async function request(handler, body = {}, params = { id: '1' }, query = {}) {
    const response = {
        code: 200,
        status(code) { this.code = code; return this; },
        json(data) { this.data = data; return this; },
        setHeader() {}
    };
    await handler({ body, params, query }, response);
    return response;
}

function database(containerCount = 3) {
    let state = {
        bookings: [{ id: 1, booking_no: 'BK-OLD', run_date: '2026-10-31', mode: 'EXPORT', container_count: containerCount, trip_fee: 100, trans_fee: 200 }],
        shipments: [1, 2, 3].map(n => ({ order_id: 'ORD-261031-00' + n, booking_no: 'BK-OLD' })),
        containers: [],
        financials: [1, 2, 3].map(n => ({ order_id: 'ORD-261031-00' + n, trip_fee: 100, trans_fee: 200 }))
    };
    let snapshot;
    const queries = [];
    const query = async (raw, values = []) => {
        const sql = raw.replace(/\s+/g, ' ').trim();
        queries.push(sql);
        const result = rows => ({ rows, rowCount: rows.length });
        if (sql === 'BEGIN') { snapshot = structuredClone(state); return result([]); }
        if (sql === 'ROLLBACK') { state = snapshot; return result([]); }
        if (sql === 'COMMIT' || sql.startsWith('SELECT pg_advisory')) return result([]);
        if (sql.startsWith('SELECT * FROM bookings')) {
            return result(state.bookings.filter(b => sql.includes('WHERE id =') ? String(b.id) === String(values[0]) : b.booking_no === values[0]));
        }
        if (sql.startsWith('SELECT id FROM bookings')) return result(state.bookings.filter(b => b.booking_no === values[0]));
        if (sql.startsWith('SELECT id FROM customers')) return result([{ id: 7 }]);
        if (sql.startsWith('SELECT order_id FROM shipment_operations WHERE booking_no')) {
            return result(state.shipments.filter(s => s.booking_no === values[0]));
        }
        if (sql.startsWith('SELECT order_id FROM shipment_operations WHERE order_id LIKE')) {
            const matches = state.shipments.filter(s => s.order_id.startsWith(values[0].slice(0, -1))).sort((a, b) => b.order_id.localeCompare(a.order_id));
            return result(matches.slice(0, 1));
        }
        if (sql.startsWith('SELECT s.*')) return result(state.shipments);
        if (sql.startsWith('INSERT INTO bookings')) {
            let booking = state.bookings.find(b => b.booking_no === values[0]);
            if (!booking) {
                booking = { id: state.bookings.length + 1, booking_no: values[0] };
                state.bookings.push(booking);
            }
            Object.assign(booking, { mode: values[1], run_date: values[2], job_name: values[3], container_count: values[5] });
            if (values[23]) booking.trip_fee = values[20];
            if (values[24]) booking.trans_fee = values[21];
            if (values[25]) booking.demurrage = values[15];
            return result([booking]);
        }
        if (sql.startsWith('UPDATE bookings SET container_count = container_count + 1')) {
            state.bookings.find(b => b.booking_no === values[0]).container_count++;
            return result([]);
        }
        if (sql.startsWith('UPDATE bookings SET')) {
            const booking = state.bookings.find(b => b.id === values[values.length - 1]);
            for (const match of sql.matchAll(/(\w+) = \$(\d+)/g)) {
                if (match[1] !== 'id') booking[match[1]] = match[1] === 'container_list' ? JSON.parse(values[Number(match[2]) - 1]) : values[Number(match[2]) - 1];
            }
            return result([booking]);
        }
        if (sql.startsWith('INSERT INTO shipment_operations')) {
            state.shipments.push({ order_id: values[0], booking_no: values[1], order_container_size: values[2] });
            return result([]);
        }
        if (sql.startsWith('INSERT INTO financials')) {
            state.financials.push({ order_id: values[0], trip_fee: values[1], trans_fee: values[2] });
            return result([]);
        }
        if (sql.startsWith('UPDATE shipment_operations')) return result([]);
        if (sql.startsWith('INSERT INTO shipment_containers')) {
            const [orderId, position] = values;
            let container = state.containers.find(c => c.order_id === orderId && c.position === position);
            if (!container) {
                container = { order_id: orderId, position };
                state.containers.push(container);
            }
            ['container_no', 'seal_no', 'tare', 'max_gross'].forEach((field, index) => {
                if (values[6 + index]) container[field] = values[2 + index];
            });
            return result([container]);
        }
        if (sql.startsWith('UPDATE financials')) {
            const row = state.financials.find(f => f.order_id === values[8]);
            const fields = ['trip_fee', 'trans_fee', 'port_pass_fee', 'shore_fee', 'lift_fee', 'deposit_fee', 'advance_fee', 'other_expense'];
            fields.forEach((field, i) => { if (values[i + 9]) row[field] = values[i]; });
            return result([row]);
        }
        throw new Error('Unexpected SQL in mock: ' + sql);
    };
    return {
        query, connect: async () => ({ query, release() {} }), queries,
        state: () => structuredClone(state)
    };
}

test('additional revenue validates amounts and saves only against a matching unbilled Order', async () => {
    const calls = [];
    let rowCount = 1;
    const handler = routesFor('routes/billing.js', { async query(sql, values) {
        calls.push({ sql, values });
        return { rowCount };
    } })['put /additional-revenue'];
    const body = { booking_no: 'BK-A', order_id: 'ORD-1', items: [{ type: ' OT ', amount: 500.25 }, { type: 'ค่ารอ', amount: 300 }] };
    assert.equal((await request(handler, { ...body, items: [{ type: 'OT', amount: 5.123 }] })).code, 400);
    assert.equal(calls.length, 0);
    assert.equal((await request(handler, body)).data.success, true);
    assert.match(calls[0].sql, /s.booking_no = \$3/);
    assert.match(calls[0].sql, /f.iv_no/);
    assert.match(calls[0].sql, /f.ar_no/);
    assert.deepEqual(JSON.parse(calls[0].values[0]), [{ type: 'OT', amount: 500.25, note: '' }, { type: 'ค่ารอ', amount: 300, note: '' }]);
    rowCount = 0;
    assert.equal((await request(handler, body)).code, 409);
});

test('dispatch patch preserves omitted fields and computes status from the actual endpoint', async () => {
    for (const [order, input, expected] of [
        [{ mode: 'EXPORT', leg2_completed: true }, { actual_load_date: '2026-11-18 10:00' }, 'กำลังเดินทาง'],
        [{ mode: 'EXPORT' }, { actual_return_date: '2026-11-18 10:00' }, 'รอวางบิล'],
        [{ mode: 'TRANSFER' }, { actual_load_date: '2026-11-18 10:00' }, 'รอวางบิล'],
        [{ mode: 'IMPORT', job_type: 'Domestic' }, { actual_load_date: '2026-11-18 10:00' }, 'กำลังเดินทาง'],
        [{ mode: 'EXPORT', is_drop_only: true }, { actual_drop_date: '2026-11-18 10:00' }, 'กำลังเดินทาง']
    ]) {
        const calls = [];
        const client = { release() {}, async query(sql, params) {
            calls.push({ sql, params });
            return { rows: sql.includes('FOR UPDATE OF s') ? [{ ...order, leg1_plate: 'ABC', drop1_location: 'Yard' }] : [] };
        } };
        const handler = routesFor('routes/bookings.js', { connect: async () => client })['post /shipments'];
        const result = await request(handler, { dispatch_patch: true, data: [{ order_id: 'ORD-001', leg1_driver: 'New driver', ...input, overall_status: 'ignored' }] });
        assert.equal(result.data.overall_status, expected);
        const update = calls.find(call => call.sql.startsWith('UPDATE shipment_operations'));
        assert.doesNotMatch(update.sql, /leg1_plate|drop1_location|pop_no/);
        assert.equal(update.params.at(-1), 'ORD-001');
        assert.equal(calls.at(-1).sql, 'COMMIT');
    }
});

test('dispatch and Monitor GET is read-only even when counts do not match', async () => {
    const db = database(8);
    const routes = routesFor('routes/bookings.js', db);
    const before = db.state();
    for (let i = 0; i < 2; i++) {
        const response = await request(routes['get /shipments'], {}, {}, { year: '2026', month: '10' });
        assert.equal(response.data.success, true);
    }
    assert.deepEqual(db.state(), before);
    assert.ok(db.queries.every(sql => sql.startsWith('SELECT s.*')));
    const monitor = read('public/booking-monitor.html');
    assert.match(monitor, /const apiUrl = `\/api\/shipments\?/);
    assert.match(monitor, /fetch\(apiUrl/);
});

test('PUT without count preserves Orders, financials, count and omitted prices', async () => {
    const db = database();
    const response = await request(routesFor('routes/bookings.js', db)['put /bookings/:id'], { job_name: 'Updated' });
    assert.equal(response.code, 200);
    assert.equal(db.state().bookings[0].container_count, 3);
    assert.equal(db.state().bookings[0].trip_fee, 100);
    assert.equal(db.state().shipments.length, 3);
    assert.equal(db.state().financials.length, 3);
    assert.ok(!db.queries.some(sql => sql.includes('INSERT INTO shipment_operations')));
});

test('PUT and POST upsert refuse reduction and roll back every field', async () => {
    for (const endpoint of ['put /bookings/:id', 'post /bookings/header']) {
        const db = database();
        const before = db.state();
        const response = await request(routesFor('routes/bookings.js', db)[endpoint], {
            booking_no: 'BK-OLD', mode: 'EXPORT', run_date: '2026-10-31', container_count: 2, trip_fee: 999
        });
        assert.equal(response.code, 409);
        assert.deepEqual(db.state(), before);
        assert.ok(db.queries.includes('ROLLBACK'));
        assert.ok(!db.queries.some(sql => sql.startsWith('DELETE')));
    }
});

test('sync rejects a target below existing Orders and rolls back header updates', async () => {
    const db = database();
    const before = db.state();
    // Simulate a legacy inconsistency without touching real data.
    const originalQuery = db.query;
    db.connect = async () => ({ release() {}, query: async (sql, values) => {
        const result = await originalQuery(sql, values);
        if (sql.startsWith('SELECT order_id FROM shipment_operations WHERE booking_no')) result.rows.push({ order_id: 'ORD-EXTRA' });
        return result;
    } });
    const response = await request(routesFor('routes/bookings.js', db)['put /bookings/:id'], { container_count: 3, trip_fee: 999 });
    assert.equal(response.code, 409);
    assert.deepEqual(db.state(), before);
});

test('create Booking and increase count create matching Order and finance rows', async () => {
    const db = database();
    const routes = routesFor('routes/bookings.js', db);
    let response = await request(routes['post /bookings/header'], {
        booking_no: 'BK-NEW', mode: 'EXPORT', run_date: '2026-11-04', container_count: 2, trip_fee: 500, trans_fee: 700
    });
    assert.equal(response.code, 200);
    assert.equal(db.state().shipments.filter(s => s.booking_no === 'BK-NEW').length, 2);
    assert.equal(db.state().financials.filter(f => f.trip_fee === 500).length, 2);
    response = await request(routes['put /bookings/:id'], { container_count: 3 }, { id: '2' });
    assert.equal(response.code, 200);
    assert.equal(db.state().shipments.filter(s => s.booking_no === 'BK-NEW').length, 3);
});

test('add Order through dispatch save still works and omitted prices stay unchanged', async () => {
    const db = database();
    const routes = routesFor('routes/bookings.js', db);
    let response = await request(routes['post /shipments'], { data: [{ order_id: 'ORD-ADD-1', booking_no: 'BK-OLD', trip_fee: 50, trans_fee: 60 }] });
    assert.equal(response.code, 200);
    assert.equal(db.state().bookings[0].container_count, 4);
    assert.equal(db.state().shipments.length, 4);
    response = await request(routes['post /shipments'], { data: [{ order_id: 'ORD-261031-001', container_1_no: 'TEST' }] });
    assert.equal(response.code, 200);
    assert.equal(db.state().financials[0].trip_fee, 100);
});

test('dispatch stores separate container details and preserves omitted values', async () => {
    const db = database();
    const save = routesFor('routes/bookings.js', db)['post /shipments'];
    const order_id = 'ORD-261031-001';
    const response = await request(save, { data: [{
        order_id, container_1_no: 'FIRST', seal_1_no: 'SEAL-A', tare_1: 0,
        container_2_no: 'SECOND', seal_2_no: 'SEAL-B', tare_2: 2300
    }] });
    assert.equal(response.code, 200);
    assert.equal((await request(save, { data: [{ order_id, seal_2_no: null }] })).code, 200);
    assert.deepEqual(db.state().containers, [
        { order_id, position: 1, container_no: 'FIRST', seal_no: 'SEAL-A', tare: 0 },
        { order_id, position: 2, container_no: 'SECOND', seal_no: null, tare: 2300 }
    ]);
});

test('price zero, null and omission are distinct for Booking and dispatch', async () => {
    const db = database();
    const routes = routesFor('routes/bookings.js', db);
    let response = await request(routes['put /bookings/:id'], { trip_fee: 0, trans_fee: null });
    assert.equal(response.code, 200);
    assert.equal(db.state().bookings[0].trip_fee, 0);
    assert.equal(db.state().bookings[0].trans_fee, null);
    await request(routes['put /bookings/:id'], { job_name: 'Retained' });
    assert.equal(db.state().bookings[0].trip_fee, 0);
    response = await request(routes['post /shipments'], { data: [{ order_id: 'ORD-261031-001', trip_fee: 0, trans_fee: null }] });
    assert.equal(response.code, 200);
    assert.equal(db.state().financials[0].trip_fee, 0);
    assert.equal(db.state().financials[0].trans_fee, null);
});

function frontend(file, elements = {}) {
    const alerts = [];
    const context = {
        console: { error() {} }, URLSearchParams,
        window: { addEventListener() {}, location: { search: '' } },
        document: {
            getElementById: id => elements[id] || null,
            querySelectorAll: () => []
        },
        alert: message => alerts.push(message),
        localStorage: { getItem: () => null },
        fetch: async () => { throw new Error('Unmocked fetch'); }
    };
    Object.assign(context, context.window);
    context.window = context;
    vm.createContext(context);
    if (file.includes('/billing/')) vm.runInContext(read('public/js/modules/billing/grid-support.js'), context);
    vm.runInContext(read(file), context, { filename: file });
    return { context, alerts, run: code => vm.runInContext(code, context) };
}

test('unbilled lookup uses selected Booking customer and preserves textual Order IDs', async () => {
    const elements = {
        'select-booking-no': { value: 'BK-B' },
        'modal-filter-booking': { value: '' }, 'modal-filter-date': { value: '' },
        'unbilled-modal': { classList: { remove() {}, add() {} } },
        'unbilled-tbody': { innerHTML: '' }
    };
    const page = frontend('public/js/modules/billing/detail.js', elements);
    page.run("allRawShipments = [{ booking_no: 'BK-A', customer_id: 1 }, { booking_no: 'BK-B', customer_id: 2 }]; filterUnbilledTable = () => {}; calculateDetailSummary = () => {};");
    let url;
    page.context.fetch = async value => {
        url = value;
        return { ok: true, json: async () => ({ success: true, data: [
            { order_id: 'ORD-NEW', customer_id: 2 }, { order_id: 'ORD-WRONG', customer_id: 1 }
        ] }) };
    };
    page.run('hotDetailInstance = { getSourceData: () => [], loadData: data => { window.loaded = data; } };');
    await page.context.window.openUnbilledModal();
    assert.match(url, /customer_id=2/);
    page.context.document.querySelectorAll = () => [{ value: 'ORD-NEW' }, { value: 'ORD-WRONG' }];
    page.context.window.closeUnbilledModal = () => {};
    page.context.window.appendSelectedUnbilled();
    assert.equal(page.context.window.loaded.length, 1);
    assert.equal(page.context.window.loaded[0].order_id, 'ORD-NEW');
});

test('IV save never reports success on HTTP error, application failure or partial save', async () => {
    for (const failure of ['http', 'application', 'partial', 'network']) {
        const elements = Object.fromEntries(['input-billing-status', 'input-billing-date', 'input-payment-date', 'input-receipt-no'].map(id => [id, { value: '' }]));
        const page = frontend('public/js/modules/billing/iv-detail.js', elements);
        page.run("hotIvDetailInstance = { getSourceData: () => [{order_id:'ORD-1'}] }; currentIvNo='IV-1';");
        let calls = 0;
        page.context.fetch = async () => {
            calls++;
            if (failure === 'network') throw new Error('Disconnected');
            return { ok: failure !== 'http', json: async () => ({ success: failure === 'http' || (failure === 'partial' && calls === 1), message: 'Failed' }) };
        };
        await page.context.window.saveAllIvDetails();
        assert.ok(!page.alerts.some(message => message.startsWith('✅')));
        assert.equal(calls, failure === 'partial' ? 2 : 1);
        if (failure === 'partial') assert.ok(page.alerts.some(message => message.includes('บันทึกรายการแล้ว')));
    }
});

test('container size route and SQL match mounted routes and supplied schema', () => {
    const sql = [];
    routesFor('routes/billing.js', { query: async query => { sql.push(query); return { rows: [] }; } });
    assert.ok(!read('routes/billing.js').includes('s.container_size'));
    for (const file of ['public/booking.html', 'public/booking-list.html', 'public/js/modules/booking/list.js', 'public/js/modules/booking/manage.js']) {
        assert.ok(!read(file).includes('/api/bookings/container-sizes'));
    }
    assert.match(read('server.js'), /app.use\('\/api', bookingRoutes\)/);
    assert.match(read('routes/bookings.js'), /router.get\('\/container-sizes'/);
});

test('missing DATABASE_URL fails before connecting and contains no credentials', () => {
    let connected = false;
    const context = {
        process: { env: {} }, module: { exports: {} },
        require: name => name === 'pg' ? { Pool: function() { connected = true; } } : { config() {} }
    };
    assert.throws(() => vm.runInNewContext(read('config/db.js'), context), /DATABASE_URL is required/);
    assert.equal(connected, false);
    assert.ok(!/postgres(?:ql)?:\/\//.test(read('config/db.js')));
});

test('Billing price bindings distinguish omitted, null and zero and INSERT has matching parameters', async () => {
    for (const input of [{}, { trip_fee: null }, { trip_fee: 0 }]) {
        const writes = [];
        const query = async (sql, values = []) => {
            if (/UPDATE financials|INSERT INTO financials/.test(sql)) {
                const highestParameter = Math.max(...Array.from(sql.matchAll(/\$(\d+)/g), match => Number(match[1])));
                assert.equal(highestParameter, values.length);
                writes.push({ sql, values });
            }
            return { rows: [], rowCount: 0 };
        };
        const pool = { connect: async () => ({ query, release() {} }) };
        const handler = routesFor('routes/billing.js', pool)['post /shipments'];
        const response = await request(handler, { data: [{ order_id: 'ORD-TEST', ...input }] });
        assert.equal(response.code, 200);
        assert.equal(writes.length, 2);
        assert.equal(writes[0].values[13], Object.hasOwn(input, 'trip_fee'));
        assert.equal(writes[0].values[6], input.trip_fee === 0 ? 0 : null);
        assert.ok(writes[0].values.slice(14).every(flag => flag === false));
        assert.match(writes[0].sql, /CASE WHEN \$14 THEN \$7 ELSE trip_fee END/);
    }
});

test('POST upsert preserves missing count and prices, and rejects invalid counts', async () => {
    const db = database();
    const handler = routesFor('routes/bookings.js', db)['post /bookings/header'];
    const response = await request(handler, { booking_no: 'BK-OLD', mode: 'EXPORT', run_date: '2026-10-31' });
    assert.equal(response.code, 200);
    assert.equal(db.state().bookings[0].container_count, 3);
    assert.equal(db.state().bookings[0].trip_fee, 100);
    for (const count of [null, '', 0, -1, 1.5, '2oops']) {
        const before = db.state();
        const rejected = await request(handler, { booking_no: 'BK-OLD', mode: 'EXPORT', run_date: '2026-10-31', container_count: count });
        assert.equal(rejected.code, 400);
        assert.deepEqual(db.state(), before);
    }
});

test('Booking form reports save failure and never writes Master Rates', async () => {
    const html = read('public/booking.html');
    const scripts = Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g), match => match[1]);
    const values = {
        pMode: 'EXPORT', runDate: '2026-11-04', pCustomer: 'Customer', rowCount: '1',
        containerSize: '20', jobNameInput: 'New job', pJobType: 'CONTAINER', pPriceType: '6W',
        pTripFee: '100', pTransFee: '200', pOrigin: 'A', pDest: 'B'
    };
    const alerts = [];
    let calls = 0;
    const context = {
        window: { addEventListener() {}, location: { search: '' } },
        phaseBookingPayload: value => value,
        document: { getElementById: id => ({ value: values[id] || '' }) },
        confirm: () => true, alert: message => alerts.push(message),
        fetch: async () => { calls++; return { ok: false, json: async () => ({ success: false }) }; },
        console: { error() {} }, URLSearchParams, tailwind: {}
    };
    vm.createContext(context);
    scripts.forEach(script => vm.runInContext(script, context));
    await context.submitBookingForm({});
    assert.equal(calls, 1);
    assert.ok(alerts.some(message => message.includes('เกิดข้อผิดพลาด')));
    assert.ok(!html.includes("fetch('/api/rates/single'"));
    assert.ok(!alerts.some(message => message.startsWith('✅')));
});

test('changed JavaScript and HTML inline scripts parse without connecting to a database', () => {
    const files = ['server.js', 'config/db.js', 'routes/bookings.js', 'routes/billing.js', 'public/js/booking-phase1.js',
        'public/js/modules/billing/detail.js', 'public/js/modules/billing/iv-detail.js', 'public/js/modules/billing/iv.js',
        'public/js/modules/booking/list.js', 'public/js/modules/booking/manage.js',
        'public/js/modules/booking/bulk.js', 'public/js/modules/booking/form.js', 'public/js/modules/booking/grid.js', 'public/js/password.js'];
    files.forEach(file => new vm.Script(read(file), { filename: file }));
    for (const file of ['public/booking.html', 'public/booking-list.html', 'public/admin.html', 'public/print-invoice.html']) {
        for (const script of read(file).matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
            new vm.Script(script[1], { filename: file });
        }
    }
});

test('creating a Booking rolls back header and Orders when finance insertion fails', async () => {
    const db = database();
    const before = db.state();
    const originalQuery = db.query;
    db.connect = async () => ({ release() {}, query: async (sql, values) => {
        if (sql.includes('INSERT INTO financials')) throw new Error('Simulated finance write failure');
        return originalQuery(sql, values);
    } });
    const handler = routesFor('routes/bookings.js', db)['post /bookings/header'];
    const response = await request(handler, { booking_no: 'BK-FAIL', mode: 'EXPORT', run_date: '2026-11-04', container_count: 2 });
    assert.equal(response.code, 500);
    assert.equal(response.data.success, false);
    assert.deepEqual(db.state(), before);
});

test('unbilled lookup without a selected Booking does not use the first customer', async () => {
    const page = frontend('public/js/modules/billing/detail.js', { 'select-booking-no': { value: '' } });
    page.run("allRawShipments = [{booking_no:'BK-A', customer_id:1}];");
    let calls = 0;
    page.context.fetch = async () => { calls++; throw new Error('Should not fetch'); };
    await page.context.window.openUnbilledModal();
    assert.equal(calls, 0);
    assert.ok(page.alerts.some(message => message.includes('เลือก Booking')));
});

test('DEMURRAGE can be set, retained when omitted and cleared by PUT and POST', async () => {
    const db = database();
    const routes = routesFor('routes/bookings.js', db);
    const value = '2026-11-04 15:45';
    await request(routes['put /bookings/:id'], { demurrage: value });
    assert.equal(db.state().bookings[0].demurrage, value);
    await request(routes['put /bookings/:id'], { job_name: 'Keep time' });
    assert.equal(db.state().bookings[0].demurrage, value);
    await request(routes['put /bookings/:id'], { demurrage: null });
    assert.equal(db.state().bookings[0].demurrage, null);
    for (const time of [value, '']) {
        const response = await request(routes['post /bookings/header'], {
            booking_no: 'BK-OLD', mode: 'EXPORT', run_date: '2026-10-31', demurrage: time
        });
        assert.equal(response.code, 200);
        assert.equal(db.state().bookings[0].demurrage, time || null);
    }
});

test('mixed sizes create eight sized Orders and preserve their sizes when reopening and editing', async () => {
    const db = database();
    const routes = routesFor('routes/bookings.js', db);
    const body = { booking_no: 'BK-MIX', mode: 'EXPORT', run_date: '2026-11-18', customer_id: 7,
        container_list: [{ qty: 5, size: '40HC' }, { qty: 3, size: '20' }], job_owner: 'Owner', factory: 'Factory', trip_fee: 0 };
    const response = await request(routes['post /bookings/header'], body);
    assert.equal(response.code, 200, response.data.message);
    const orders = db.state().shipments.filter(s => s.booking_no === 'BK-MIX');
    assert.equal(orders.length, 8);
    assert.deepEqual(orders.map(s => s.order_container_size), [...Array(5).fill('40HC'), ...Array(3).fill('20')]);
    assert.equal(new Set(orders.map(s => s.order_id)).size, 8);
    assert.ok(orders.every(s => /^ORD-261118-\d{3}$/.test(s.order_id)));
    assert.ok(db.queries.indexOf('SELECT pg_advisory_xact_lock(718204)') < db.queries.findIndex(s => s.includes('WHERE order_id LIKE')));
    const before = db.state().shipments;
    assert.equal((await request(routes['put /bookings/:id'], { job_owner: 'Changed', factory: 'B' }, { id: '2' })).code, 200);
    assert.deepEqual(db.state().shipments, before);
    assert.equal(db.state().bookings[1].container_list.length, 2);
    assert.equal(db.state().bookings[1].job_owner, 'Changed');
    await request(routes['get /shipments'], {}, {}, { year: '2026', month: '11' });
    assert.deepEqual(db.state().shipments, before);
});

test('failure at fifth Order rolls back mixed Booking, Orders and finance and releases client', async () => {
    const db = database(); const before = db.state(); let released = 0; let inserted = 0;
    db.connect = async () => ({ release() { released++; }, query: async (sql, values) => {
        if (sql.includes('INSERT INTO shipment_operations') && ++inserted === 5) throw new Error('Simulated insert failure');
        return db.query(sql, values);
    } });
    const result = await request(routesFor('routes/bookings.js', db)['post /bookings/header'], {
        booking_no: 'BK-FAIL-MIX', mode: 'EXPORT', run_date: '2026-11-18',
        container_list: [{ qty: 5, size: '40HC' }, { qty: 3, size: '20' }]
    });
    assert.equal(result.code, 500); assert.deepEqual(db.state(), before); assert.equal(released, 1);
});

test('invalid dynamic rows roll back without creating orders', async () => {
    for (const list of [null, [], [{ qty: 0, size: '20' }], [{ qty: 1.5, size: '20' }], [{ qty: 1, size: '' }], [{ qty: 1001, size: '20' }]]) {
        const db = database(); const before = db.state();
        const response = await request(routesFor('routes/bookings.js', db)['post /bookings/header'], {
            booking_no: 'BK-BAD', mode: 'EXPORT', run_date: '2026-11-18', container_list: list
        });
        assert.equal(response.code, 400); assert.deepEqual(db.state(), before);
    }
});

test('missing old Orders are not silently recreated on an unchanged header', async () => {
    const db = database(8); const before = db.state().shipments;
    const routes = routesFor('routes/bookings.js', db);
    await request(routes['put /bookings/:id'], { container_count: 8 });
    await request(routes['post /bookings/header'], { booking_no: 'BK-OLD', mode: 'EXPORT', run_date: '2026-10-31' });
    assert.deepEqual(db.state().shipments, before);
});

test('Quick Add validates duplicates, returns ID, rolls back failures and releases its client', async () => {
    for (const scenario of ['ok', 'duplicate', 'failure']) {
        const queries = []; let released = 0;
        const pool = { connect: async () => ({ release() { released++; }, query: async (sql, values) => {
            queries.push(sql);
            if (sql.startsWith('SELECT id')) return { rows: scenario === 'duplicate' ? [{ id: 1 }] : [] };
            if (sql.startsWith('INSERT')) {
                if (scenario === 'failure') throw new Error('mock write failure');
                assert.deepEqual(Array.from(values), ['ABC', 'Company', 'Billing', '123', 'Address']);
                return { rows: [{ id: 42, short_name: 'ABC', customer_name: 'Company' }] };
            }
            return { rows: [] };
        } }) };
        const response = await request(routesFor('routes/bookings.js', pool)['post /customers/quick'], {
            short_name: 'ABC', customer_name: 'Company', billing_name: 'Billing', tax_id: '123', address: 'Address'
        });
        assert.equal(released, 1);
        assert.ok(queries.includes('LOCK TABLE customers IN SHARE ROW EXCLUSIVE MODE'));
        if (scenario === 'ok') { assert.equal(response.data.customer_id, 42); assert.ok(queries.includes('COMMIT')); }
        else { assert.equal(response.code, scenario === 'duplicate' ? 409 : 500); assert.ok(queries.includes('ROLLBACK')); }
    }
});

test('Booking connection acquisition failure is returned as failure', async () => {
    const pool = { connect: async () => { throw new Error('Connection unavailable'); } };
    const routes = routesFor('routes/bookings.js', pool);
    for (const key of ['post /bookings/header', 'put /bookings/:id']) {
        const result = await request(routes[key], { mode: 'EXPORT', run_date: '2026-11-18' });
        assert.equal(result.code, 500); assert.equal(result.data.success, false);
    }
});

test('phase 1 form defaults, legacy loading and payload preserve hidden DEMU and omit old counts', async () => {
    const elements = {};
    const listeners = [];
    function element() { return { value: '', dataset: {}, children: [], disabled: false,
        classList: { add() {}, remove() {} }, addEventListener() {}, setAttribute() {},
        replaceChildren() { this.children = []; }, append(...children) { this.children.push(...children); },
        querySelector(selector) { return this.children.find(c => c.className?.includes(selector.slice(1))); }
    }; }
    const context = { URLSearchParams, location: { search: '' }, console, alert: message => { throw new Error(message); },
        window: { addEventListener: (_, listener) => listeners.push(listener) },
        document: { getElementById: id => elements[id] ||= element(), createElement: element, createTextNode: value => ({ value }) },
        toggleModeUI() {}, submitBookingForm() {}, loadBookingForEdit: async () => {},
        fetch: async () => ({ ok: true, json: async () => ({ success: true, data: [[7, null, 'Company', 'ABC']] }) })
    };
    vm.createContext(context); vm.runInContext(read('public/js/booking-phase1.js'), context);
    await listeners[0]();
    assert.equal(elements.pMode.value, 'EXPORT'); assert.equal(elements.pJobType.value, 'CONTAINER');
    assert.equal(elements.containerRows.children[0].querySelector('.container-size').value, '');
    assert.equal(elements.containerRows.children[0].querySelector('.container-qty').value, '');
    const legacy = { id: 9, booking_no: 'OLD', mode: 'IMPORT', container_count: 2, container_size: '20', customer_id: 7, trip_fee: 0, demurrage: '2026-11-18 10:00' };
    context.fetch = async () => ({ ok: true, json: async () => ({ success: true, data: [legacy] }) });
    await context.loadBookingForEdit('OLD');
    assert.equal(elements.editingOrderId.value, 9); assert.equal(elements.pTripFee.value, 0);
    assert.equal(elements.pCustomerId.value, 7);
    assert.equal(elements.containerRows.children[0].querySelector('.container-size').value, '20');
    assert.equal(elements.containerRows.children[0].children[0].disabled, true);
    const payload = context.phaseBookingPayload({ mode: 'EXPORT', container_count: 99, container_size: '40HC', demurrage: '' });
    assert.equal(payload.customer_id, 7); assert.equal(payload.booking_no, 'OLD');
    assert.equal(Object.hasOwn(payload, 'demurrage'), false);
    assert.equal(Object.hasOwn(payload, 'container_count'), false);
    assert.equal(Object.hasOwn(payload, 'container_size'), false);
});

test('dispatch, billing and cover queries select the per-Order size with a legacy fallback', async () => {
    const queries = [];
    const pool = { query: async sql => { queries.push(sql); return { rows: [] }; } };
    await request(routesFor('routes/bookings.js', pool)['get /shipments'], {}, {}, { month: 11, year: 2026 });
    assert.match(queries[0], /COALESCE\(s.order_container_size, b.container_size\) AS container_size/);
    const billing = read('routes/billing.js');
    assert.equal((billing.match(/COALESCE\(s.order_container_size, b.container_size\) AS container_size/g) || []).length, 4);
    assert.match(read('public/js/modules/billing/print-invoice.js'), /row.container_size/);
});
