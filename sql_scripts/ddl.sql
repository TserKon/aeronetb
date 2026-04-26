-- =====================================================================
-- 5CM506 - Data Driven Systems
-- Student: Konstantinos Tserkezidis   ID: 100774713
-- File:    ddl.sql
-- Target:  PostgreSQL 15+ (Render.com free tier)
-- Purpose: Refined relational schema for AeroNetB Supply Chain System
-- =====================================================================

-- Clean rebuild
DROP SCHEMA IF EXISTS aeronet CASCADE;
CREATE SCHEMA aeronet;
SET search_path TO aeronet, public;

-- ---------------------------------------------------------------------
-- 1. CORE MASTER DATA
-- ---------------------------------------------------------------------

CREATE TABLE supplier (
    supplier_id          SERIAL PRIMARY KEY,
    business_name        VARCHAR(150) NOT NULL,
    address              VARCHAR(300),
    accreditation_status VARCHAR(60),           -- e.g. "ISO9001, AS9100"
    contact_name         VARCHAR(120),
    contact_email        VARCHAR(150),
    contact_phone        VARCHAR(40),
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_supplier_name UNIQUE (business_name),
    CONSTRAINT ck_supplier_email CHECK (contact_email IS NULL OR contact_email LIKE '%@%')
);

CREATE TABLE part (
    part_id       SERIAL PRIMARY KEY,
    part_name     VARCHAR(150) NOT NULL,
    description   TEXT,
    part_category VARCHAR(80),
    base_spec_doc_id VARCHAR(48),               -- optional MongoDB _id for rich spec payload
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_part_category ON part(part_category);

CREATE TABLE part_baseline_spec (
    baseline_spec_id       SERIAL PRIMARY KEY,
    part_id                INTEGER NOT NULL REFERENCES part(part_id) ON DELETE CASCADE,
    mechanical_properties  TEXT,
    process_details        TEXT,
    cad_model_ref          VARCHAR(255),
    engineering_drawing_ref VARCHAR(255),
    prototype_media_ref    VARCHAR(255),
    baseline_notes         TEXT,
    CONSTRAINT uq_part_baseline UNIQUE (part_id)
);

-- ---------------------------------------------------------------------
-- 2. SUPPLIER-PART VARIABILITY
-- ---------------------------------------------------------------------

CREATE TABLE supplier_part_offering (
    supplier_part_id     SERIAL PRIMARY KEY,
    supplier_id          INTEGER NOT NULL REFERENCES supplier(supplier_id)    ON DELETE RESTRICT,
    part_id              INTEGER NOT NULL REFERENCES part(part_id)            ON DELETE RESTRICT,
    supplier_part_code   VARCHAR(60) NOT NULL,
    customisation_summary TEXT,
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_supplier_part UNIQUE (supplier_id, part_id)
);
CREATE INDEX idx_spo_supplier ON supplier_part_offering(supplier_id);
CREATE INDEX idx_spo_part     ON supplier_part_offering(part_id);

CREATE TABLE supplier_part_feature (
    feature_id           SERIAL PRIMARY KEY,
    supplier_part_id     INTEGER NOT NULL REFERENCES supplier_part_offering(supplier_part_id) ON DELETE CASCADE,
    feature_type         VARCHAR(80) NOT NULL,  -- e.g. 'anti_corrosion', 'rfid', 'composite_layering'
    feature_description  TEXT,
    feature_data_ref     VARCHAR(255)
);
CREATE INDEX idx_feature_spo ON supplier_part_feature(supplier_part_id);

-- ---------------------------------------------------------------------
-- 3. PEOPLE & RBAC
--    'USER' is a reserved word in SQL, so we use 'employee'.
-- ---------------------------------------------------------------------

CREATE TABLE employee (
    emp_id         SERIAL PRIMARY KEY,
    full_name      VARCHAR(120) NOT NULL,
    job_title      VARCHAR(80),
    department     VARCHAR(80),
    email          VARCHAR(150) NOT NULL,
    phone          VARCHAR(40),
    auth_id        VARCHAR(80) NOT NULL,                 -- login username
    password_hash  VARCHAR(255) NOT NULL,                -- bcrypt hash
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_emp_auth  UNIQUE (auth_id),
    CONSTRAINT uq_emp_email UNIQUE (email)
);

CREATE TABLE role (
    role_id     SERIAL PRIMARY KEY,
    role_name   VARCHAR(50) NOT NULL UNIQUE    -- procurement_officer, quality_inspector, supply_chain_manager, equipment_engineer, auditor
);

CREATE TABLE user_role (
    user_role_id SERIAL PRIMARY KEY,
    emp_id       INTEGER NOT NULL REFERENCES employee(emp_id) ON DELETE CASCADE,
    role_id      INTEGER NOT NULL REFERENCES role(role_id)    ON DELETE RESTRICT,
    assigned_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_role UNIQUE (emp_id, role_id)
);

CREATE TABLE permission (
    permission_id    SERIAL PRIMARY KEY,
    permission_name  VARCHAR(80) NOT NULL UNIQUE,  -- e.g. 'supplier.read', 'order.write', 'qc.approve'
    scope            VARCHAR(40) NOT NULL          -- read | write | approve | audit
);

CREATE TABLE role_permission (
    role_permission_id SERIAL PRIMARY KEY,
    role_id            INTEGER NOT NULL REFERENCES role(role_id)             ON DELETE CASCADE,
    permission_id      INTEGER NOT NULL REFERENCES permission(permission_id) ON DELETE CASCADE,
    CONSTRAINT uq_role_permission UNIQUE (role_id, permission_id)
);

-- Role-specific extensions (optional 1:1 tables, kept minimal for demo)
CREATE TABLE emp_procurement (
    emp_id              INTEGER PRIMARY KEY REFERENCES employee(emp_id) ON DELETE CASCADE,
    region_portfolio    VARCHAR(120),
    authorization_limit NUMERIC(12,2) DEFAULT 0
);

CREATE TABLE emp_inspector (
    emp_id                 INTEGER PRIMARY KEY REFERENCES employee(emp_id) ON DELETE CASCADE,
    certification_ids      VARCHAR(255),
    inspection_specialty   VARCHAR(120),
    digital_stamp_ref      VARCHAR(255)
);

CREATE TABLE emp_auditor (
    emp_id               INTEGER PRIMARY KEY REFERENCES employee(emp_id) ON DELETE CASCADE,
    regulatory_authority VARCHAR(120),
    accreditation_id     VARCHAR(80),
    audit_scope          VARCHAR(120)
);

-- ---------------------------------------------------------------------
-- 4. PROCUREMENT & LOGISTICS
-- ---------------------------------------------------------------------

CREATE TABLE purchase_order (
    order_id             SERIAL PRIMARY KEY,
    supplier_id          INTEGER NOT NULL REFERENCES supplier(supplier_id) ON DELETE RESTRICT,
    order_date           DATE NOT NULL DEFAULT CURRENT_DATE,
    desired_delivery_date DATE,
    actual_delivery_date DATE,
    status               VARCHAR(20) NOT NULL DEFAULT 'placed',
    created_by_emp_id    INTEGER NOT NULL REFERENCES employee(emp_id) ON DELETE RESTRICT,
    CONSTRAINT ck_order_status CHECK (status IN ('placed','confirmed','dispatched','delivered','completed','cancelled')),
    CONSTRAINT ck_order_dates CHECK (desired_delivery_date IS NULL OR desired_delivery_date >= order_date)
);
CREATE INDEX idx_po_supplier ON purchase_order(supplier_id);
CREATE INDEX idx_po_status   ON purchase_order(status);
CREATE INDEX idx_po_creator  ON purchase_order(created_by_emp_id);

CREATE TABLE purchase_order_line (
    order_line_id     SERIAL PRIMARY KEY,
    order_id          INTEGER NOT NULL REFERENCES purchase_order(order_id)            ON DELETE CASCADE,
    supplier_part_id  INTEGER NOT NULL REFERENCES supplier_part_offering(supplier_part_id) ON DELETE RESTRICT,
    quantity          INTEGER NOT NULL CHECK (quantity > 0),
    CONSTRAINT uq_order_line UNIQUE (order_id, supplier_part_id)
);
CREATE INDEX idx_pol_order ON purchase_order_line(order_id);

CREATE TABLE shipment (
    shipment_id      SERIAL PRIMARY KEY,
    order_id         INTEGER NOT NULL REFERENCES purchase_order(order_id) ON DELETE RESTRICT,
    tracking_number  VARCHAR(60) NOT NULL UNIQUE,
    port_of_entry    VARCHAR(120),
    shipment_status  VARCHAR(20) NOT NULL DEFAULT 'in_transit',
    dispatched_at    TIMESTAMPTZ,
    arrived_at       TIMESTAMPTZ,
    CONSTRAINT ck_shipment_status CHECK (shipment_status IN ('pending','in_transit','customs','delivered','delayed','lost'))
);
CREATE INDEX idx_shipment_order  ON shipment(order_id);
CREATE INDEX idx_shipment_status ON shipment(shipment_status);

CREATE TABLE shipment_event (
    shipment_event_id SERIAL PRIMARY KEY,
    shipment_id       INTEGER NOT NULL REFERENCES shipment(shipment_id) ON DELETE CASCADE,
    event_timestamp   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event_type        VARCHAR(40) NOT NULL,   -- checkpoint, customs_cleared, condition_alert, etc.
    gps_location      VARCHAR(80),            -- "lat,lon"
    condition_data    JSONB                   -- {"temperature_c": 6.2, "shock": false, ...}
);
CREATE INDEX idx_shipment_event_sid ON shipment_event(shipment_id);
CREATE INDEX idx_shipment_event_ts  ON shipment_event(event_timestamp DESC);

-- ---------------------------------------------------------------------
-- 5. DELIVERED ITEMS, QC, CERTIFICATION, MATERIAL BATCH
-- ---------------------------------------------------------------------

CREATE TABLE delivered_item (
    delivered_item_id SERIAL PRIMARY KEY,
    order_line_id     INTEGER NOT NULL REFERENCES purchase_order_line(order_line_id) ON DELETE RESTRICT,
    shipment_id       INTEGER NOT NULL REFERENCES shipment(shipment_id)              ON DELETE RESTRICT,
    serial_number     VARCHAR(80),
    batch_number      VARCHAR(80),
    delivery_timestamp TIMESTAMPTZ,   -- NULL = shipment dispatched but item not yet physically delivered
    CONSTRAINT uq_delivered_serial UNIQUE (serial_number)
);
CREATE INDEX idx_di_order_line ON delivered_item(order_line_id);
CREATE INDEX idx_di_shipment   ON delivered_item(shipment_id);

CREATE TABLE material_batch (
    material_batch_id  SERIAL PRIMARY KEY,
    origin_supplier_name VARCHAR(150),
    material_type      VARCHAR(80),
    traceability_data_ref VARCHAR(255)
);

CREATE TABLE delivered_item_material (
    delivered_item_material_id SERIAL PRIMARY KEY,
    delivered_item_id  INTEGER NOT NULL REFERENCES delivered_item(delivered_item_id) ON DELETE CASCADE,
    material_batch_id  INTEGER NOT NULL REFERENCES material_batch(material_batch_id) ON DELETE RESTRICT,
    CONSTRAINT uq_dim UNIQUE (delivered_item_id, material_batch_id)
);

CREATE TABLE qc_report (
    qc_report_id      SERIAL PRIMARY KEY,
    delivered_item_id INTEGER NOT NULL REFERENCES delivered_item(delivered_item_id) ON DELETE RESTRICT,
    report_type       VARCHAR(40) NOT NULL,  -- visual, dimensional, ndt, environmental
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    current_status    VARCHAR(20) NOT NULL DEFAULT 'draft',
    CONSTRAINT ck_qc_report_type   CHECK (report_type IN ('visual','dimensional','ndt','environmental')),
    CONSTRAINT ck_qc_report_status CHECK (current_status IN ('draft','under_review','passed','failed','approved'))
);
CREATE INDEX idx_qcr_delivered ON qc_report(delivered_item_id);
CREATE INDEX idx_qcr_status    ON qc_report(current_status);

CREATE TABLE qc_report_version (
    qc_report_version_id SERIAL PRIMARY KEY,
    qc_report_id         INTEGER NOT NULL REFERENCES qc_report(qc_report_id) ON DELETE CASCADE,
    version_no           INTEGER NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by_emp_id    INTEGER NOT NULL REFERENCES employee(emp_id) ON DELETE RESTRICT,
    result_summary       VARCHAR(30) NOT NULL,   -- pass, fail, pending
    report_payload_ref   VARCHAR(48),            -- MongoDB _id of qc_reports document
    CONSTRAINT uq_qcv_version UNIQUE (qc_report_id, version_no),
    CONSTRAINT ck_qcv_result CHECK (result_summary IN ('pass','fail','pending','inconclusive'))
);
CREATE INDEX idx_qcv_report ON qc_report_version(qc_report_id);

CREATE TABLE certification (
    certification_id      SERIAL PRIMARY KEY,
    delivered_item_id     INTEGER NOT NULL REFERENCES delivered_item(delivered_item_id) ON DELETE RESTRICT,
    qc_report_id          INTEGER REFERENCES qc_report(qc_report_id) ON DELETE SET NULL,
    issued_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    approved_at           TIMESTAMPTZ,
    approved_by_emp_id    INTEGER REFERENCES employee(emp_id) ON DELETE RESTRICT,
    certification_doc_ref VARCHAR(48),     -- MongoDB _id of certifications document
    is_immutable          BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_cert_delivered ON certification(delivered_item_id);
CREATE INDEX idx_cert_approver  ON certification(approved_by_emp_id);

-- Trigger: once is_immutable is TRUE, lock the row (no updates or deletes).
CREATE OR REPLACE FUNCTION enforce_certification_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF (TG_OP = 'UPDATE' AND OLD.is_immutable = TRUE) THEN
        RAISE EXCEPTION 'Certification % is locked and cannot be modified', OLD.certification_id;
    END IF;
    IF (TG_OP = 'DELETE' AND OLD.is_immutable = TRUE) THEN
        RAISE EXCEPTION 'Certification % is locked and cannot be deleted', OLD.certification_id;
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cert_immutable_u
BEFORE UPDATE ON certification
FOR EACH ROW EXECUTE FUNCTION enforce_certification_immutability();

CREATE TRIGGER trg_cert_immutable_d
BEFORE DELETE ON certification
FOR EACH ROW EXECUTE FUNCTION enforce_certification_immutability();

-- ---------------------------------------------------------------------
-- 6. EQUIPMENT & IoT
-- ---------------------------------------------------------------------

CREATE TABLE equipment (
    equipment_id   SERIAL PRIMARY KEY,
    equipment_name VARCHAR(120) NOT NULL,
    equipment_type VARCHAR(60),
    facility       VARCHAR(120)
);

CREATE TABLE iot_device (
    device_id        SERIAL PRIMARY KEY,
    equipment_id     INTEGER REFERENCES equipment(equipment_id) ON DELETE SET NULL,
    device_type      VARCHAR(60) NOT NULL,   -- temperature, vibration, gps_tracker, multi
    assigned_to_type VARCHAR(20) NOT NULL,   -- 'equipment' | 'shipment'
    assigned_to_id   INTEGER,
    status           VARCHAR(20) NOT NULL DEFAULT 'active',
    CONSTRAINT ck_dev_status CHECK (status IN ('active','inactive','maintenance','retired')),
    CONSTRAINT ck_dev_assigned CHECK (assigned_to_type IN ('equipment','shipment'))
);
CREATE INDEX idx_dev_equipment ON iot_device(equipment_id);

-- A lightweight relational projection of sensor readings; the full JSON
-- payload lives in MongoDB iot_logs (linked via raw_payload_ref).
CREATE TABLE sensor_reading (
    reading_id      BIGSERIAL PRIMARY KEY,
    device_id       INTEGER NOT NULL REFERENCES iot_device(device_id) ON DELETE CASCADE,
    ts              TIMESTAMPTZ NOT NULL,
    temperature_c   NUMERIC(6,2),
    vibration_hz    NUMERIC(6,2),
    pressure_bar    NUMERIC(6,2),
    gps_position    VARCHAR(60),             -- "lat,lon"
    raw_payload_ref VARCHAR(48)              -- MongoDB iot_logs _id
);
CREATE INDEX idx_sr_device_ts ON sensor_reading(device_id, ts DESC);

-- ---------------------------------------------------------------------
-- 7. AUDIT LOG (insert-only by convention; enforced in app layer + trigger)
-- ---------------------------------------------------------------------

CREATE TABLE audit_log (
    audit_id    BIGSERIAL PRIMARY KEY,
    emp_id      INTEGER NOT NULL REFERENCES employee(emp_id) ON DELETE RESTRICT,
    action_type VARCHAR(30) NOT NULL,   -- view, create, update, approve, export, login, login_fail
    entity_type VARCHAR(60) NOT NULL,
    entity_id   VARCHAR(60),
    ts          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    outcome     VARCHAR(20) NOT NULL DEFAULT 'success',
    CONSTRAINT ck_audit_outcome CHECK (outcome IN ('success','failure','denied'))
);
CREATE INDEX idx_audit_emp  ON audit_log(emp_id);
CREATE INDEX idx_audit_ts   ON audit_log(ts DESC);
CREATE INDEX idx_audit_type ON audit_log(action_type, entity_type);

CREATE OR REPLACE FUNCTION deny_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_log rows are immutable (insert-only)';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();

-- ---------------------------------------------------------------------
-- 8. HELPER VIEWS FOR THE DASHBOARD
-- ---------------------------------------------------------------------

CREATE OR REPLACE VIEW v_supplier_kpi AS
SELECT
    s.supplier_id,
    s.business_name,
    COUNT(DISTINCT po.order_id)                              AS total_orders,
    COUNT(DISTINCT CASE WHEN po.status = 'completed' THEN po.order_id END) AS completed_orders,
    ROUND(100.0 * COUNT(DISTINCT CASE
         WHEN po.actual_delivery_date IS NOT NULL
          AND po.actual_delivery_date <= po.desired_delivery_date
         THEN po.order_id END)
       / NULLIF(COUNT(DISTINCT CASE WHEN po.actual_delivery_date IS NOT NULL THEN po.order_id END), 0), 2)
                                                             AS on_time_delivery_pct,
    COUNT(DISTINCT qr.qc_report_id)                          AS total_qc_reports,
    COUNT(DISTINCT CASE WHEN qrv.result_summary = 'fail' THEN qr.qc_report_id END) AS failed_qc_reports
FROM supplier s
LEFT JOIN purchase_order po        ON po.supplier_id = s.supplier_id
LEFT JOIN purchase_order_line pol  ON pol.order_id   = po.order_id
LEFT JOIN delivered_item di        ON di.order_line_id = pol.order_line_id
LEFT JOIN qc_report qr             ON qr.delivered_item_id = di.delivered_item_id
LEFT JOIN qc_report_version qrv    ON qrv.qc_report_id = qr.qc_report_id
GROUP BY s.supplier_id, s.business_name;

CREATE OR REPLACE VIEW v_shipment_overview AS
SELECT
    sh.shipment_id,
    sh.tracking_number,
    sh.shipment_status,
    po.order_id,
    po.desired_delivery_date,
    po.actual_delivery_date,
    s.business_name AS supplier_name,
    (po.desired_delivery_date < CURRENT_DATE
        AND sh.shipment_status NOT IN ('delivered')) AS is_delayed
FROM shipment sh
JOIN purchase_order po ON po.order_id = sh.order_id
JOIN supplier s        ON s.supplier_id = po.supplier_id;

-- ---------------------------------------------------------------------
-- End of ddl.sql
-- ---------------------------------------------------------------------
