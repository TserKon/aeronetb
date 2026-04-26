// routes/audit.js
// Auditor-only read access to the immutable audit trail.
'use strict';

const express = require('express');
const { query } = require('../db/postgres');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');

const router = express.Router();
router.use(requireAuth, requireRole('auditor'));

router.get('/', async (req, res) => {
    const { entity_type, action, limit } = req.query;
    const clauses = [];
    const params = [];
    if (entity_type) {
        params.push(entity_type);
        clauses.push(`a.entity_type = $${params.length}`);
    }
    if (action) {
        params.push(action);
        clauses.push(`a.action_type = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const lim = Math.min(500, Math.max(10, Number(limit || 100)));
    try {
        const r = await query(
            `SELECT a.audit_id, a.emp_id, a.action_type, a.entity_type, a.entity_id,
                    a.outcome, a.ts AS recorded_at, e.full_name AS emp_name
               FROM audit_log a
               LEFT JOIN employee e ON e.emp_id = a.emp_id
               ${where}
              ORDER BY a.ts DESC
              LIMIT ${lim}`,
            params
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/stats', async (_req, res) => {
    try {
        const r = await query(
            `SELECT action_type, entity_type, COUNT(*) AS cnt
               FROM audit_log
              GROUP BY action_type, entity_type
              ORDER BY cnt DESC`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
