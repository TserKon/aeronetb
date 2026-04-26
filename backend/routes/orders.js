// routes/orders.js
// Purchase orders with lines.
// Tables: aeronet.purchase_order, aeronet.purchase_order_line, aeronet.supplier_part_offering, aeronet.supplier, aeronet.employee
'use strict';

const express = require('express');
const { query, getClient } = require('../db/postgres');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { writeAudit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (_req, res) => {
    try {
        const r = await query(
            `SELECT po.order_id, po.status, po.order_date, po.desired_delivery_date, po.actual_delivery_date,
                    s.supplier_id, s.business_name AS supplier_name,
                    e.emp_id AS buyer_emp_id, e.full_name AS buyer_name
               FROM purchase_order po
               JOIN supplier s ON s.supplier_id = po.supplier_id
               LEFT JOIN employee e ON e.emp_id = po.created_by_emp_id
              ORDER BY po.order_date DESC, po.order_id DESC`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const h = await query(
            `SELECT po.*, s.business_name AS supplier_name, e.full_name AS buyer_name
               FROM purchase_order po
               JOIN supplier s ON s.supplier_id = po.supplier_id
               LEFT JOIN employee e ON e.emp_id = po.created_by_emp_id
              WHERE po.order_id = $1`,
            [req.params.id]
        );
        if (h.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        const lines = await query(
            `SELECT pol.order_line_id, pol.quantity,
                    spo.supplier_part_id, spo.supplier_part_code,
                    p.part_id, p.part_name, p.part_category
               FROM purchase_order_line pol
               JOIN supplier_part_offering spo ON spo.supplier_part_id = pol.supplier_part_id
               JOIN part p ON p.part_id = spo.part_id
              WHERE pol.order_id = $1
              ORDER BY pol.order_line_id`,
            [req.params.id]
        );
        res.json({ ...h.rows[0], lines: lines.rows });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Create PO with lines - procurement_officer only. Wrapped in a transaction.
router.post('/', requireRole('procurement_officer'), async (req, res) => {
    const { supplier_id, desired_delivery_date, lines } = req.body || {};
    if (!supplier_id || !Array.isArray(lines) || lines.length === 0) {
        return res.status(400).json({ error: 'supplier_id and non-empty lines[] required' });
    }
    const client = await getClient();
    try {
        await client.query('BEGIN');
        const h = await client.query(
            `INSERT INTO purchase_order
               (supplier_id, order_date, desired_delivery_date, status, created_by_emp_id)
             VALUES ($1, CURRENT_DATE, $2, 'placed', $3) RETURNING *`,
            [supplier_id, desired_delivery_date || null, req.user.emp_id]
        );
        const orderId = h.rows[0].order_id;
        for (const l of lines) {
            if (!l.supplier_part_id || !l.quantity) throw new Error('each line needs supplier_part_id and quantity');
            await client.query(
                `INSERT INTO purchase_order_line (order_id, supplier_part_id, quantity)
                 VALUES ($1,$2,$3)`,
                [orderId, l.supplier_part_id, l.quantity]
            );
        }
        await client.query('COMMIT');
        await writeAudit({
            empId: req.user.emp_id,
            action: 'create',
            entityType: 'purchase_order',
            entityId: orderId
        });
        res.status(201).json({ order_id: orderId, ...h.rows[0], lines });
    } catch (e) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: e.message });
    } finally {
        client.release();
    }
});

// Update PO status.
router.patch('/:id/status', requireRole('procurement_officer', 'supply_chain_manager'), async (req, res) => {
    const { status, actual_delivery_date } = req.body || {};
    const allowed = ['placed', 'confirmed', 'dispatched', 'delivered', 'completed', 'cancelled'];
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    try {
        const r = await query(
            `UPDATE purchase_order
                SET status = $1,
                    actual_delivery_date = COALESCE($2::date, actual_delivery_date)
              WHERE order_id = $3 RETURNING *`,
            [status, actual_delivery_date || null, req.params.id]
        );
        if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        await writeAudit({
            empId: req.user.emp_id,
            action: 'update',
            entityType: 'purchase_order',
            entityId: req.params.id
        });
        res.json(r.rows[0]);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
