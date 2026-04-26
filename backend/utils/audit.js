// utils/audit.js
// Append-only writer for aeronet.audit_log. The trigger deny_audit_mutation
// blocks UPDATE and DELETE so the trail is tamper-evident even via SQL.
'use strict';

const { query } = require('../db/postgres');

/**
 * @param {object} o
 * @param {number} o.empId        - authenticated employee id
 * @param {string} o.action       - e.g. 'create','update','login','approve'
 * @param {string} o.entityType   - e.g. 'purchase_order','qc_report','certification'
 * @param {string|number|null} o.entityId - primary key of target record (nullable)
 * @param {string} [o.outcome]    - 'success' | 'failure' | 'denied' (default 'success')
 */
async function writeAudit({ empId, action, entityType, entityId, outcome = 'success' }) {
    try {
        await query(
            `INSERT INTO audit_log (emp_id, action_type, entity_type, entity_id, outcome)
             VALUES ($1,$2,$3,$4,$5)`,
            [
                empId || null,
                action,
                entityType,
                entityId == null ? null : String(entityId),
                outcome
            ]
        );
    } catch (e) {
        // Never block the caller - just log.
        console.error('[audit] failed to record event', e.message);
    }
}

module.exports = { writeAudit };
