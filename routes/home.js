const express = require('express');
const path = require('path');

const router = express.Router();
const homeFile = path.join(__dirname, '..', 'public', 'index.html');

// Vercel bundles may preserve fixed file dates. Do not validate the home
// page using file size/date: a reordered menu can have the same values.
router.get(['/', '/index.html'], (req, res) => {
    res.sendFile(homeFile, {
        etag: false,
        lastModified: false,
        cacheControl: false,
        headers: { 'Cache-Control': 'no-store' }
    });
});

module.exports = router;
