// middleware/auth.js
// JWT bearer-token verification. Populates req.user = { emp_id, auth_id, full_name, roles:[...] }.
'use strict';

const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'Missing or malformed Authorization header' });
    }
    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        req.user = {
            emp_id:    payload.emp_id,
            auth_id:   payload.auth_id,
            full_name: payload.full_name,
            roles:     payload.roles || []
        };
        next();
    } catch (e) {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
}

module.exports = { requireAuth };
