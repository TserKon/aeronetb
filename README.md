# AeroNetB - Aerospace Supply Chain Hybrid Database

**5CM506 Data Driven Systems - Component 2 / Task-2**
**Student:** Konstantinos Tserkezidis (100774713)

AeroNetB is a hybrid PostgreSQL + MongoDB supply-chain system for an aerospace
manufacturer. PostgreSQL (`aeronet` schema) holds structured relational data -
suppliers, purchase orders, shipments, QC headers, certifications, IoT device
inventory, RBAC tables and an immutable audit log. MongoDB (`aeronetsystem`)
holds the matching document payloads - QC measurement arrays, certification
envelopes and IoT sensor telemetry. Both databases are joined at the API layer
through shared integer keys.

---

## Submission layout

```
100774713_DII/
├── 100774713_Logbook.docx      - Logbook / Task-2 report
├── README.md                   - this file
├── sql_scripts/
│   ├── ddl.sql                 - PostgreSQL schema, indexes, triggers, views
│   └── dml.sql                 - Seed data (~4-8 rows per table)
├── mongo_scripts/
│   └── collections.js          - MongoDB collections + validators + seed
├── backend/                    - Node.js / Express REST API
│   ├── server.js
│   ├── package.json
│   ├── .env.example
│   ├── db/         (postgres.js, mongo.js)
│   ├── middleware/ (auth.js, rbac.js)
│   ├── utils/      (audit.js)
│   └── routes/     (auth, suppliers, parts, orders, shipments, qc,
│                    certifications, iot, audit)
└── frontend/
    ├── index.html              - Single-page dashboard
    ├── styles.css
    └── app.js                  - Role-aware tabs, Chart.js visualisations
```

---

## 1. Prerequisites

| Tool       | Version |
|------------|---------|
| Node.js    | 18 LTS or newer |
| npm        | 9 or newer |
| PostgreSQL | 14 or newer (local or Render.com) |
| MongoDB    | 6 or newer (local or Atlas M0) |
| mongosh    | 1.10 or newer |

---

## 2. Local setup

### 2.1 PostgreSQL

```bash
createdb aeronet
psql -d aeronet -f sql_scripts/ddl.sql
psql -d aeronet -f sql_scripts/dml.sql
```

`ddl.sql` creates the `aeronet` schema, 24+ tables, indexes, trigger functions
(`enforce_certification_immutability`, `deny_audit_mutation`) and analytics
views (`v_supplier_kpi`, `v_shipment_overview`). `dml.sql` seeds a small
realistic dataset plus six demo employees with bcrypt password hashes for the
plaintext `Demo123!`.

### 2.2 MongoDB

```bash
mongosh "mongodb://localhost:27017/aeronetsystem" mongo_scripts/collections.js
```

This creates the `qc_reports`, `certifications` and `iot_logs` collections with
JSON-schema validators and inserts seed documents whose `qc_report_id`,
`pg_certification_id` and `device_id` fields line up with the PostgreSQL rows.

### 2.3 Backend

```bash
cd backend
cp .env.example .env              # then edit .env with your own URLs/secret
npm install
npm start
```

The API boots on `http://localhost:4000`. Verify with:

```bash
curl http://localhost:4000/api/health
```

Expected response: `{ "status": "ok", "postgres": {...}, "mongo": {...} }`.

### 2.4 Frontend

Open `frontend/index.html` directly in a browser, or serve the folder with any
static web server. The dashboard will talk to the API at `http://localhost:4000`
(override by editing `API_BASE` at the top of `frontend/app.js`).

---

## 3. Environment variables

`backend/.env.example`:

```
DATABASE_URL=postgresql://user:password@host:5432/aeronet
MONGO_URI=mongodb+srv://user:password@cluster.mongodb.net/aeronetsystem
JWT_SECRET=change-me-to-a-long-random-string
JWT_EXPIRES_IN=8h
PORT=4000
CORS_ORIGIN=*
```

`DATABASE_URL` - any standard `postgres://` URL. SSL is auto-enabled when the
hostname contains `render.com`. `MONGO_URI` - the database name after the final
`/` is used (defaults to `aeronetsystem`).

---

## 4. Demo users

All six employees share the password `Demo123!`. Login uses the `auth_id`
column, not the email.

| auth_id | Name              | Role                  | Notes                 |
|---------|-------------------|-----------------------|-----------------------|
| eleni   | Eleni Papadaki    | procurement_officer   | EMEA buyer            |
| marco   | Marco Rossi       | quality_inspector     | NDT / dimensional     |
| sofia   | Sofia Becker      | supply_chain_manager  | Portfolio owner       |
| james   | James Whitfield   | equipment_engineer    | IoT / autoclave       |
| akira   | Akira Tanaka      | auditor               | EASA auditor          |
| nikos   | Nikos Dimitriou   | quality_inspector     | Environmental         |

Login example:

```bash
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"auth_id":"eleni","password":"Demo123!"}'
```

---

## 5. Role-to-tab map

The dashboard shows different tabs depending on role:

| Role                  | Visible tabs                                                                       |
|-----------------------|------------------------------------------------------------------------------------|
| procurement_officer   | Overview, Suppliers, Parts, Orders, Shipments                                      |
| quality_inspector     | Overview, QC, Certifications                                                       |
| supply_chain_manager  | Overview, Suppliers, Orders, Shipments, QC, Certifications                         |
| equipment_engineer    | Overview, IoT Devices, Alerts                                                      |
| auditor               | Overview, Suppliers, Orders, Shipments, QC, Certifications, IoT Devices, Audit Log |

---

## 6. API endpoint reference (condensed)

| Method | Path                          | Required role                                  |
|--------|-------------------------------|------------------------------------------------|
| POST   | /api/auth/login               | -                                              |
| GET    | /api/suppliers                | any                                            |
| GET    | /api/suppliers/kpi            | any                                            |
| GET    | /api/parts                    | any                                            |
| GET    | /api/orders                   | any                                            |
| POST   | /api/orders                   | procurement_officer, supply_chain_manager      |
| GET    | /api/shipments                | any                                            |
| PATCH  | /api/shipments/:id            | procurement_officer, supply_chain_manager      |
| GET    | /api/qc                       | any                                            |
| GET    | /api/qc/stats/by-supplier     | any                                            |
| POST   | /api/qc                       | quality_inspector                              |
| POST   | /api/qc/:id/versions          | quality_inspector                              |
| GET    | /api/certifications           | any                                            |
| POST   | /api/certifications           | quality_inspector, supply_chain_manager        |
| POST   | /api/certifications/:id/lock  | quality_inspector, supply_chain_manager, auditor |
| GET    | /api/iot/devices              | any                                            |
| GET    | /api/iot/alerts               | any                                            |
| POST   | /api/iot/readings             | equipment_engineer                             |
| GET    | /api/audit                    | auditor                                        |
| GET    | /api/audit/stats              | auditor                                        |

All non-login routes require `Authorization: Bearer <jwt>` headers. 403 is
returned when the role check fails; 409 when a certification is already locked;
400 when enum values are out of range.

---

## 7. Cloud deployment (Render + Atlas)

### PostgreSQL on Render.com

1. Create a new PostgreSQL instance (free tier, `256 MB`).
2. Copy the **External Database URL** into `DATABASE_URL`.
3. Run `ddl.sql` and `dml.sql` via `psql "$EXTERNAL_URL" -f sql_scripts/ddl.sql`
   and the same for dml.

### MongoDB on Atlas

1. Create a free `M0` shared cluster.
2. Whitelist your IP, create a user, copy the SRV URI.
3. Append `/aeronetsystem` to the URI and use it as `MONGO_URI`.
4. Run `mongosh "$MONGO_URI" mongo_scripts/collections.js` to create and seed
   the collections.

### Backend on Render Web Service (optional)

1. New Web Service -> connect to the repository.
2. Build command: `npm install`.
3. Start command: `npm start`.
4. Add `DATABASE_URL`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGIN` in the
   environment tab.

### Frontend

Host `frontend/` on any static host (Render Static Site, Netlify, GitHub
Pages). Edit `API_BASE` in `app.js` to point at the deployed API.

---

## 8. Security and compliance features

- Passwords stored as bcrypt hashes (cost 10).
- JWT auth with configurable expiry; `requireAuth` middleware on every
  non-login route.
- RBAC through `role`, `user_role`, `permission`, `role_permission`; the cache
  refreshes every 60 s.
- Immutable certifications enforced by a PostgreSQL `BEFORE UPDATE/DELETE`
  trigger - `is_immutable=TRUE` causes a raise-exception no matter which client
  issues the write.
- Append-only audit log - a second trigger (`deny_audit_mutation`) rejects any
  `UPDATE` or `DELETE` against `audit_log`. `writeAudit()` is called from every
  mutating endpoint.
- QC versioning - each new version appends a `qc_report_version` row and a new
  Mongo document; the "latest" result is computed by `DISTINCT ON` to avoid
  cached-denormalisation drift.

---

## 9. Troubleshooting

| Symptom                                        | Fix                                                                                    |
|------------------------------------------------|----------------------------------------------------------------------------------------|
| `relation "aeronet.employee" does not exist`   | Run `ddl.sql` against the right database and make sure the psql user can create schemas. |
| Backend reports `degraded` with `postgres` error | Check `DATABASE_URL`, SSL flag for Render instances is auto-enabled.                   |
| Mongo routes return `warning: Mongo unavailable` | Verify `MONGO_URI` and IP whitelisting on Atlas.                                       |
| Certification lock returns 409                 | Row is already `is_immutable=TRUE` - this is the expected guard.                       |
| 401 on every request                           | JWT expired - re-login; or `JWT_SECRET` changed between runs.                          |

---

## 10. Verification checklist

- `node --check` passes on every `.js` file in `backend/` and `frontend/`.
- `mongosh mongo_scripts/collections.js` parses without errors.
- `psql -f sql_scripts/ddl.sql` and `-f sql_scripts/dml.sql` complete without
  warnings.
- `curl http://localhost:4000/api/health` returns `status: "ok"` with both
  databases reporting `ok: true`.
- Logging in as each of the six demo users surfaces the expected tab set.
