const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');

test('both home URLs serve the current menu despite stale browser validators', async () => {
    const app = express();
    app.use(require('../routes/home'));
    app.use(express.static(path.join(__dirname, '..', 'public')));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    try {
        const expected = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
        for (const url of ['/', '/index.html', '/?from=login', '/index.html?from=menu']) {
            const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
                headers: {
                    'If-None-Match': 'W/"2617-1668f272800"',
                    'If-Modified-Since': 'Sat, 20 Oct 2018 01:46:40 GMT'
                }
            });
            assert.equal(response.status, 200, url);
            assert.equal(response.headers.get('cache-control'), 'no-store');
            assert.equal(response.headers.get('etag'), null);
            assert.equal(response.headers.get('last-modified'), null);
            assert.equal(await response.text(), expected, url);
        }
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});
