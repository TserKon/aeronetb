// server.js
// AeroNetB REST API entry point.
// Architecture:
//   PostgreSQL (aeronet schema)  -> structured core (orders, shipments, QC summary, audit)
//   MongoDB Atlas (aeronetsystem) -> QC detail, certification documents, IoT logs
//
// 5CM506 Data Driven Systems - Component 2 - Konstantinos Tserkezidis (100774713)
'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const pg = require('./db/postgres');
const mongo = require('./db/mongo');

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '2mb' }));

// Request logger - very small, no external deps.
app.use((req, _res, next) => {
    if (process.env.HTTP_DEBUG === '1') {
        console.log(`[http] ${req.method} ${req.originalUrl}`);
    }
    next();
});

// ---------------------------------------------------------------
// Health / root
// ---------------------------------------------------------------
app.get('/', (_req, res) => {
    res.json({
        service: 'AeroNetB API',
        module: '5CM506 Data Driven Systems',
        student: '100774713 - Konstantinos Tserkezidis',
        databases: ['PostgreSQL (aeronet)', 'MongoDB (aeronetsystem)'],
        docs: '/api/health'
    });
});

app.get('/api/health', async (_req, res) => {
    const out = { status: 'ok', time: new Date().toISOString() };
    try {
        out.postgres = await pg.healthCheck();
    } catch (e) {
        out.postgres = { error: e.message };
        out.status = 'degraded';
    }
    try {
        out.mongo = await mongo.healthCheck();
    } catch (e) {
        out.mongo = { error: e.message };
        out.status = 'degraded';
    }
    res.json(out);
});

// ---------------------------------------------------------------
// API routes
// ---------------------------------------------------------------
app.use('/api/auth',           require('./routes/auth'));
app.use('/api/suppliers',      require('./routes/suppliers'));
app.use('/api/parts',          require('./routes/parts'));
app.use('/api/orders',         require('./routes/orders'));
app.use('/api/shipments',      require('./routes/shipments'));
app.use('/api/qc',             require('./routes/qc'));
app.use('/api/certifications', require('./routes/certifications'));
app.use('/api/iot',            require('./routes/iot'));
app.use('/api/audit',          require('./routes/audit'));

// ---------------------------------------------------------------
// Error handler (final)
// ---------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
    console.error('[error]', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));

// ---------------------------------------------------------------
// Start
// ---------------------------------------------------------------
const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
    console.log(`[AeroNetB] API listening on :${port}`);
});

// Graceful shutdown
['SIGINT', 'SIGTERM'].forEach((sig) =>
    process.on(sig, async () => {
        console.log(`\n[AeroNetB] ${sig} received - closing connections...`);
        try { await pg.pool.end(); } catch {}
        try { await mongo.close(); } catch {}
        process.exit(0);
    })
);
