-- =====================================================================
-- 5CM506 - Data Driven Systems
-- Student: Konstantinos Tserkezidis   ID: 100774713
-- File:    dml.sql
-- Purpose: Dummy data for AeroNetB schema.
--          Run AFTER ddl.sql. All demo user passwords = 'Demo123!'
-- =====================================================================

SET search_path TO aeronet, public;

-- ---------------------------------------------------------------------
-- RBAC seed
-- ---------------------------------------------------------------------
INSERT INTO role (role_name) VALUES
    ('procurement_officer'),
    ('quality_inspector'),
    ('supply_chain_manager'),
    ('equipment_engineer'),
    ('auditor');

INSERT INTO permission (permission_name, scope) VALUES
    ('supplier.read',      'read'),
    ('supplier.write',     'write'),
    ('order.read',         'read'),
    ('order.write',        'write'),
    ('order.approve',      'approve'),
    ('shipment.read',      'read'),
    ('shipment.write',     'write'),
    ('qc.read',            'read'),
    ('qc.write',           'write'),
    ('qc.approve',         'approve'),
    ('certification.read', 'read'),
    ('certification.approve','approve'),
    ('iot.read',           'read'),
    ('iot.write',          'write'),
    ('audit.read',         'audit');

-- Map roles to permissions
-- Procurement Officer: read all + write suppliers, orders, shipments
INSERT INTO role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
  FROM role r, permission p
 WHERE r.role_name = 'procurement_officer'
   AND p.permission_name IN ('supplier.read','supplier.write','order.read','order.write','order.approve','shipment.read','shipment.write','qc.read','certification.read','iot.read');

-- Quality Inspector: read + QC write/approve + certifications approve
INSERT INTO role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
  FROM role r, permission p
 WHERE r.role_name = 'quality_inspector'
   AND p.permission_name IN ('supplier.read','order.read','shipment.read','qc.read','qc.write','qc.approve','certification.read','certification.approve');

-- Supply Chain Manager: read everything + approve orders
INSERT INTO role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
  FROM role r, permission p
 WHERE r.role_name = 'supply_chain_manager'
   AND p.permission_name IN ('supplier.read','order.read','order.approve','shipment.read','shipment.write','qc.read','certification.read','iot.read');

-- Equipment Engineer: IoT focus
INSERT INTO role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
  FROM role r, permission p
 WHERE r.role_name = 'equipment_engineer'
   AND p.permission_name IN ('iot.read','iot.write','shipment.read');

-- Auditor: read-only across everything + audit log
INSERT INTO role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
  FROM role r, permission p
 WHERE r.role_name = 'auditor'
   AND p.permission_name IN ('supplier.read','order.read','shipment.read','qc.read','certification.read','iot.read','audit.read');

-- ---------------------------------------------------------------------
-- Employees  (bcrypt hash below is for the literal string "Demo123!")
-- ---------------------------------------------------------------------
INSERT INTO employee (emp_id, full_name, job_title, department, email, phone, auth_id, password_hash) VALUES
    (1001, 'Eleni Papadaki',      'Senior Procurement Officer', 'Procurement', 'eleni.papadaki@aeronet.local',   '+30 210 1111001', 'eleni',   '$2b$10$kLCd0z2osXgp4VcfLXpwU.y.RVk1MK5a2iHOCO/YbcRe89QlO1g7S'),
    (1002, 'Marco Rossi',         'Quality Inspector',          'Quality',     'marco.rossi@aeronet.local',      '+39 02 1111002', 'marco',   '$2b$10$kLCd0z2osXgp4VcfLXpwU.y.RVk1MK5a2iHOCO/YbcRe89QlO1g7S'),
    (1003, 'Sofia Becker',        'Supply Chain Manager',       'Logistics',   'sofia.becker@aeronet.local',     '+49 30 1111003', 'sofia',   '$2b$10$kLCd0z2osXgp4VcfLXpwU.y.RVk1MK5a2iHOCO/YbcRe89QlO1g7S'),
    (1004, 'James Whitfield',     'Equipment Engineer',         'Engineering', 'james.whitfield@aeronet.local',  '+44 20 1111004', 'james',   '$2b$10$kLCd0z2osXgp4VcfLXpwU.y.RVk1MK5a2iHOCO/YbcRe89QlO1g7S'),
    (1005, 'Akira Tanaka',        'External Auditor (EASA)',    'Compliance',  'akira.tanaka@aeronet.local',     '+81 3 1111005',  'akira',   '$2b$10$kLCd0z2osXgp4VcfLXpwU.y.RVk1MK5a2iHOCO/YbcRe89QlO1g7S'),
    (1006, 'Nikos Dimitriou',     'Quality Inspector',          'Quality',     'nikos.dimitriou@aeronet.local',  '+30 210 1111006', 'nikos',  '$2b$10$kLCd0z2osXgp4VcfLXpwU.y.RVk1MK5a2iHOCO/YbcRe89QlO1g7S');

SELECT setval('employee_emp_id_seq', (SELECT MAX(emp_id) FROM employee));

INSERT INTO user_role (emp_id, role_id)
SELECT e.emp_id, r.role_id
  FROM (VALUES
    (1001, 'procurement_officer'),
    (1002, 'quality_inspector'),
    (1003, 'supply_chain_manager'),
    (1004, 'equipment_engineer'),
    (1005, 'auditor'),
    (1006, 'quality_inspector')
  ) AS mapping(emp_id, role_name)
  JOIN employee e ON e.emp_id = mapping.emp_id
  JOIN role     r ON r.role_name = mapping.role_name;

INSERT INTO emp_procurement (emp_id, region_portfolio, authorization_limit) VALUES
    (1001, 'EMEA', 500000.00);
INSERT INTO emp_inspector (emp_id, certification_ids, inspection_specialty, digital_stamp_ref) VALUES
    (1002, 'NDT-L2-2022-IT', 'NDT / Dimensional',  'stamp:marco.rossi:v1'),
    (1006, 'ISO-17025-QI-09','Environmental Stress','stamp:nikos.dimitriou:v1');
INSERT INTO emp_auditor (emp_id, regulatory_authority, accreditation_id, audit_scope) VALUES
    (1005, 'EASA', 'EASA-AUD-JP-2025-007', 'external_compliance');

-- ---------------------------------------------------------------------
-- Suppliers
-- ---------------------------------------------------------------------
INSERT INTO supplier (supplier_id, business_name, address, accreditation_status, contact_name, contact_email, contact_phone) VALUES
    (1, 'AeroForge Ltd',        'Unit 12, Toulouse Aero Park, 31000 Toulouse, FR', 'ISO9001, AS9100',  'Pierre Lemaitre',   'pierre@aeroforge.eu',    '+33 5 6100 0001'),
    (2, 'PrecisionWing GmbH',   'Industriestr. 5, 85748 Munich, DE',               'AS9100, NADCAP',   'Lukas Schmidt',     'lukas@precisionwing.de', '+49 89 1000 0002'),
    (3, 'NorthStar Composites', '401 Bay Drive, Toronto ON M5V 3L9, CA',           'ISO9001',          'Riya Patel',        'riya@northstarcomp.ca',  '+1 416 555 0003'),
    (4, 'HellasMetal SA',       '25th km Athens-Corinth Hwy, 19300, GR',           'ISO9001, EN9100',  'Georgia Mavroudi',  'g.mavroudi@hellasmetal.gr','+30 210 5000 004'),
    (5, 'Mitsubishi Tokai Ltd', '3-1 Tokai Industrial, Aichi 476-0003, JP',        'AS9100, JISQ',     'Haruto Saito',      'haruto@mitokai.jp',      '+81 52 900 0005');

SELECT setval('supplier_supplier_id_seq', (SELECT MAX(supplier_id) FROM supplier));

-- ---------------------------------------------------------------------
-- Parts + baseline specs
-- ---------------------------------------------------------------------
INSERT INTO part (part_id, part_name, description, part_category, base_spec_doc_id) VALUES
    (1, 'A320 Fuselage Panel',      'Primary structure panel for A320 fuselage sections', 'fuselage',  NULL),
    (2, 'A320 Wing Rib #5',         'Mid-span wing rib, aluminium 7075-T6',               'wing',      NULL),
    (3, 'CFM56 Turbine Bracket',    'Forged bracket for CFM56 engine mount',              'engine',    NULL),
    (4, 'Composite Skin Panel',     'Carbon-fibre skin panel for leading edge',           'wing',      NULL),
    (5, 'Titanium Fastener Set-M8', 'Aerospace-grade titanium bolts (pack of 50)',        'fasteners', NULL),
    (6, 'Cargo Door Hinge',         'Reinforced hinge for rear cargo bay',                'fuselage',  NULL),
    (7, 'Landing Gear Strut',       'Main landing-gear shock strut',                      'landing',   NULL),
    (8, 'Aileron Actuator Housing', 'Machined aluminium housing for aileron actuator',    'wing',      NULL);

SELECT setval('part_part_id_seq', (SELECT MAX(part_id) FROM part));

INSERT INTO part_baseline_spec (part_id, mechanical_properties, process_details, cad_model_ref, engineering_drawing_ref, prototype_media_ref, baseline_notes) VALUES
    (1, 'Tensile 540 MPa, Yield 470 MPa', 'Heat treat T6, shot peen, anodise', 'cad://A320-FPAN-R3.step', 'drw://A320-FPAN-R3.pdf', 'img://A320-FPAN-R3.jpg', 'Baseline per AeroNetB std S-100'),
    (2, 'Tensile 572 MPa, Yield 503 MPa', 'Machined from 7075 billet',          'cad://WR-05.step',       'drw://WR-05.pdf',        NULL, NULL),
    (3, 'Tensile 980 MPa, Fatigue 10^7 cycles', 'Forged, CNC finished',         'cad://CFM56-BRK.step',   'drw://CFM56-BRK.pdf',    NULL, 'NDT mandatory'),
    (4, 'CFRP quasi-isotropic',          'Autoclave cure, NDT ultrasonic',      'cad://CSK-LE.step',      'drw://CSK-LE.pdf',       NULL, NULL),
    (5, 'Ti-6Al-4V',                     'Rolled threads, passivated',          NULL, NULL, NULL, NULL),
    (6, 'Tensile 620 MPa',               'Forged then CNC',                     'cad://CDH-01.step',      NULL,                     NULL, NULL),
    (7, '300M alloy steel',              'Forged, ground, nitrided',            'cad://LGS-A01.step',     'drw://LGS-A01.pdf',      NULL, 'Critical part - full traceability'),
    (8, 'Al 2024-T3',                    'CNC machined, anodised',              'cad://AAH-02.step',      NULL,                     NULL, NULL);

-- ---------------------------------------------------------------------
-- Supplier-part offerings (variability)
-- ---------------------------------------------------------------------
INSERT INTO supplier_part_offering (supplier_part_id, supplier_id, part_id, supplier_part_code, customisation_summary) VALUES
    (1, 1, 1, 'AF-FPAN-A1', 'Anti-corrosion coating; embedded RFID serialization'),
    (2, 2, 1, 'PW-FPAN-B',  'Reinforced composite layering; shock-sensor packaging'),
    (3, 3, 1, 'NS-FPAN-C',  'Optimised heat-treat; digital-twin sim data on delivery'),
    (4, 2, 2, 'PW-WR05-B',  'Reinforced layering'),
    (5, 4, 3, 'HM-BRK-STD', 'Standard forged, tight tolerance'),
    (6, 5, 3, 'MT-BRK-PREM','Optimised weight variant'),
    (7, 3, 4, 'NS-CSK-LE',  'Digital twin supplied'),
    (8, 4, 5, 'HM-FAST-M8', 'Batch-traced titanium'),
    (9, 1, 6, 'AF-CDH-01',  'Anti-corrosion coating'),
    (10,4, 7, 'HM-LGS-A01', 'Critical - full NDT certified'),
    (11,5, 8, 'MT-AAH-02',  'Machined and anodised');

SELECT setval('supplier_part_offering_supplier_part_id_seq', (SELECT MAX(supplier_part_id) FROM supplier_part_offering));

INSERT INTO supplier_part_feature (supplier_part_id, feature_type, feature_description, feature_data_ref) VALUES
    (1, 'anti_corrosion',    'Cr+3 passivation + epoxy primer', NULL),
    (1, 'rfid',              'UHF RFID embedded lifecycle tag', 'rfid://AF-FPAN-A1'),
    (2, 'composite_layer',   'Extra Kevlar reinforcement',      NULL),
    (2, 'shock_sensor',      'Packaging shock sensor',          NULL),
    (3, 'heat_treatment',    'Tailored T651',                   NULL),
    (3, 'digital_twin',      'Simulation data package',         'dt://NS-FPAN-C/v2'),
    (7, 'digital_twin',      'Simulation data package',         'dt://NS-CSK-LE/v1'),
    (10,'ndt_certified',     'Full NDT certification per AMS',  NULL);

-- ---------------------------------------------------------------------
-- Purchase Orders & lines
-- ---------------------------------------------------------------------
INSERT INTO purchase_order (order_id, supplier_id, order_date, desired_delivery_date, actual_delivery_date, status, created_by_emp_id) VALUES
    (5001, 1, '2026-01-12', '2026-02-15', '2026-02-14', 'completed',  1001),
    (5002, 2, '2026-01-20', '2026-03-01', '2026-03-05', 'completed',  1001),
    (5003, 3, '2026-02-02', '2026-03-20', NULL,         'dispatched', 1001),
    (5004, 4, '2026-02-14', '2026-03-15', '2026-03-13', 'completed',  1001),
    (5005, 5, '2026-02-28', '2026-04-10', NULL,         'confirmed',  1001),
    (5006, 1, '2026-03-05', '2026-04-15', NULL,         'dispatched', 1001),
    (5007, 4, '2026-03-12', '2026-04-05', '2026-04-04', 'delivered',  1001),
    (5008, 3, '2026-03-20', '2026-05-01', NULL,         'placed',     1001),
    (5009, 2, '2026-03-25', '2026-04-25', NULL,         'confirmed',  1001),
    (5010, 5, '2026-04-01', '2026-05-10', NULL,         'placed',     1001);

SELECT setval('purchase_order_order_id_seq', (SELECT MAX(order_id) FROM purchase_order));

INSERT INTO purchase_order_line (order_id, supplier_part_id, quantity) VALUES
    (5001, 1, 20),
    (5002, 2, 15),
    (5002, 4, 30),
    (5003, 3, 12),
    (5003, 7, 10),
    (5004, 5, 50),
    (5004, 8, 200),
    (5005, 6, 8),
    (5005, 11, 25),
    (5006, 1, 10),
    (5006, 9, 40),
    (5007, 10, 4),
    (5008, 3, 10),
    (5009, 2, 20),
    (5010, 11, 30);

-- ---------------------------------------------------------------------
-- Shipments + events
-- ---------------------------------------------------------------------
INSERT INTO shipment (shipment_id, order_id, tracking_number, port_of_entry, shipment_status, dispatched_at, arrived_at) VALUES
    (7001, 5001, 'TRK-AF-001-26', 'Athens Intl',    'delivered',  '2026-02-05 08:00+00', '2026-02-14 16:20+00'),
    (7002, 5002, 'TRK-PW-002-26', 'Munich FRA',     'delivered',  '2026-02-24 06:30+00', '2026-03-05 11:00+00'),
    (7003, 5003, 'TRK-NS-003-26', 'Halifax',        'in_transit', '2026-03-14 09:15+00', NULL),
    (7004, 5004, 'TRK-HM-004-26', 'Piraeus',        'delivered',  '2026-03-05 10:00+00', '2026-03-13 14:00+00'),
    (7005, 5005, 'TRK-MT-005-26', 'Yokohama',       'pending',    NULL,                  NULL),
    (7006, 5006, 'TRK-AF-006-26', 'Athens Intl',    'in_transit', '2026-04-02 07:00+00', NULL),
    (7007, 5006, 'TRK-AF-006B-26','Athens Intl',    'customs',    '2026-04-08 07:30+00', NULL),
    (7008, 5007, 'TRK-HM-007-26', 'Piraeus',        'delivered',  '2026-03-25 09:00+00', '2026-04-04 13:30+00'),
    (7009, 5007, 'TRK-HM-007B-26','Piraeus',        'delivered',  '2026-03-28 10:00+00', '2026-04-04 14:15+00'),
    (7010, 5003, 'TRK-NS-003B-26','Halifax',        'delayed',    '2026-03-18 10:00+00', NULL),
    (7011, 5002, 'TRK-PW-002B-26','Munich FRA',     'delivered',  '2026-02-26 07:00+00', '2026-03-06 10:15+00'),
    (7012, 5004, 'TRK-HM-004B-26','Piraeus',        'delivered',  '2026-03-06 08:30+00', '2026-03-12 15:45+00');

SELECT setval('shipment_shipment_id_seq', (SELECT MAX(shipment_id) FROM shipment));

INSERT INTO shipment_event (shipment_id, event_timestamp, event_type, gps_location, condition_data) VALUES
    (7001, '2026-02-05 08:00+00', 'dispatched',      '43.6047,1.4442',  '{"temperature_c": 19.2, "shock": false}'),
    (7001, '2026-02-10 12:00+00', 'checkpoint',      '41.1579,-8.6291', '{"temperature_c": 22.1, "shock": false}'),
    (7001, '2026-02-14 16:20+00', 'delivered',       '37.9364,23.9445', '{"temperature_c": 18.7, "shock": false}'),
    (7003, '2026-03-14 09:15+00', 'dispatched',      '43.6532,-79.3832','{"temperature_c": 5.1, "shock": false}'),
    (7003, '2026-03-19 11:00+00', 'checkpoint',      '44.6488,-63.5752','{"temperature_c": 6.8, "shock": false}'),
    (7006, '2026-04-02 07:00+00', 'dispatched',      '43.6047,1.4442',  '{"temperature_c": 20.0, "shock": false}'),
    (7006, '2026-04-07 18:00+00', 'condition_alert', '44.8378,-0.5792', '{"temperature_c": 31.2, "shock": true}'),
    (7007, '2026-04-08 07:30+00', 'dispatched',      '43.6047,1.4442',  '{"temperature_c": 19.5, "shock": false}'),
    (7010, '2026-03-18 10:00+00', 'dispatched',      '43.6532,-79.3832','{"temperature_c": 4.9, "shock": false}'),
    (7010, '2026-04-05 08:00+00', 'customs_hold',    '44.6488,-63.5752','{"note":"customs inspection extended"}');

-- ---------------------------------------------------------------------
-- Material batches & traceability
-- ---------------------------------------------------------------------
INSERT INTO material_batch (material_batch_id, origin_supplier_name, material_type, traceability_data_ref) VALUES
    (9001, 'Acciai Speciali Torino',       'Aluminium 7075-T6', 'bat://ast/2026/04'),
    (9002, 'Aubert & Duval',               'Titanium Ti-6Al-4V','bat://ad/2026/03'),
    (9003, 'VSMPO-AVISMA',                 'Titanium Ti-6Al-4V','bat://vsm/2026/02'),
    (9004, 'Toray Composites',             'CFRP prepreg',       'bat://toray/2026/03'),
    (9005, 'ArcelorMittal',                '300M alloy steel',   'bat://am/2026/01'),
    (9006, 'Alcoa',                        'Aluminium 2024-T3',  'bat://alc/2026/03'),
    (9007, 'Constellium',                  'Aluminium 7075-T6',  'bat://con/2026/02');

SELECT setval('material_batch_material_batch_id_seq', (SELECT MAX(material_batch_id) FROM material_batch));

-- ---------------------------------------------------------------------
-- Delivered items
-- ---------------------------------------------------------------------
INSERT INTO delivered_item (delivered_item_id, order_line_id, shipment_id, serial_number, batch_number, delivery_timestamp) VALUES
    (8001,  1, 7001, 'SN-AF-FPAN-26001', 'BATCH-AL-2026-04', '2026-02-14 16:25+00'),
    (8002,  2, 7002, 'SN-PW-WR05-26001', 'BATCH-AL-2026-04', '2026-03-05 11:10+00'),
    (8003,  3, 7002, 'SN-PW-CSK-26001',  'BATCH-CFRP-26-03', '2026-03-05 11:20+00'),
    (8004,  4, 7003, 'SN-NS-BRK-26001',  'BATCH-TI-26-03',   NULL),
    (8005,  5, 7003, 'SN-NS-LGS-26001',  'BATCH-300M-26-01', NULL),
    (8006,  6, 7004, 'SN-HM-FAST-26001', 'BATCH-TI-26-02',   '2026-03-13 14:05+00'),
    (8007,  7, 7012, 'SN-HM-AAH-26001',  'BATCH-AL-26-03',   '2026-03-12 15:50+00'),
    (8008, 10, 7006, 'SN-AF-FPAN-26002', 'BATCH-AL-2026-04', NULL),
    (8009, 11, 7007, 'SN-AF-CDH-26001',  'BATCH-AL-2026-04', NULL),
    (8010, 12, 7008, 'SN-HM-LGS-26001',  'BATCH-300M-26-01', '2026-04-04 13:35+00'),
    (8011, 12, 7008, 'SN-HM-LGS-26002',  'BATCH-300M-26-01', '2026-04-04 13:40+00'),
    (8012, 12, 7009, 'SN-HM-LGS-26003',  'BATCH-300M-26-01', '2026-04-04 14:20+00'),
    (8013, 12, 7009, 'SN-HM-LGS-26004',  'BATCH-300M-26-01', '2026-04-04 14:25+00');

SELECT setval('delivered_item_delivered_item_id_seq', (SELECT MAX(delivered_item_id) FROM delivered_item));

INSERT INTO delivered_item_material (delivered_item_id, material_batch_id) VALUES
    (8001, 9001), (8001, 9007),
    (8002, 9001),
    (8003, 9004),
    (8006, 9002),
    (8007, 9006),
    (8010, 9005), (8011, 9005), (8012, 9005), (8013, 9005);

-- ---------------------------------------------------------------------
-- QC reports + versions
-- ---------------------------------------------------------------------
INSERT INTO qc_report (qc_report_id, delivered_item_id, report_type, current_status) VALUES
    (6001, 8001, 'dimensional',  'approved'),
    (6002, 8002, 'visual',       'approved'),
    (6003, 8003, 'ndt',          'approved'),
    (6004, 8006, 'dimensional',  'approved'),
    (6005, 8007, 'visual',       'approved'),
    (6006, 8010, 'ndt',          'under_review'),
    (6007, 8011, 'ndt',          'failed'),
    (6008, 8012, 'environmental','passed');

SELECT setval('qc_report_qc_report_id_seq', (SELECT MAX(qc_report_id) FROM qc_report));

INSERT INTO qc_report_version (qc_report_id, version_no, created_by_emp_id, result_summary, report_payload_ref) VALUES
    (6001, 1, 1002, 'pass', 'mongo://qc_reports/6001-v1'),
    (6001, 2, 1002, 'pass', 'mongo://qc_reports/6001-v2'),
    (6002, 1, 1002, 'pass', 'mongo://qc_reports/6002-v1'),
    (6003, 1, 1002, 'pass', 'mongo://qc_reports/6003-v1'),
    (6004, 1, 1006, 'pass', 'mongo://qc_reports/6004-v1'),
    (6005, 1, 1006, 'pass', 'mongo://qc_reports/6005-v1'),
    (6006, 1, 1002, 'pending','mongo://qc_reports/6006-v1'),
    (6007, 1, 1002, 'fail', 'mongo://qc_reports/6007-v1'),
    (6007, 2, 1002, 'fail', 'mongo://qc_reports/6007-v2'),
    (6008, 1, 1006, 'pass', 'mongo://qc_reports/6008-v1');

-- ---------------------------------------------------------------------
-- Certifications (some locked = immutable)
-- ---------------------------------------------------------------------
INSERT INTO certification (certification_id, delivered_item_id, qc_report_id, issued_at, approved_at, approved_by_emp_id, certification_doc_ref, is_immutable) VALUES
    (4001, 8001, 6001, '2026-02-15 10:00+00', '2026-02-15 11:30+00', 1002, 'mongo://certifications/CERT-2026-001', TRUE),
    (4002, 8002, 6002, '2026-03-06 09:00+00', '2026-03-06 10:00+00', 1002, 'mongo://certifications/CERT-2026-002', TRUE),
    (4003, 8003, 6003, '2026-03-06 09:30+00', '2026-03-06 10:20+00', 1002, 'mongo://certifications/CERT-2026-003', TRUE),
    (4004, 8006, 6004, '2026-03-14 08:00+00', '2026-03-14 09:00+00', 1006, 'mongo://certifications/CERT-2026-004', TRUE),
    (4005, 8012, 6008, '2026-04-05 10:00+00', NULL,                   NULL, 'mongo://certifications/CERT-2026-005', FALSE);

SELECT setval('certification_certification_id_seq', (SELECT MAX(certification_id) FROM certification));

-- ---------------------------------------------------------------------
-- Equipment + IoT devices + sensor readings
-- ---------------------------------------------------------------------
INSERT INTO equipment (equipment_id, equipment_name, equipment_type, facility) VALUES
    (2001, 'CNC Mill Cell #1',     'cnc_mill',    'Athens Plant'),
    (2002, 'Autoclave #2',         'autoclave',   'Thessaloniki Plant'),
    (2003, 'NDT Scanner Bay',      'ndt_scanner', 'Athens Plant'),
    (2004, 'Cold-chain Container', 'container',   'Mobile Fleet');

SELECT setval('equipment_equipment_id_seq', (SELECT MAX(equipment_id) FROM equipment));

INSERT INTO iot_device (device_id, equipment_id, device_type, assigned_to_type, assigned_to_id, status) VALUES
    (3001, 2001, 'multi',        'equipment', 2001, 'active'),
    (3002, 2002, 'temperature',  'equipment', 2002, 'active'),
    (3003, 2003, 'vibration',    'equipment', 2003, 'active'),
    (3004, 2004, 'gps_tracker',  'shipment',  7003, 'active'),
    (3005, 2004, 'temperature',  'shipment',  7006, 'active'),
    (3006, 2001, 'cycle_counter','equipment', 2001, 'maintenance');

SELECT setval('iot_device_device_id_seq', (SELECT MAX(device_id) FROM iot_device));

INSERT INTO sensor_reading (device_id, ts, temperature_c, vibration_hz, pressure_bar, gps_position, raw_payload_ref) VALUES
    (3001, '2026-04-18 08:00+00', 24.5, 0.28, 1.01, NULL,               'mongo://iot_logs/3001-20260418-0800'),
    (3001, '2026-04-18 09:00+00', 25.1, 0.31, 1.01, NULL,               'mongo://iot_logs/3001-20260418-0900'),
    (3001, '2026-04-18 10:00+00', 25.8, 0.30, 1.02, NULL,               'mongo://iot_logs/3001-20260418-1000'),
    (3001, '2026-04-18 11:00+00', 26.4, 0.33, 1.02, NULL,               'mongo://iot_logs/3001-20260418-1100'),
    (3001, '2026-04-18 12:00+00', 27.0, 0.35, 1.01, NULL,               'mongo://iot_logs/3001-20260418-1200'),
    (3002, '2026-04-18 08:00+00', 178.2, NULL, 5.8,  NULL,              'mongo://iot_logs/3002-20260418-0800'),
    (3002, '2026-04-18 09:00+00', 180.4, NULL, 5.9,  NULL,              'mongo://iot_logs/3002-20260418-0900'),
    (3002, '2026-04-18 10:00+00', 181.1, NULL, 5.9,  NULL,              'mongo://iot_logs/3002-20260418-1000'),
    (3002, '2026-04-18 11:00+00', 195.6, NULL, 6.1,  NULL,              'mongo://iot_logs/3002-20260418-1100'),
    (3003, '2026-04-18 08:00+00', 22.1, 0.42, 1.01, NULL,               'mongo://iot_logs/3003-20260418-0800'),
    (3003, '2026-04-18 09:00+00', 22.3, 0.44, 1.01, NULL,               'mongo://iot_logs/3003-20260418-0900'),
    (3003, '2026-04-18 10:00+00', 22.5, 0.48, 1.01, NULL,               'mongo://iot_logs/3003-20260418-1000'),
    (3003, '2026-04-18 11:00+00', 22.7, 0.81, 1.02, NULL,               'mongo://iot_logs/3003-20260418-1100'),
    (3004, '2026-04-18 08:00+00', NULL, NULL, NULL, '43.6532,-79.3832', 'mongo://iot_logs/3004-20260418-0800'),
    (3004, '2026-04-18 12:00+00', NULL, NULL, NULL, '44.0,-70.0',       'mongo://iot_logs/3004-20260418-1200'),
    (3004, '2026-04-18 16:00+00', NULL, NULL, NULL, '44.6488,-63.5752', 'mongo://iot_logs/3004-20260418-1600'),
    (3005, '2026-04-18 08:00+00', 6.2,  NULL, 1.01, NULL,               'mongo://iot_logs/3005-20260418-0800'),
    (3005, '2026-04-18 10:00+00', 6.5,  NULL, 1.01, NULL,               'mongo://iot_logs/3005-20260418-1000'),
    (3005, '2026-04-18 12:00+00', 7.1,  NULL, 1.01, NULL,               'mongo://iot_logs/3005-20260418-1200'),
    (3005, '2026-04-18 14:00+00', 12.3, NULL, 1.00, NULL,               'mongo://iot_logs/3005-20260418-1400'),
    (3005, '2026-04-18 16:00+00', 31.2, NULL, 1.00, NULL,               'mongo://iot_logs/3005-20260418-1600'),
    (3006, '2026-04-18 08:00+00', NULL, NULL, NULL, NULL,               'mongo://iot_logs/3006-20260418-0800'),
    (3001, '2026-04-19 08:00+00', 24.9, 0.29, 1.01, NULL,               'mongo://iot_logs/3001-20260419-0800'),
    (3001, '2026-04-19 09:00+00', 25.4, 0.32, 1.01, NULL,               'mongo://iot_logs/3001-20260419-0900'),
    (3001, '2026-04-19 10:00+00', 26.0, 0.33, 1.01, NULL,               'mongo://iot_logs/3001-20260419-1000'),
    (3002, '2026-04-19 09:00+00', 179.8, NULL, 5.9, NULL,               'mongo://iot_logs/3002-20260419-0900'),
    (3002, '2026-04-19 10:00+00', 181.0, NULL, 5.9, NULL,               'mongo://iot_logs/3002-20260419-1000'),
    (3003, '2026-04-19 09:00+00', 22.2, 0.43, 1.01, NULL,               'mongo://iot_logs/3003-20260419-0900'),
    (3003, '2026-04-19 10:00+00', 22.4, 0.46, 1.01, NULL,               'mongo://iot_logs/3003-20260419-1000'),
    (3005, '2026-04-19 08:00+00', 6.3,  NULL, 1.01, NULL,               'mongo://iot_logs/3005-20260419-0800');

-- ---------------------------------------------------------------------
-- Seed audit log so auditors see activity on day one
-- ---------------------------------------------------------------------
INSERT INTO audit_log (emp_id, action_type, entity_type, entity_id, outcome) VALUES
    (1001, 'login',    'session',       NULL,   'success'),
    (1001, 'create',   'purchase_order','5001', 'success'),
    (1001, 'create',   'purchase_order','5002', 'success'),
    (1002, 'login',    'session',       NULL,   'success'),
    (1002, 'create',   'qc_report',     '6001', 'success'),
    (1002, 'update',   'qc_report',     '6001', 'success'),
    (1002, 'approve',  'certification', '4001', 'success'),
    (1003, 'login',    'session',       NULL,   'success'),
    (1003, 'view',     'shipment',      '7003', 'success'),
    (1004, 'view',     'iot_device',    '3002', 'success'),
    (1005, 'login',    'session',       NULL,   'success'),
    (1005, 'view',     'certification', '4001', 'success');

-- ---------------------------------------------------------------------
-- End of dml.sql
-- ---------------------------------------------------------------------
