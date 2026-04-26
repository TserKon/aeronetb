// routes/parts.js
// Part catalogue + baseline specifications.
// Tables: aeronet.part, aeronet.part_baseline_spec, aeronet.supplier_part_offering
'use strict';

const express = require('express');
const { query } = require('../db/postgres');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (_req, res) => {
    try {
        const r = await query(
            `SELECT p.part_id, p.part_name, p.description, p.part_category,
                    bs.baseline_spec_id, bs.mechanical_properties, bs.process_details,
                    bs.cad_model_ref, bs.engineering_drawing_ref, bs.baseline_notes
               FROM part p
               LEFT JOIN part_baseline_spec bs ON bs.part_id = p.part_id
              ORDER BY p.part_name`
        );
        res.json(r.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const p = await query(
            `SELECT p.*, bs.*
               FROM part p
               LEFT JOIN part_baseline_spec bs ON bs.part_id = p.part_id
              WHERE p.part_id = $1`,
            [req.params.id]
        );
        if (p.rowCount === 0) return res.status(404).json({ error: 'Not found' });
        const offers = await query(
            `SELECT s.supplier_id, s.business_name, spo.supplier_part_id,
                    spo.supplier_part_code, spo.customisation_summary, spo.is_active
               FROM supplier_part_offering spo
               JOIN supplier s ON s.supplier_id = spo.supplier_id
              WHERE spo.part_id = $1
              ORDER BY s.business_name`,
            [req.params.id]
        );
        res.json({ ...p.rows[0], suppliers: offers.rows });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
