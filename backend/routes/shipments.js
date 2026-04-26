// routes/shipments.js
// Shipment tracking + events + delivered items.
// Tables: aeronet.shipment, aeronet.shipment_event, aeronet.delivered_item
// View:   aeronet.v_shipment_overview
'use strict';

const express = require('express');
const { query } = require('../db/postgres');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { writeAudit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

// Overview - from the view.
router.get('/', async (_req, res) => {
    try {
        const r = await query(`SELECT * FROM v_shipment_overview ORDER BY shipment_id DESC`);
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const h = await query(
            `SELECT sh.*, po.order_id, s.business_name AS supplier_name
               FROM shipment sh
               JOIN purchase_order po ON po.order_id = sh.order_id
               JOIN supplier s        ON s.supplier_id = po.supplier_id
              WHERE sh.shipment_id = $1`,
            [req.params.id]
        );
        if (h.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        const events = await query(
            `SELECT shipment_event_id, event_timestamp, event_type, gps_location, condition_data
               FROM shipment_event
              WHERE shipment_id = $1
              ORDER BY event_timestamp`,
            [req.params.id]
        );
        const items = await query(
            `SELECT di.delivered_item_id, di.serial_number, di.batch_number, di.delivery_timestamp,
                    spo.supplier_part_code, p.part_id, p.part_name
               FROM delivered_item di
               JOIN purchase_order_line pol ON pol.order_line_id = di.order_line_id
               JOIN supplier_part_offering spo ON spo.supplier_part_id = pol.supplier_part_id
               JOIN part p ON p.part_id = spo.part_id
              WHERE di.shipment_id = $1`,
            [req.params.id]
        );
        res.json({ ...h.rows[0], events: events.rows, items: items.rows });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Update status + log event.
router.patch('/:id/status', requireRole('supply_chain_manager', 'procurement_officer'), async (req, res) => {
    const { status, location, notes } = req.body || {};
    const allowed = ['pending', 'in_transit', 'customs', 'delivered', 'delayed', 'lost'];
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid shipment_status' });
    try {
        const r = await query(
            `UPDATE shipment
                SET shipment_status = $1,
                    arrived_at = CASE WHEN $1 = 'delivered' THEN COALESCE(arrived_at, NOW()) ELSE arrived_at END
              WHERE shipment_id = $2 RETURNING *`,
            [status, req.params.id]
        );
        if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        await query(
            `INSERT INTO shipment_event (shipment_id, event_type, gps_location, condition_data)
             VALUES ($1, $2, $3, $4::jsonb)`,
            [
                req.params.id,
                status,
                location || null,
                notes ? JSON.stringify({ notes }) : null
            ]
        );
        await writeAudit({
            empId: req.user.emp_id,
            action: 'update',
            entityType: 'shipment',
            entityId: req.params.id
        });
        res.json(r.rows[0]);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
