// db/postgres.js
// Central PostgreSQL connection pool for the AeroNetB API.
// Uses the DATABASE_URL from environment (Render.com external URL in production).
'use strict';

const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
    console.warn('[postgres] DATABASE_URL is not set - PG calls will fail until configured.');
}

// Render.com requires SSL with rejectUnauthorized=false for the free tier.
const pool = new Pool({
    connectionString,
    ssl: connectionString && connectionString.includes('render.com')
        ? { rejectUnauthorized: false }
        : false,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
});

pool.on('error', (err) => {
    console.error('[postgres] idle client error', err.message);
});

// Ensure every session targets the aeronet schema so we don't have to qualify every table.
pool.on('connect', (client) => {
    client.query('SET search_path TO aeronet, public').catch((e) =>
        console.error('[postgres] failed to set search_path', e.message)
    );
});

async function query(text, params) {
    const start = Date.now();
    const res = await pool.query(text, params);
    const dur = Date.now() - start;
    if (process.env.PG_DEBUG === '1') {
        console.log('[pg]', { sql: text.split('\n')[0].slice(0, 80), dur, rows: res.rowCount });
    }
    return res;
}

async function getClient() {
    return pool.connect();
}

async function healthCheck() {
    const r = await pool.query('SELECT NOW() AS now, current_database() AS db');
    return r.rows[0];
}

module.exports = { pool, query, getClient, healthCheck };
