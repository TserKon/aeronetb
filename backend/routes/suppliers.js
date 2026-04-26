// routes/suppliers.js
// Supplier catalogue + KPI view.
// Tables: aeronet.supplier, aeronet.supplier_part_offering, aeronet.part
// View:   aeronet.v_supplier_kpi
'use strict';

const express = require('express');
const { query } = require('../db/postgres');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { writeAudit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

// List suppliers.
router.get('/', async (_req, res) => {
    try {
        const r = await query(
            `SELECT supplier_id, business_name, address, accreditation_status,
                    contact_name, contact_email, contact_phone, is_active
               FROM supplier
              ORDER BY business_name`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Supplier KPIs.
router.get('/kpi', async (_req, res) => {
    try {
        const r = await query(`SELECT * FROM v_supplier_kpi ORDER BY business_name`);
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Single supplier + offered parts.
router.get('/:id', async (req, res) => {
    try {
        const s = await query(
            `SELECT supplier_id, business_name, address, accreditation_status,
                    contact_name, contact_email, contact_phone, is_active
               FROM supplier WHERE supplier_id = $1`,
            [req.params.id]
        );
        if (s.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        const offerings = await query(
            `SELECT spo.supplier_part_id, p.part_id, p.part_name, p.part_category,
                    spo.supplier_part_code, spo.customisation_summary, spo.is_active
               FROM supplier_part_offering spo
               JOIN part p ON p.part_id = spo.part_id
              WHERE spo.supplier_id = $1
              ORDER BY p.part_name`,
            [req.params.id]
        );
        res.json({ ...s.rows[0], offerings: offerings.rows });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Create a supplier (supply_chain_manager only).
router.post('/', requireRole('supply_chain_manager'), async (req, res) => {
    const { business_name, address, accreditation_status, contact_name, contact_email, contact_phone } = req.body || {};
    if (!business_name) return res.status(400).json({ error: 'business_name required' });
    try {
        const r = await query(
            `INSERT INTO supplier (business_name, address, accreditation_status, contact_name, contact_email, contact_phone, is_active)
             VALUES ($1,$2,$3,$4,$5,$6,TRUE) RETURNING *`,
            [business_name, address || null, accreditation_status || null, contact_name || null, contact_email || null, contact_phone || null]
        );
        await writeAudit({
            empId: req.user.emp_id,
            action: 'create',
            entityType: 'supplier',
            entityId: r.rows[0].supplier_id
        });
        res.status(201).json(r.rows[0]);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
