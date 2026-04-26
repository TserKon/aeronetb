// routes/auth.js
// POST /api/auth/login  -> { token, user }
// GET  /api/auth/me     -> current user profile (auth required)
//
// Employees are stored in aeronet.employee with auth_id = login handle
// and password_hash = bcrypt. Roles are joined via user_role -> role.
'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../db/postgres');
const { requireAuth } = require('../middleware/auth');
const { writeAudit } = require('../utils/audit');

const router = express.Router();

router.post('/login', async (req, res) => {
    // Accept either { auth_id } (preferred) or { username } (legacy).
    const body = req.body || {};
    const authId = body.auth_id || body.username;
    const password = body.password;
    if (!authId || !password) {
        return res.status(400).json({ error: 'auth_id and password are required' });
    }
    try {
        const r = await query(
            `SELECT e.emp_id, e.auth_id, e.full_name, e.email, e.password_hash, e.is_active,
                    COALESCE(ARRAY_AGG(rl.role_name) FILTER (WHERE rl.role_name IS NOT NULL), '{}') AS roles
               FROM employee e
               LEFT JOIN user_role ur ON ur.emp_id = e.emp_id
               LEFT JOIN role rl      ON rl.role_id = ur.role_id
              WHERE e.auth_id = $1
              GROUP BY e.emp_id`,
            [authId]
        );
        if (r.rowCount === 0) return res.status(401).json({ error: 'Invalid credentials' });
        const u = r.rows[0];
        if (!u.is_active) return res.status(403).json({ error: 'Account disabled' });

        const ok = await bcrypt.compare(password, u.password_hash);
        if (!ok) {
            await writeAudit({ empId: u.emp_id, action: 'login', entityType: 'session', entityId: null, outcome: 'failure' });
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const token = jwt.sign(
            { emp_id: u.emp_id, auth_id: u.auth_id, full_name: u.full_name, roles: u.roles },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
        );

        await writeAudit({ empId: u.emp_id, action: 'login', entityType: 'session', entityId: null });

        res.json({
            token,
            user: {
                emp_id: u.emp_id,
                auth_id: u.auth_id,
                full_name: u.full_name,
                email: u.email,
                roles: u.roles
            }
        });
    } catch (e) {
        console.error('[auth/login]', e);
        res.status(500).json({ error: 'Login failed', detail: e.message });
    }
});

router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
});

module.exports = router;
