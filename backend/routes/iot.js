// routes/iot.js
// IoT sensor telemetry.
//   Metadata      -> aeronet.equipment, aeronet.iot_device, aeronet.sensor_reading
//   Raw payload + alerts -> MongoDB iot_logs
'use strict';

const express = require('express');
const { query } = require('../db/postgres');
const { getDb } = require('../db/mongo');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { writeAudit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

// List devices with host equipment.
router.get('/devices', async (_req, res) => {
    try {
        const r = await query(
            `SELECT d.device_id, d.device_type, d.assigned_to_type, d.assigned_to_id, d.status,
                    eq.equipment_id, eq.equipment_name, eq.equipment_type, eq.facility
               FROM iot_device d
               LEFT JOIN equipment eq ON eq.equipment_id = d.equipment_id
              ORDER BY d.device_id`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Recent readings for a device from Mongo.
router.get('/devices/:id/readings', async (req, res) => {
    try {
        const db = await getDb();
        const docs = await db.collection('iot_logs')
            .find({ device_id: Number(req.params.id) })
            .sort({ timestamp: -1 })
            .limit(100)
            .toArray();
        res.json(docs);
    } catch (e) {
        // If Mongo isn't reachable, fall back to PG projection.
        try {
            const r = await query(
                `SELECT reading_id, device_id, ts AS timestamp, temperature_c, vibration_hz, pressure_bar, gps_position
                   FROM sensor_reading
                  WHERE device_id = $1
                  ORDER BY ts DESC
                  LIMIT 100`,
                [req.params.id]
            );
            res.json(r.rows);
        } catch (e2) {
            res.status(500).json({ error: e.message, fallback_error: e2.message });
        }
    }
});

// Active alerts within the last N days (default 7).
router.get('/alerts', async (req, res) => {
    const days = Math.max(1, Math.min(90, Number(req.query.days || 7)));
    try {
        const db = await getDb();
        const since = new Date(Date.now() - days * 24 * 3600 * 1000);
        const docs = await db.collection('iot_logs')
            .find({ alert_triggered: true, timestamp: { $gte: since } })
            .sort({ timestamp: -1 })
            .limit(500)
            .toArray();
        res.json(docs);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Alert counts per device.
router.get('/alerts/stats', async (_req, res) => {
    try {
        const db = await getDb();
        const pipeline = [
            { $match: { alert_triggered: true } },
            {
                $group: {
                    _id: '$device_id',
                    alert_count: { $sum: 1 },
                    last_alert: { $max: '$timestamp' }
                }
            },
            { $sort: { alert_count: -1 } }
        ];
        const stats = await db.collection('iot_logs').aggregate(pipeline).toArray();
        const ids = stats.map((x) => x._id);
        let deviceRows = [];
        if (ids.length) {
            const r = await query(
                `SELECT d.device_id, d.device_type, eq.equipment_name
                   FROM iot_device d
                   LEFT JOIN equipment eq ON eq.equipment_id = d.equipment_id
                  WHERE d.device_id = ANY($1::int[])`,
                [ids]
            );
            deviceRows = r.rows;
        }
        const byId = new Map(deviceRows.map((d) => [d.device_id, d]));
        res.json(stats.map((s) => ({
            device_id: s._id,
            alert_count: s.alert_count,
            last_alert: s.last_alert,
            device: byId.get(s._id) || null
        })));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Ingest a new reading (equipment_engineer only).
router.post('/readings', requireRole('equipment_engineer'), async (req, res) => {
    const { device_id, temperature_c, vibration_hz, pressure_bar, gps_position, timestamp, alert_triggered, readings } = req.body || {};
    if (device_id == null) return res.status(400).json({ error: 'device_id required' });
    try {
        await query(
            `INSERT INTO sensor_reading
               (device_id, ts, temperature_c, vibration_hz, pressure_bar, gps_position)
             VALUES ($1, COALESCE($2, NOW()), $3, $4, $5, $6)`,
            [
                device_id,
                timestamp ? new Date(timestamp) : null,
                temperature_c ?? null,
                vibration_hz ?? null,
                pressure_bar ?? null,
                gps_position || null
            ]
        );
        try {
            const db = await getDb();
            await db.collection('iot_logs').insertOne({
                device_id: Number(device_id),
                timestamp: timestamp ? new Date(timestamp) : new Date(),
                readings: readings || {
                    temperature_c, vibration_hz, pressure_bar, gps_position
                },
                alert_triggered: !!alert_triggered
            });
        } catch (e) {
            console.warn('[iot] mongo insert failed:', e.message);
        }
        if (alert_triggered) {
            await writeAudit({
                empId: req.user.emp_id,
                action: 'create',
                entityType: 'iot_alert',
                entityId: device_id,
                outcome: 'failure' // alert = "something is out of tolerance"
            });
        }
        res.status(201).json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
