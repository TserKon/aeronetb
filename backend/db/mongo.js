// db/mongo.js
// Shared MongoDB Atlas client. Exposes getDb() for routes and a healthCheck.
'use strict';

const { MongoClient } = require('mongodb');
const dns = require('dns');

// Windows default DNS sometimes refuses SRV queries (ECONNREFUSED on mongodb+srv://).
// Force public DNS resolvers to make the Atlas lookup deterministic across machines.
try {
    dns.setServers(['1.1.1.1', '8.8.8.8']);
} catch (e) {
    console.warn('[mongo] could not override DNS servers:', e.message);
}

const uri = process.env.MONGO_URI;
if (!uri) {
    console.warn('[mongo] MONGO_URI is not set - document calls will fail until configured.');
}

// Pull database name out of the URI if present, otherwise default to aeronetsystem.
function parseDbName(connStr) {
    try {
        const withoutProto = connStr.split('://')[1] || '';
        const afterAt = withoutProto.split('@').pop() || '';
        const path = afterAt.split('?')[0].split('/')[1];
        return path && path.length > 0 ? path : 'aeronetsystem';
    } catch {
        return 'aeronetsystem';
    }
}

const dbName = uri ? parseDbName(uri) : 'aeronetsystem';
const client = uri
    ? new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 10_000 })
    : null;

let connected = false;

async function connect() {
    if (!client) throw new Error('MONGO_URI not configured');
    if (!connected) {
        await client.connect();
        connected = true;
        console.log('[mongo] connected to', dbName);
    }
    return client;
}

async function getDb() {
    await connect();
    return client.db(dbName);
}

async function healthCheck() {
    const db = await getDb();
    const stats = await db.command({ ping: 1 });
    return { db: dbName, ok: stats.ok === 1 };
}

async function close() {
    if (client && connected) {
        await client.close();
        connected = false;
    }
}

module.exports = { getDb, healthCheck, close };
