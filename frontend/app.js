/* AeroNetB dashboard - vanilla JS front-end.
 * Single-page: login -> role-aware navigation -> per-role views with Chart.js.
 * Field names match the aeronet PostgreSQL schema and the API in ../backend.
 */
'use strict';

// ---------- tiny state ----------
const state = {
    apiBase: localStorage.getItem('aeronet.api') || (location.hostname === 'localhost' || location.protocol === 'file:' ? 'http://localhost:4000' : 'https://aeronetb-api.onrender.com'),
    token:   localStorage.getItem('aeronet.token') || null,
    user:    JSON.parse(localStorage.getItem('aeronet.user') || 'null'),
    charts:  {}
};

// ---------- DOM helpers ----------
const $  = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') n.className = v;
        else if (k === 'html') n.innerHTML = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v);
    }
    for (const k of kids.flat()) {
        if (k == null) continue;
        n.append(k.nodeType ? k : document.createTextNode(k));
    }
    return n;
};
const fmtDate = (d) => (d ? new Date(d).toISOString().slice(0, 16).replace('T', ' ') : '-');
const fmtPct  = (n) => (n == null ? '-' : `${Number(n).toFixed(1)}%`);
const pill    = (txt, cls) => `<span class="pill ${cls || (txt || '').toLowerCase()}">${txt || '-'}</span>`;

function destroyCharts() {
    Object.values(state.charts).forEach((c) => { try { c.destroy(); } catch {} });
    state.charts = {};
}

// ---------- API ----------
async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    const res = await fetch(state.apiBase + path, { ...opts, headers });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
}

// ---------- LOGIN ----------
$('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#login-err').textContent = '';
    state.apiBase = $('#f-api').value.trim().replace(/\/$/, '');
    localStorage.setItem('aeronet.api', state.apiBase);
    try {
        const out = await api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({
                username: $('#f-username').value.trim(),
                password: $('#f-password').value
            })
        });
        state.token = out.token;
        state.user  = out.user;
        localStorage.setItem('aeronet.token', state.token);
        localStorage.setItem('aeronet.user',  JSON.stringify(state.user));
        enterApp();
    } catch (err) {
        $('#login-err').textContent = err.message || 'Login failed';
    }
});

$('#logout').addEventListener('click', () => {
    localStorage.removeItem('aeronet.token');
    localStorage.removeItem('aeronet.user');
    state.token = null;
    state.user  = null;
    destroyCharts();
    $('#app-view').classList.add('hidden');
    $('#login-view').classList.remove('hidden');
});

// ---------- NAV ----------
const NAV_FOR_ROLE = {
    procurement_officer:   ['overview', 'orders', 'shipments', 'suppliers', 'parts'],
    quality_inspector:     ['overview', 'qc', 'certifications', 'shipments'],
    supply_chain_manager:  ['overview', 'suppliers', 'orders', 'shipments', 'qc'],
    equipment_engineer:    ['overview', 'iot', 'alerts'],
    auditor:               ['overview', 'audit', 'certifications', 'qc']
};

function tabsForUser(user) {
    const set = new Set(['overview']);
    for (const role of user.roles || []) (NAV_FOR_ROLE[role] || []).forEach((t) => set.add(t));
    return Array.from(set);
}

function enterApp() {
    $('#login-view').classList.add('hidden');
    $('#app-view').classList.remove('hidden');
    $('#who').textContent = `${state.user.full_name} (${(state.user.roles || []).join(', ')})`;

    const tabs = tabsForUser(state.user);
    const nav = $('#nav-tabs');
    nav.innerHTML = '';
    tabs.forEach((t) => {
        const b = el('button', { 'data-tab': t, onclick: () => showTab(t) }, pretty(t));
        nav.appendChild(b);
    });
    showTab(tabs[0] || 'overview');
}

function pretty(t) { return t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' '); }

function showTab(t) {
    document.querySelectorAll('#nav-tabs button').forEach((b) =>
        b.classList.toggle('active', b.dataset.tab === t));
    destroyCharts();
    const c = $('#content');
    c.innerHTML = '<p class="small">Loading ...</p>';
    const fn = VIEWS[t];
    if (fn) fn(c).catch((e) => { c.innerHTML = `<div class="err-banner">${e.message}</div>`; });
    else c.innerHTML = `<div class="err-banner">Unknown tab ${t}</div>`;
}

if (state.token && state.user) enterApp();
else { $('#f-api').value = state.apiBase; }

// =====================================================================
// VIEWS
// =====================================================================
const VIEWS = {};

// -------- OVERVIEW --------
VIEWS.overview = async (c) => {
    c.innerHTML = `<h2>Overview</h2><div class="grid" id="kpi"></div>
                   <div class="chart-row">
                       <div class="chart-wrap"><canvas id="ch1"></canvas></div>
                       <div class="chart-wrap"><canvas id="ch2"></canvas></div>
                   </div>`;
    const kpi = $('#kpi');
    const [orders, shipments, qcStats, alerts] = await Promise.all([
        api('/api/orders').catch(() => []),
        api('/api/shipments').catch(() => []),
        api('/api/qc/stats/by-supplier').catch(() => []),
        api('/api/iot/alerts').catch(() => [])
    ]);

    const totalOrders = orders.length;
    const openOrders  = orders.filter((o) => ['placed', 'confirmed', 'dispatched'].includes(o.status)).length;
    const inTransit   = shipments.filter((s) => ['in_transit', 'customs'].includes(s.shipment_status)).length;
    const totalQc     = qcStats.reduce((a, b) => a + Number(b.total_reports || 0), 0);
    const passedQc    = qcStats.reduce((a, b) => a + Number(b.pass_count || 0), 0);
    const qcPassRate  = totalQc ? (passedQc / totalQc) * 100 : 0;

    kpi.append(
        card('Purchase Orders', totalOrders, `${openOrders} open`),
        card('Shipments in transit', inTransit, `of ${shipments.length} total`),
        card('QC pass rate', fmtPct(qcPassRate), `${totalQc} reports`),
        card('IoT alerts (7d)', alerts.length, `${shipments.filter(s => s.is_delayed).length} delayed ships`)
    );

    const byStatus = group(orders, 'status');
    state.charts.ch1 = new Chart($('#ch1'), {
        type: 'doughnut',
        data: {
            labels: Object.keys(byStatus),
            datasets: [{
                data: Object.values(byStatus).map((r) => r.length),
                backgroundColor: ['#1e4d8c', '#3d82c9', '#7ab4e8', '#f4b400', '#b4202a', '#6cab56', '#8a6fbf']
            }]
        },
        options: { plugins: { title: { display: true, text: 'Purchase orders by status' } } }
    });
    state.charts.ch2 = new Chart($('#ch2'), {
        type: 'bar',
        data: {
            labels: qcStats.map((s) => s.supplier_name),
            datasets: [
                { label: 'Pass',         data: qcStats.map((s) => +s.pass_count),         backgroundColor: '#1a6e2e' },
                { label: 'Pending',      data: qcStats.map((s) => +s.pending_count),      backgroundColor: '#f4b400' },
                { label: 'Inconclusive', data: qcStats.map((s) => +s.inconclusive_count), backgroundColor: '#8a6fbf' },
                { label: 'Fail',         data: qcStats.map((s) => +s.fail_count),         backgroundColor: '#b4202a' }
            ]
        },
        options: {
            responsive: true,
            scales: { x: { stacked: true }, y: { stacked: true } },
            plugins: { title: { display: true, text: 'QC outcomes by supplier (latest version)' } }
        }
    });
};

// -------- SUPPLIERS --------
VIEWS.suppliers = async (c) => {
    c.innerHTML = `<h2>Suppliers &amp; KPIs</h2>
                   <div class="chart-row">
                     <div class="chart-wrap"><canvas id="sup-chart"></canvas></div>
                   </div>
                   <div id="sup-tbl"></div>`;
    const kpis = await api('/api/suppliers/kpi');
    const headers = ['Supplier', 'Total orders', 'Completed', 'On-time %', 'QC reports', 'QC fails'];
    const rows = kpis.map((k) => [
        k.business_name, k.total_orders, k.completed_orders,
        fmtPct(k.on_time_delivery_pct), k.total_qc_reports, k.failed_qc_reports
    ]);
    $('#sup-tbl').appendChild(table(headers, rows));

    state.charts.sup = new Chart($('#sup-chart'), {
        type: 'bar',
        data: {
            labels: kpis.map((k) => k.business_name),
            datasets: [
                { label: 'On-time %', data: kpis.map((k) => +k.on_time_delivery_pct || 0), backgroundColor: '#1e4d8c' },
                { label: 'Orders',    data: kpis.map((k) => +k.total_orders || 0),         backgroundColor: '#7ab4e8', yAxisID: 'y2' }
            ]
        },
        options: {
            plugins: { title: { display: true, text: 'Supplier performance' } },
            scales: {
                y:  { beginAtZero: true, position: 'left',  title: { display: true, text: 'On-time %' } },
                y2: { beginAtZero: true, position: 'right', title: { display: true, text: 'Orders' }, grid: { drawOnChartArea: false } }
            }
        }
    });
};

// -------- PARTS --------
VIEWS.parts = async (c) => {
    c.innerHTML = '<h2>Parts catalogue</h2><div id="parts-tbl"></div>';
    const parts = await api('/api/parts');
    const headers = ['ID', 'Part name', 'Category', 'Mechanical properties', 'Process', 'CAD ref'];
    const rows = parts.map((p) => [
        p.part_id, p.part_name, p.part_category, p.mechanical_properties || '-',
        p.process_details || '-', p.cad_model_ref || '-'
    ]);
    $('#parts-tbl').appendChild(table(headers, rows));
};

// -------- ORDERS --------
VIEWS.orders = async (c) => {
    c.innerHTML = '<h2>Purchase orders</h2><div id="ord-tbl"></div>';
    const orders = await api('/api/orders');
    const headers = ['Order ID', 'Supplier', 'Buyer', 'Order date', 'Desired', 'Actual', 'Status'];
    const rows = orders.map((o) => [
        o.order_id, o.supplier_name, o.buyer_name || '-',
        fmtDate(o.order_date), fmtDate(o.desired_delivery_date), fmtDate(o.actual_delivery_date),
        { html: pill(o.status) }
    ]);
    $('#ord-tbl').appendChild(table(headers, rows));
};

// -------- SHIPMENTS --------
VIEWS.shipments = async (c) => {
    c.innerHTML = '<h2>Shipments</h2><div id="sh-tbl"></div>';
    const ships = await api('/api/shipments');
    const headers = ['Tracking #', 'Order', 'Supplier', 'Desired', 'Actual', 'Delayed?', 'Status'];
    const rows = ships.map((s) => [
        s.tracking_number, s.order_id, s.supplier_name,
        fmtDate(s.desired_delivery_date), fmtDate(s.actual_delivery_date),
        s.is_delayed ? { html: pill('DELAY', 'delayed') } : '-',
        { html: pill(s.shipment_status) }
    ]);
    $('#sh-tbl').appendChild(table(headers, rows));
};

// -------- QC --------
VIEWS.qc = async (c) => {
    c.innerHTML = `<h2>Quality control</h2>
                   <div class="chart-row">
                     <div class="chart-wrap"><canvas id="qc-chart"></canvas></div>
                   </div>
                   <h3>Latest QC reports</h3>
                   <div id="qc-tbl"></div>`;
    const [reports, stats] = await Promise.all([
        api('/api/qc'), api('/api/qc/stats/by-supplier')
    ]);
    state.charts.qc = new Chart($('#qc-chart'), {
        type: 'bar',
        data: {
            labels: stats.map((s) => s.supplier_name),
            datasets: [
                { label: 'Pass',         data: stats.map((s) => +s.pass_count),         backgroundColor: '#1a6e2e' },
                { label: 'Pending',      data: stats.map((s) => +s.pending_count),      backgroundColor: '#f4b400' },
                { label: 'Inconclusive', data: stats.map((s) => +s.inconclusive_count), backgroundColor: '#8a6fbf' },
                { label: 'Fail',         data: stats.map((s) => +s.fail_count),         backgroundColor: '#b4202a' }
            ]
        },
        options: {
            responsive: true,
            scales: { x: { stacked: true }, y: { stacked: true } },
            plugins: { title: { display: true, text: 'QC outcome by supplier (latest version)' } }
        }
    });
    const headers = ['QC ID', 'Part', 'Supplier', 'Type', 'Version', 'Result', 'Header status', 'Inspector'];
    const rows = reports.map((r) => [
        r.qc_report_id, r.part_name, r.supplier_name,
        r.report_type, `v${r.latest_version_no || '-'}`,
        { html: pill(r.latest_result || '-') },
        { html: pill(r.current_status) },
        r.inspector_name || '-'
    ]);
    $('#qc-tbl').appendChild(table(headers, rows));
};

// -------- CERTIFICATIONS --------
VIEWS.certifications = async (c) => {
    c.innerHTML = '<h2>Certifications (immutable)</h2><div id="cert-tbl"></div>';
    const rows = await api('/api/certifications');
    const headers = ['Cert ID', 'Part', 'Supplier', 'Issued', 'Approved', 'Approver', 'Doc ref', 'Locked?'];
    const trows = rows.map((r) => [
        r.certification_id, r.part_name, r.supplier_name,
        fmtDate(r.issued_at), fmtDate(r.approved_at),
        r.approver_name || '-', r.certification_doc_ref || '-',
        { html: r.is_immutable ? pill('LOCKED', 'locked') : pill('draft', 'pending') }
    ]);
    $('#cert-tbl').appendChild(table(headers, trows));
};

// -------- IOT --------
VIEWS.iot = async (c) => {
    c.innerHTML = `<h2>IoT fleet &amp; readings</h2>
                   <div class="grid" id="iot-cards"></div>
                   <h3>Devices</h3><div id="iot-tbl"></div>
                   <div class="chart-row">
                     <div class="chart-wrap"><canvas id="iot-chart"></canvas></div>
                   </div>`;
    const [devices, stats] = await Promise.all([
        api('/api/iot/devices'), api('/api/iot/alerts/stats')
    ]);
    const cards = $('#iot-cards');
    cards.append(
        card('Devices', devices.length, `${devices.filter(d => d.status === 'active').length} active`),
        card('Alert devices', stats.length,
             stats[0] ? `top: device ${stats[0].device_id}` : 'none')
    );
    const headers = ['ID', 'Type', 'Equipment', 'Facility', 'Assigned to', 'Status'];
    $('#iot-tbl').appendChild(table(headers, devices.map((d) => [
        d.device_id, d.device_type, d.equipment_name || '-', d.facility || '-',
        `${d.assigned_to_type} #${d.assigned_to_id || '-'}`,
        { html: pill(d.status) }
    ])));
    state.charts.iot = new Chart($('#iot-chart'), {
        type: 'bar',
        data: {
            labels: stats.map((s) => `#${s.device_id}${s.device ? ' ' + s.device.device_type : ''}`),
            datasets: [{ label: 'Alerts', data: stats.map((s) => s.alert_count), backgroundColor: '#b4202a' }]
        },
        options: { plugins: { title: { display: true, text: 'Alerts per device' } } }
    });
};

// -------- ALERTS --------
VIEWS.alerts = async (c) => {
    c.innerHTML = '<h2>IoT alerts - last 14 days</h2><div id="al-tbl"></div>';
    const alerts = await api('/api/iot/alerts?days=14');
    const headers = ['Timestamp', 'Device', 'Temp (C)', 'Vibration (Hz)', 'Pressure (bar)', 'Readings'];
    $('#al-tbl').appendChild(table(headers, alerts.map((a) => [
        fmtDate(a.timestamp), `#${a.device_id}`,
        a.readings?.temperature_c ?? '-',
        a.readings?.vibration_hz ?? '-',
        a.readings?.pressure_bar ?? '-',
        { html: pill('ALERT', 'fail') }
    ])));
};

// -------- AUDIT --------
VIEWS.audit = async (c) => {
    c.innerHTML = `<h2>Audit trail</h2>
                   <div class="chart-row">
                     <div class="chart-wrap"><canvas id="au-chart"></canvas></div>
                   </div>
                   <h3>Recent events</h3>
                   <div id="au-tbl"></div>`;
    const [stats, events] = await Promise.all([
        api('/api/audit/stats'), api('/api/audit?limit=200')
    ]);
    state.charts.au = new Chart($('#au-chart'), {
        type: 'bar',
        data: {
            labels: stats.map((s) => `${s.action_type}/${s.entity_type}`),
            datasets: [{ label: 'Events', data: stats.map((s) => +s.cnt), backgroundColor: '#1e4d8c' }]
        },
        options: { plugins: { title: { display: true, text: 'Audit events by action/entity' } } }
    });
    const headers = ['When', 'Who', 'Action', 'Entity', 'Ref', 'Outcome'];
    $('#au-tbl').appendChild(table(headers, events.map((e) => [
        fmtDate(e.recorded_at), e.emp_name || `#${e.emp_id}`,
        { html: pill(e.action_type) }, e.entity_type, e.entity_id || '-',
        { html: pill(e.outcome) }
    ])));
};

// =====================================================================
// UI primitives
// =====================================================================
function card(label, metric, sub) {
    return el('div', { class: 'card' },
        el('h4', {}, label),
        el('div', { class: 'metric' }, String(metric)),
        el('div', { class: 'sub' }, sub || '')
    );
}
function table(headers, rows) {
    const t = el('table');
    const thead = el('thead');
    thead.appendChild(el('tr', {}, ...headers.map((h) => el('th', {}, h))));
    t.appendChild(thead);
    const tb = el('tbody');
    for (const row of rows) {
        const tr = el('tr');
        for (const cell of row) {
            if (cell && typeof cell === 'object' && cell.html) tr.appendChild(el('td', { html: cell.html }));
            else tr.appendChild(el('td', {}, cell == null ? '-' : String(cell)));
        }
        tb.appendChild(tr);
    }
    t.appendChild(tb);
    return t;
}
function group(arr, key) {
    return arr.reduce((acc, x) => {
        const k = x[key] || 'unknown';
        (acc[k] = acc[k] || []).push(x);
        return acc;
    }, {});
}
