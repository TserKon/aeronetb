// routes/qc.js
// Quality Control.
//   Header + version metadata   -> aeronet.qc_report, qc_report_version
//   Full measurement / photo    -> MongoDB qc_reports collection
//
// "Latest version" is computed at query time (MAX(version_no)) rather than
// cached, so we avoid denormalisation drift.
'use strict';

const express = require('express');
const { query } = require('../db/postgres');
const { getDb } = require('../db/mongo');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { writeAudit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

// List QC reports with their latest version result.
router.get('/', async (_req, res) => {
    try {
        const r = await query(
            `WITH latest AS (
                SELECT DISTINCT ON (qc_report_id) qc_report_id, version_no, result_summary, created_by_emp_id, created_at
                  FROM qc_report_version
                 ORDER BY qc_report_id, version_no DESC
             )
             SELECT q.qc_report_id, q.delivered_item_id, q.report_type, q.current_status, q.created_at,
                    latest.version_no AS latest_version_no,
                    latest.result_summary AS latest_result,
                    latest.created_by_emp_id AS inspector_emp_id,
                    insp.full_name AS inspector_name,
                    p.part_id, p.part_name,
                    sh.shipment_id, s.business_name AS supplier_name
               FROM qc_report q
               LEFT JOIN latest               ON latest.qc_report_id = q.qc_report_id
               LEFT JOIN employee insp        ON insp.emp_id = latest.created_by_emp_id
               JOIN delivered_item di         ON di.delivered_item_id = q.delivered_item_id
               JOIN purchase_order_line pol   ON pol.order_line_id = di.order_line_id
               JOIN supplier_part_offering spo ON spo.supplier_part_id = pol.supplier_part_id
               JOIN part p                    ON p.part_id = spo.part_id
               JOIN shipment sh               ON sh.shipment_id = di.shipment_id
               JOIN purchase_order po         ON po.order_id = sh.order_id
               JOIN supplier s                ON s.supplier_id = po.supplier_id
              ORDER BY q.created_at DESC`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Pass/fail stats grouped by supplier (latest version only).
router.get('/stats/by-supplier', async (_req, res) => {
    try {
        const r = await query(
            `WITH latest AS (
                SELECT DISTINCT ON (qc_report_id) qc_report_id, result_summary
                  FROM qc_report_version
                 ORDER BY qc_report_id, version_no DESC
             )
             SELECT s.supplier_id, s.business_name AS supplier_name,
                    COUNT(*)                                                           AS total_reports,
                    SUM(CASE WHEN latest.result_summary = 'pass'         THEN 1 ELSE 0 END) AS pass_count,
                    SUM(CASE WHEN latest.result_summary = 'fail'         THEN 1 ELSE 0 END) AS fail_count,
                    SUM(CASE WHEN latest.result_summary = 'pending'      THEN 1 ELSE 0 END) AS pending_count,
                    SUM(CASE WHEN latest.result_summary = 'inconclusive' THEN 1 ELSE 0 END) AS inconclusive_count
               FROM qc_report q
               JOIN latest                    ON latest.qc_report_id = q.qc_report_id
               JOIN delivered_item di         ON di.delivered_item_id = q.delivered_item_id
               JOIN purchase_order_line pol   ON pol.order_line_id = di.order_line_id
               JOIN supplier_part_offering spo ON spo.supplier_part_id = pol.supplier_part_id
               JOIN shipment sh               ON sh.shipment_id = di.shipment_id
               JOIN purchase_order po         ON po.order_id = sh.order_id
               JOIN supplier s                ON s.supplier_id = po.supplier_id
              GROUP BY s.supplier_id, s.business_name
              ORDER BY s.business_name`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Detail with all versions + Mongo payloads.
router.get('/:id', async (req, res) => {
    try {
        const h = await query(
            `SELECT q.*, p.part_id, p.part_name
               FROM qc_report q
               JOIN delivered_item di         ON di.delivered_item_id = q.delivered_item_id
               JOIN purchase_order_line pol   ON pol.order_line_id = di.order_line_id
               JOIN supplier_part_offering spo ON spo.supplier_part_id = pol.supplier_part_id
               JOIN part p                    ON p.part_id = spo.part_id
              WHERE q.qc_report_id = $1`,
            [req.params.id]
        );
        if (h.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        const vs = await query(
            `SELECT v.qc_report_version_id, v.version_no, v.result_summary, v.created_at,
                    v.created_by_emp_id, v.report_payload_ref, e.full_name AS inspector_name
               FROM qc_report_version v
               LEFT JOIN employee e ON e.emp_id = v.created_by_emp_id
              WHERE v.qc_report_id = $1
              ORDER BY v.version_no`,
            [req.params.id]
        );
        let docs = [];
        try {
            const db = await getDb();
            docs = await db.collection('qc_reports')
                .find({ qc_report_id: Number(req.params.id) })
                .sort({ version_no: 1 })
                .toArray();
        } catch (e) {
            docs = [{ warning: 'Mongo unavailable', detail: e.message }];
        }
        res.json({ ...h.rows[0], versions: vs.rows, documents: docs });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Create a QC report (quality_inspector only). Writes PG header, PG v1, Mongo doc.
router.post('/', requireRole('quality_inspector'), async (req, res) => {
    const { delivered_item_id, report_type, result, report_data } = req.body || {};
    const allowedTypes   = ['visual', 'dimensional', 'ndt', 'environmental'];
    const allowedResults = ['pass', 'fail', 'pending', 'inconclusive'];
    if (!delivered_item_id || !allowedTypes.includes(report_type) || !allowedResults.includes(result)) {
        return res.status(400).json({ error: 'delivered_item_id, report_type and result required (enum)' });
    }
    try {
        const header = await query(
            `INSERT INTO qc_report (delivered_item_id, report_type, current_status)
             VALUES ($1,$2,'under_review') RETURNING *`,
            [delivered_item_id, report_type]
        );
        const qcReportId = header.rows[0].qc_report_id;
        const ref = `mongo://qc_reports/${qcReportId}-v1`;
        await query(
            `INSERT INTO qc_report_version
               (qc_report_id, version_no, created_by_emp_id, result_summary, report_payload_ref)
             VALUES ($1,1,$2,$3,$4)`,
            [qcReportId, req.user.emp_id, result, ref]
        );
        try {
            const db = await getDb();
            await db.collection('qc_reports').insertOne({
                qc_report_id: qcReportId,
                delivered_item_id,
                report_type,
                version_no: 1,
                result,
                created_by_emp_id: req.user.emp_id,
                created_at: new Date(),
                report_data: report_data || {}
            });
        } catch (e) {
            console.warn('[qc] mongo insert failed (continuing):', e.message);
        }
        await writeAudit({
            empId: req.user.emp_id,
            action: 'create',
            entityType: 'qc_report',
            entityId: qcReportId
        });
        res.status(201).json({ qc_report_id: qcReportId, version_no: 1, result });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Add a new version to an existing report.
router.post('/:id/versions', requireRole('quality_inspector'), async (req, res) => {
    const { result, report_data } = req.body || {};
    const allowedResults = ['pass', 'fail', 'pending', 'inconclusive'];
    if (!allowedResults.includes(result)) return res.status(400).json({ error: 'Invalid result' });
    try {
        const cur = await query(
            `SELECT COALESCE(MAX(version_no), 0) AS v FROM qc_report_version WHERE qc_report_id = $1`,
            [req.params.id]
        );
        const exists = await query(`SELECT 1 FROM qc_report WHERE qc_report_id = $1`, [req.params.id]);
        if (exists.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        const next = Number(cur.rows[0].v) + 1;
        const ref  = `mongo://qc_reports/${req.params.id}-v${next}`;
        await query(
            `INSERT INTO qc_report_version
               (qc_report_id, version_no, created_by_emp_id, result_summary, report_payload_ref)
             VALUES ($1,$2,$3,$4,$5)`,
            [req.params.id, next, req.user.emp_id, result, ref]
        );
        await query(
            `UPDATE qc_report SET current_status =
                CASE WHEN $1 = 'pass' THEN 'passed'
                     WHEN $1 = 'fail' THEN 'failed'
                     ELSE current_status END
              WHERE qc_report_id = $2`,
            [result, req.params.id]
        );
        try {
            const db = await getDb();
            await db.collection('qc_reports').insertOne({
                qc_report_id: Number(req.params.id),
                version_no: next,
                result,
                created_by_emp_id: req.user.emp_id,
                created_at: new Date(),
                report_data: report_data || {}
            });
        } catch (e) {
            console.warn('[qc] mongo insert failed (continuing):', e.message);
        }
        await writeAudit({
            empId: req.user.emp_id,
            action: 'update',
            entityType: 'qc_report',
            entityId: req.params.id
        });
        res.status(201).json({ qc_report_id: Number(req.params.id), version_no: next, result });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
