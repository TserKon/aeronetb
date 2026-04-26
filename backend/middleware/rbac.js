// middleware/rbac.js
// Role / permission enforcement. Two helpers:
//   requireRole('auditor','supply_chain_manager')   - any of the listed role names
//   requirePermission('certification.approve')      - check role_permission table
'use strict';

const { query } = require('../db/postgres');

function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
        const hasRole = (req.user.roles || []).some((r) => allowedRoles.includes(r));
        if (!hasRole) {
            return res.status(403).json({
                error: 'Forbidden',
                required_roles: allowedRoles,
                your_roles: req.user.roles
            });
        }
        next();
    };
}

// Permission lookup against role_permission. Small in-process cache to cut DB hits.
const permCache = new Map(); // key = role_name  -> { expires, perms:Set<string> }

async function rolePermissions(roleName) {
    const cached = permCache.get(roleName);
    if (cached && cached.expires > Date.now()) return cached.perms;
    const r = await query(
        `SELECT p.permission_name
           FROM role r
           JOIN role_permission rp ON rp.role_id = r.role_id
           JOIN permission p       ON p.permission_id = rp.permission_id
          WHERE r.role_name = $1`,
        [roleName]
    );
    const perms = new Set(r.rows.map((x) => x.permission_name));
    permCache.set(roleName, { perms, expires: Date.now() + 60_000 });
    return perms;
}

function requirePermission(permissionName) {
    return async (req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
        try {
            for (const roleName of (req.user.roles || [])) {
                const perms = await rolePermissions(roleName);
                if (perms.has(permissionName)) return next();
            }
            return res.status(403).json({
                error: 'Forbidden',
                required_permission: permissionName,
                your_roles: req.user.roles
            });
        } catch (e) {
            return res.status(500).json({ error: 'Permission check failed', detail: e.message });
        }
    };
}

module.exports = { requireRole, requirePermission };
