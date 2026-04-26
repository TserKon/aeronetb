// routes/certifications.js
// Immutable certifications. Once is_immutable = TRUE the PostgreSQL trigger
// enforce_certification_immutability blocks UPDATE/DELETE.
// Header -> aeronet.certification     Document envelope -> Mongo certifications
'use strict';

const express = require('express');
const { query } = require('../db/postgres');
const { getDb } = require('../db/mongo');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { writeAudit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (_req, res) => {
    try {
        const r = await query(
            `SELECT c.certification_id, c.delivered_item_id, c.qc_report_id,
                    c.issued_at, c.approved_at, c.certification_doc_ref, c.is_immutable,
                    e.full_name AS approver_name,
                    p.part_id, p.part_name, s.business_name AS supplier_name
               FROM certification c
               JOIN delivered_item di         ON di.delivered_item_id = c.delivered_item_id
               JOIN purchase_order_line pol   ON pol.order_line_id = di.order_line_id
               JOIN supplier_part_offering spo ON spo.supplier_part_id = pol.supplier_part_id
               JOIN part p                    ON p.part_id = spo.part_id
               JOIN shipment sh               ON sh.shipment_id = di.shipment_id
               JOIN purchase_order po         ON po.order_id = sh.order_id
               JOIN supplier s                ON s.supplier_id = po.supplier_id
               LEFT JOIN employee e           ON e.emp_id = c.approved_by_emp_id
              ORDER BY c.issued_at DESC`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const h = await query(
            `SELECT c.*, p.part_name, s.business_name AS supplier_name, e.full_name AS approver_name
               FROM certification c
               JOIN delivered_item di         ON di.delivered_item_id = c.delivered_item_id
               JOIN purchase_order_line pol   ON pol.order_line_id = di.order_line_id
               JOIN supplier_part_offering spo ON spo.supplier_part_id = pol.supplier_part_id
               JOIN part p                    ON p.part_id = spo.part_id
               JOIN shipment sh               ON sh.shipment_id = di.shipment_id
               JOIN purchase_order po         ON po.order_id = sh.order_id
               JOIN supplier s                ON s.supplier_id = po.supplier_id
               LEFT JOIN employee e           ON e.emp_id = c.approved_by_emp_id
              WHERE c.certification_id = $1`,
            [req.params.id]
        );
        if (h.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        let doc = null;
        try {
            const db = await getDb();
            doc = await db.collection('certifications')
                .findOne({ pg_certification_id: Number(req.params.id) });
        } catch (e) {
            doc = { warning: 'Mongo unavailable', detail: e.message };
        }
        res.json({ ...h.rows[0], document: doc });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Issue new certification - quality_inspector or supply_chain_manager.
router.post('/', requireRole('quality_inspector', 'supply_chain_manager'), async (req, res) => {
    const { delivered_item_id, qc_report_id, material_traceability } = req.body || {};
    if (!delivered_item_id) return res.status(400).json({ error: 'delivered_item_id required' });
    try {
        const r = await query(
            `INSERT INTO certification
               (delivered_item_id, qc_report_id, approved_by_emp_id, certification_doc_ref, is_immutable)
             VALUES ($1,$2,$3,$4,FALSE) RETURNING *`,
            [delivered_item_id, qc_report_id || null, req.user.emp_id, null]
        );
        const certId = r.rows[0].certification_id;
        const certCode = `CERT-${new Date().getFullYear()}-${String(certId).padStart(3, '0')}`;
        await query(
            `UPDATE certification SET certification_doc_ref = $1 WHERE certification_id = $2`,
            [`mongo://certifications/${certCode}`, certId]
        );
        try {
            const db = await getDb();
            await db.collection('certifications').insertOne({
                certification_id: certCode,
                pg_certification_id: certId,
                delivered_item_id,
                qc_report_id: qc_report_id || null,
                inspector_emp_id: req.user.emp_id,
                issued_at: new Date(),
                approved_at: null,
                digital_stamp: '',
                inspector_signature: '',
                material_traceability: material_traceability || {},
                is_locked: false
            });
        } catch (e) {
            console.warn('[certifications] mongo insert failed:', e.message);
        }
        await writeAudit({
            empId: req.user.emp_id,
            action: 'create',
            entityType: 'certification',
            entityId: certId
        });
        res.status(201).json({ certification_id: certId, certification_doc_ref: `mongo://certifications/${certCode}` });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Lock (approve + set is_immutable=TRUE). Subsequent UPDATE/DELETE blocked by trigger.
router.post('/:id/lock', requireRole('quality_inspector', 'supply_chain_manager', 'auditor'), async (req, res) => {
    try {
        const r = await query(
            `UPDATE certification
                SET is_immutable = TRUE,
                    approved_at  = COALESCE(approved_at, NOW()),
                    approved_by_emp_id = COALESCE(approved_by_emp_id, $2)
              WHERE certification_id = $1 AND is_immutable = FALSE
              RETURNING *`,
            [req.params.id, req.user.emp_id]
        );
        if (r.rowCount === 0) {
            return res.status(409).json({ error: 'Certification not found or already locked' });
        }
        try {
            const db = await getDb();
            await db.collection('certifications').updateOne(
                { pg_certification_id: Number(req.params.id) },
                { $set: { is_locked: true, approved_at: new Date() } }
            );
        } catch (e) {
            console.warn('[certifications] mongo lock failed:', e.message);
        }
        await writeAudit({
            empId: req.user.emp_id,
            action: 'approve',
            entityType: 'certification',
            entityId: req.params.id
        });
        res.json({ ok: true, certification: r.rows[0] });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
