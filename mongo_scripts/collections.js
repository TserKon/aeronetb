// =====================================================================
// 5CM506 - Data Driven Systems
// Student: Konstantinos Tserkezidis   ID: 100774713
// File:    collections.js
// Target:  MongoDB Atlas, database "aeronetsystem"
// Purpose: Create qc_reports / certifications / iot_logs collections,
//          add $jsonSchema validators + indexes, and seed sample docs
//          whose foreign IDs match the PostgreSQL dml.sql data.
//
// Run with:  mongosh "mongodb+srv://..." aeronetsystem --file collections.js
//      or open in MongoDB Atlas UI -> mongosh shell and paste.
// =====================================================================

// --- safety: switch to the target DB ---------------------------------
const dbName = 'aeronetsystem';
db = db.getSiblingDB(dbName);

// Drop existing collections to make the script idempotent (demo only)
['qc_reports', 'certifications', 'iot_logs'].forEach(c => {
    if (db.getCollectionNames().includes(c)) db[c].drop();
});

// =====================================================================
// 1. qc_reports
// =====================================================================
db.createCollection('qc_reports', {
    validator: {
        $jsonSchema: {
            bsonType: 'object',
            required: ['qc_report_id', 'delivered_item_id', 'report_type', 'version_no', 'result', 'created_by_emp_id', 'created_at'],
            properties: {
                qc_report_id:       { bsonType: 'int',    description: 'PostgreSQL qc_report.qc_report_id' },
                delivered_item_id:  { bsonType: 'int' },
                part_id:            { bsonType: 'int' },
                report_type:        { enum: ['visual', 'dimensional', 'ndt', 'environmental'] },
                version_no:         { bsonType: 'int', minimum: 1 },
                result:             { enum: ['pass', 'fail', 'pending', 'inconclusive'] },
                created_by_emp_id:  { bsonType: 'int' },
                created_at:         { bsonType: 'date' },
                report_data:        { bsonType: 'object' }
            }
        }
    }
});

db.qc_reports.createIndex({ qc_report_id: 1, version_no: 1 }, { unique: true });
db.qc_reports.createIndex({ delivered_item_id: 1 });
db.qc_reports.createIndex({ report_type: 1, result: 1 });
db.qc_reports.createIndex({ created_at: -1 });

db.qc_reports.insertMany([
    {
        qc_report_id: 6001,
        delivered_item_id: 8001,
        part_id: 1,
        report_type: 'dimensional',
        version_no: 1,
        result: 'pass',
        created_by_emp_id: 1002,
        created_at: ISODate('2026-02-15T09:30:00Z'),
        report_data: {
            measurements: [
                { dimension: 'length', value: 1200.1, unit: 'mm', tolerance: '+/-0.2', status: 'pass' },
                { dimension: 'width',  value: 320.0,  unit: 'mm', tolerance: '+/-0.1', status: 'pass' },
                { dimension: 'thickness', value: 2.02, unit: 'mm', tolerance: '+/-0.02', status: 'pass' }
            ],
            inspector_notes: 'Baseline pass - all dimensions within tolerance.'
        }
    },
    {
        qc_report_id: 6001,
        delivered_item_id: 8001,
        part_id: 1,
        report_type: 'dimensional',
        version_no: 2,
        result: 'pass',
        created_by_emp_id: 1002,
        created_at: ISODate('2026-02-15T11:15:00Z'),
        report_data: {
            measurements: [
                { dimension: 'length', value: 1200.3, unit: 'mm', tolerance: '+/-0.2', status: 'pass' },
                { dimension: 'width',  value: 320.1,  unit: 'mm', tolerance: '+/-0.1', status: 'pass' },
                { dimension: 'thickness', value: 2.03, unit: 'mm', tolerance: '+/-0.02', status: 'pass' }
            ],
            inspector_notes: 'Re-measured after recalibration - final pass.'
        }
    },
    {
        qc_report_id: 6002,
        delivered_item_id: 8002,
        part_id: 2,
        report_type: 'visual',
        version_no: 1,
        result: 'pass',
        created_by_emp_id: 1002,
        created_at: ISODate('2026-03-06T09:10:00Z'),
        report_data: {
            defects_found: 0,
            surface_finish: 'as expected',
            inspector_notes: 'Surface clean, no visible defects.'
        }
    },
    {
        qc_report_id: 6003,
        delivered_item_id: 8003,
        part_id: 4,
        report_type: 'ndt',
        version_no: 1,
        result: 'pass',
        created_by_emp_id: 1002,
        created_at: ISODate('2026-03-06T09:45:00Z'),
        report_data: {
            ndt_method: 'ultrasonic',
            frequency_mhz: 5,
            coverage_pct: 100,
            subsurface_defects: 'none detected',
            inspector_notes: 'All scans clean.'
        }
    },
    {
        qc_report_id: 6004,
        delivered_item_id: 8006,
        part_id: 5,
        report_type: 'dimensional',
        version_no: 1,
        result: 'pass',
        created_by_emp_id: 1006,
        created_at: ISODate('2026-03-14T08:30:00Z'),
        report_data: {
            measurements: [
                { dimension: 'thread_pitch', value: 1.25, unit: 'mm', tolerance: '+/-0.02', status: 'pass' },
                { dimension: 'length',       value: 40.0, unit: 'mm', tolerance: '+/-0.1',  status: 'pass' }
            ],
            sample_size: 10
        }
    },
    {
        qc_report_id: 6005,
        delivered_item_id: 8007,
        part_id: 8,
        report_type: 'visual',
        version_no: 1,
        result: 'pass',
        created_by_emp_id: 1006,
        created_at: ISODate('2026-03-13T09:00:00Z'),
        report_data: { defects_found: 0, anodising_check: 'uniform' }
    },
    {
        qc_report_id: 6006,
        delivered_item_id: 8010,
        part_id: 7,
        report_type: 'ndt',
        version_no: 1,
        result: 'pending',
        created_by_emp_id: 1002,
        created_at: ISODate('2026-04-05T09:30:00Z'),
        report_data: {
            ndt_method: 'ultrasonic + MPI',
            subsurface_defects: 'under review',
            inspector_notes: 'Awaiting second opinion.'
        }
    },
    {
        qc_report_id: 6007,
        delivered_item_id: 8011,
        part_id: 7,
        report_type: 'ndt',
        version_no: 1,
        result: 'fail',
        created_by_emp_id: 1002,
        created_at: ISODate('2026-04-05T10:00:00Z'),
        report_data: {
            ndt_method: 'ultrasonic',
            subsurface_defects: 'crack indication at 48mm depth',
            inspector_notes: 'Reject - send back to supplier.'
        }
    },
    {
        qc_report_id: 6007,
        delivered_item_id: 8011,
        part_id: 7,
        report_type: 'ndt',
        version_no: 2,
        result: 'fail',
        created_by_emp_id: 1002,
        created_at: ISODate('2026-04-05T14:15:00Z'),
        report_data: {
            ndt_method: 'ultrasonic + MPI',
            subsurface_defects: 'confirmed crack at 48mm depth',
            inspector_notes: 'Confirmed failure after MPI verification.'
        }
    },
    {
        qc_report_id: 6008,
        delivered_item_id: 8012,
        part_id: 7,
        report_type: 'environmental',
        version_no: 1,
        result: 'pass',
        created_by_emp_id: 1006,
        created_at: ISODate('2026-04-05T13:00:00Z'),
        report_data: {
            test_chamber_id: 'CHB-07',
            cycles: [
                { temperature_c: -55, duration_h: 4, status: 'pass' },
                { temperature_c:  85, duration_h: 4, status: 'pass' },
                { humidity_pct:   95, temperature_c: 40, duration_h: 24, status: 'pass' }
            ],
            inspector_notes: 'All environmental cycles passed.'
        }
    }
]);

// =====================================================================
// 2. certifications
// =====================================================================
db.createCollection('certifications', {
    validator: {
        $jsonSchema: {
            bsonType: 'object',
            required: ['certification_id', 'delivered_item_id', 'issued_at', 'is_locked'],
            properties: {
                certification_id:   { bsonType: 'string' },
                pg_certification_id:{ bsonType: 'int' },
                delivered_item_id:  { bsonType: 'int' },
                part_id:            { bsonType: 'int' },
                qc_report_id:       { bsonType: 'int' },
                inspector_emp_id:   { bsonType: 'int' },
                issued_at:          { bsonType: 'date' },
                approved_at:        { bsonType: ['date', 'null'] },
                digital_stamp:      { bsonType: 'string' },
                inspector_signature:{ bsonType: 'string' },
                material_traceability:{ bsonType: 'object' },
                is_locked:          { bsonType: 'bool' }
            }
        }
    }
});

db.certifications.createIndex({ certification_id: 1 }, { unique: true });
db.certifications.createIndex({ pg_certification_id: 1 }, { unique: true });
db.certifications.createIndex({ delivered_item_id: 1 });
db.certifications.createIndex({ is_locked: 1 });

db.certifications.insertMany([
    {
        certification_id: 'CERT-2026-001',
        pg_certification_id: 4001,
        delivered_item_id: 8001,
        part_id: 1,
        qc_report_id: 6001,
        inspector_emp_id: 1002,
        issued_at: ISODate('2026-02-15T10:00:00Z'),
        approved_at: ISODate('2026-02-15T11:30:00Z'),
        digital_stamp: 'BASE64_STAMP_MROSSI_20260215',
        inspector_signature: 'BASE64_SIG_MROSSI_20260215',
        material_traceability: {
            batch_id: 'BATCH-AL-2026-04',
            raw_material_origin: 'Italy',
            material_type: 'Aluminium 7075-T6',
            supplier_cert_ref: 'ISO9001-2026-SUP-A'
        },
        is_locked: true
    },
    {
        certification_id: 'CERT-2026-002',
        pg_certification_id: 4002,
        delivered_item_id: 8002,
        part_id: 2,
        qc_report_id: 6002,
        inspector_emp_id: 1002,
        issued_at: ISODate('2026-03-06T09:00:00Z'),
        approved_at: ISODate('2026-03-06T10:00:00Z'),
        digital_stamp: 'BASE64_STAMP_MROSSI_20260306',
        inspector_signature: 'BASE64_SIG_MROSSI_20260306',
        material_traceability: {
            batch_id: 'BATCH-AL-2026-04',
            raw_material_origin: 'Italy',
            material_type: 'Aluminium 7075-T6',
            supplier_cert_ref: 'AS9100-2026-SUP-B'
        },
        is_locked: true
    },
    {
        certification_id: 'CERT-2026-003',
        pg_certification_id: 4003,
        delivered_item_id: 8003,
        part_id: 4,
        qc_report_id: 6003,
        inspector_emp_id: 1002,
        issued_at: ISODate('2026-03-06T09:30:00Z'),
        approved_at: ISODate('2026-03-06T10:20:00Z'),
        digital_stamp: 'BASE64_STAMP_MROSSI_20260306B',
        inspector_signature: 'BASE64_SIG_MROSSI_20260306B',
        material_traceability: {
            batch_id: 'BATCH-CFRP-26-03',
            raw_material_origin: 'Japan',
            material_type: 'CFRP prepreg',
            supplier_cert_ref: 'ISO9001-SUP-C-2026'
        },
        is_locked: true
    },
    {
        certification_id: 'CERT-2026-004',
        pg_certification_id: 4004,
        delivered_item_id: 8006,
        part_id: 5,
        qc_report_id: 6004,
        inspector_emp_id: 1006,
        issued_at: ISODate('2026-03-14T08:00:00Z'),
        approved_at: ISODate('2026-03-14T09:00:00Z'),
        digital_stamp: 'BASE64_STAMP_NDIMITRIOU_20260314',
        inspector_signature: 'BASE64_SIG_NDIMITRIOU_20260314',
        material_traceability: {
            batch_id: 'BATCH-TI-26-02',
            raw_material_origin: 'France',
            material_type: 'Titanium Ti-6Al-4V',
            supplier_cert_ref: 'AS9100-SUP-4-2026'
        },
        is_locked: true
    },
    {
        certification_id: 'CERT-2026-005',
        pg_certification_id: 4005,
        delivered_item_id: 8012,
        part_id: 7,
        qc_report_id: 6008,
        inspector_emp_id: 1006,
        issued_at: ISODate('2026-04-05T10:00:00Z'),
        approved_at: null,
        digital_stamp: '',
        inspector_signature: '',
        material_traceability: {
            batch_id: 'BATCH-300M-26-01',
            raw_material_origin: 'Luxembourg',
            material_type: '300M alloy steel',
            supplier_cert_ref: 'EN9100-SUP-4-2026'
        },
        is_locked: false
    }
]);

// =====================================================================
// 3. iot_logs  (high-volume time-series)
// =====================================================================
db.createCollection('iot_logs', {
    validator: {
        $jsonSchema: {
            bsonType: 'object',
            required: ['device_id', 'timestamp', 'readings'],
            properties: {
                device_id:       { bsonType: 'int' },
                equipment_id:    { bsonType: ['int', 'null'] },
                timestamp:       { bsonType: 'date' },
                readings:        { bsonType: 'object' },
                alert_triggered: { bsonType: 'bool' }
            }
        }
    }
});

db.iot_logs.createIndex({ device_id: 1, timestamp: -1 });
db.iot_logs.createIndex({ alert_triggered: 1, timestamp: -1 });
db.iot_logs.createIndex({ timestamp: -1 });

// Seed IoT logs that mirror the sensor_reading rows in dml.sql
const iotLogs = [
    // CNC mill (device 3001) - 8 samples over 2 days
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-18T08:00:00Z'),
      readings: { temperature_c: 24.5, vibration_hz: 0.28, pressure_bar: 1.01, cycle_count: 4800 }, alert_triggered: false },
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-18T09:00:00Z'),
      readings: { temperature_c: 25.1, vibration_hz: 0.31, pressure_bar: 1.01, cycle_count: 4815 }, alert_triggered: false },
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-18T10:00:00Z'),
      readings: { temperature_c: 25.8, vibration_hz: 0.30, pressure_bar: 1.02, cycle_count: 4832 }, alert_triggered: false },
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-18T11:00:00Z'),
      readings: { temperature_c: 26.4, vibration_hz: 0.33, pressure_bar: 1.02, cycle_count: 4848 }, alert_triggered: false },
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-18T12:00:00Z'),
      readings: { temperature_c: 27.0, vibration_hz: 0.35, pressure_bar: 1.01, cycle_count: 4864 }, alert_triggered: false },
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-19T08:00:00Z'),
      readings: { temperature_c: 24.9, vibration_hz: 0.29, pressure_bar: 1.01, cycle_count: 4912 }, alert_triggered: false },
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-19T09:00:00Z'),
      readings: { temperature_c: 25.4, vibration_hz: 0.32, pressure_bar: 1.01, cycle_count: 4928 }, alert_triggered: false },
    { device_id: 3001, equipment_id: 2001, timestamp: ISODate('2026-04-19T10:00:00Z'),
      readings: { temperature_c: 26.0, vibration_hz: 0.33, pressure_bar: 1.01, cycle_count: 4944 }, alert_triggered: false },

    // Autoclave (device 3002) - one spike triggers an alert
    { device_id: 3002, equipment_id: 2002, timestamp: ISODate('2026-04-18T08:00:00Z'),
      readings: { temperature_c: 178.2, pressure_bar: 5.8 }, alert_triggered: false },
    { device_id: 3002, equipment_id: 2002, timestamp: ISODate('2026-04-18T09:00:00Z'),
      readings: { temperature_c: 180.4, pressure_bar: 5.9 }, alert_triggered: false },
    { device_id: 3002, equipment_id: 2002, timestamp: ISODate('2026-04-18T10:00:00Z'),
      readings: { temperature_c: 181.1, pressure_bar: 5.9 }, alert_triggered: false },
    { device_id: 3002, equipment_id: 2002, timestamp: ISODate('2026-04-18T11:00:00Z'),
      readings: { temperature_c: 195.6, pressure_bar: 6.1 }, alert_triggered: true },
    { device_id: 3002, equipment_id: 2002, timestamp: ISODate('2026-04-19T09:00:00Z'),
      readings: { temperature_c: 179.8, pressure_bar: 5.9 }, alert_triggered: false },
    { device_id: 3002, equipment_id: 2002, timestamp: ISODate('2026-04-19T10:00:00Z'),
      readings: { temperature_c: 181.0, pressure_bar: 5.9 }, alert_triggered: false },

    // NDT scanner (device 3003) - vibration alert
    { device_id: 3003, equipment_id: 2003, timestamp: ISODate('2026-04-18T08:00:00Z'),
      readings: { temperature_c: 22.1, vibration_hz: 0.42 }, alert_triggered: false },
    { device_id: 3003, equipment_id: 2003, timestamp: ISODate('2026-04-18T09:00:00Z'),
      readings: { temperature_c: 22.3, vibration_hz: 0.44 }, alert_triggered: false },
    { device_id: 3003, equipment_id: 2003, timestamp: ISODate('2026-04-18T10:00:00Z'),
      readings: { temperature_c: 22.5, vibration_hz: 0.48 }, alert_triggered: false },
    { device_id: 3003, equipment_id: 2003, timestamp: ISODate('2026-04-18T11:00:00Z'),
      readings: { temperature_c: 22.7, vibration_hz: 0.81 }, alert_triggered: true },
    { device_id: 3003, equipment_id: 2003, timestamp: ISODate('2026-04-19T09:00:00Z'),
      readings: { temperature_c: 22.2, vibration_hz: 0.43 }, alert_triggered: false },
    { device_id: 3003, equipment_id: 2003, timestamp: ISODate('2026-04-19T10:00:00Z'),
      readings: { temperature_c: 22.4, vibration_hz: 0.46 }, alert_triggered: false },

    // GPS tracker on shipment 7003 (device 3004)
    { device_id: 3004, equipment_id: 2004, timestamp: ISODate('2026-04-18T08:00:00Z'),
      readings: { gps: { lat: 43.6532, lon: -79.3832 } }, alert_triggered: false },
    { device_id: 3004, equipment_id: 2004, timestamp: ISODate('2026-04-18T12:00:00Z'),
      readings: { gps: { lat: 44.0, lon: -70.0 } }, alert_triggered: false },
    { device_id: 3004, equipment_id: 2004, timestamp: ISODate('2026-04-18T16:00:00Z'),
      readings: { gps: { lat: 44.6488, lon: -63.5752 } }, alert_triggered: false },

    // Cold-chain container (device 3005) - temperature breach at 16:00
    { device_id: 3005, equipment_id: 2004, timestamp: ISODate('2026-04-18T08:00:00Z'),
      readings: { temperature_c: 6.2 }, alert_triggered: false },
    { device_id: 3005, equipment_id: 2004, timestamp: ISODate('2026-04-18T10:00:00Z'),
      readings: { temperature_c: 6.5 }, alert_triggered: false },
    { device_id: 3005, equipment_id: 2004, timestamp: ISODate('2026-04-18T12:00:00Z'),
      readings: { temperature_c: 7.1 }, alert_triggered: false },
    { device_id: 3005, equipment_id: 2004, timestamp: ISODate('2026-04-18T14:00:00Z'),
      readings: { temperature_c: 12.3 }, alert_triggered: false },
    { device_id: 3005, equipment_id: 2004, timestamp: ISODate('2026-04-18T16:00:00Z'),
      readings: { temperature_c: 31.2 }, alert_triggered: true },
    { device_id: 3005, equipment_id: 2004, timestamp: ISODate('2026-04-19T08:00:00Z'),
      readings: { temperature_c: 6.3 }, alert_triggered: false },

    // Cycle counter (device 3006)
    { device_id: 3006, equipment_id: 2001, timestamp: ISODate('2026-04-18T08:00:00Z'),
      readings: { cycle_count: 18450 }, alert_triggered: false }
];

db.iot_logs.insertMany(iotLogs);

// =====================================================================
// Summary
// =====================================================================
print('qc_reports:    ' + db.qc_reports.countDocuments());
print('certifications:' + db.certifications.countDocuments());
print('iot_logs:      ' + db.iot_logs.countDocuments());
print('Done. Collections seeded and indexed.');
