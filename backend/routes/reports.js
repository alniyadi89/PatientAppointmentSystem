// ============================================================
//  routes/reports.js  — Aggregated analytics queries
//
//  GET /api/reports/summary          – dashboard KPI counters
//  GET /api/reports/monthly          – appointments per month (last 12)
//  GET /api/reports/status           – appointments grouped by status
//  GET /api/reports/gender           – patients grouped by gender
//  GET /api/reports/top-doctors      – top doctors by appointment count
//  GET /api/reports/billing-summary  – revenue by month
//  GET /api/reports/today            – today's appointments
// ============================================================

const express = require('express');
const router  = express.Router();
const db      = require('../db');

// ── Helper: run a query and return rows ────────────────────
function query(sql, args = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, args, (err, rows) => err ? reject(err) : resolve(rows));
  });
}
function queryOne(sql, args = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, args, (err, row) => err ? reject(err) : resolve(row));
  });
}

// ── GET /api/reports/summary ───────────────────────────────
router.get('/summary', async (req, res) => {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);

    const [
      patients, doctors, appts, todayAppts,
      upcoming, cancelled, histEntries,
      revenue, unpaid
    ] = await Promise.all([
      queryOne('SELECT COUNT(*) AS n FROM patients'),
      queryOne('SELECT COUNT(*) AS n FROM doctors'),
      queryOne('SELECT COUNT(*) AS n FROM appointments'),
      queryOne("SELECT COUNT(*) AS n FROM appointments WHERE date=?", [todayStr]),
      queryOne(`SELECT COUNT(*) AS n FROM appointments
                WHERE date > ? AND status NOT IN ('Cancelled')`, [todayStr]),
      queryOne("SELECT COUNT(*) AS n FROM appointments WHERE status='Cancelled'"),
      queryOne('SELECT COUNT(*) AS n FROM medical_history'),
      queryOne("SELECT COALESCE(SUM(total),0) AS n FROM invoices WHERE status='Paid'"),
      queryOne("SELECT COALESCE(SUM(total),0) AS n FROM invoices WHERE status='Unpaid'"),
    ]);

    res.json({
      total_patients    : patients.n,
      total_doctors     : doctors.n,
      total_appointments: appts.n,
      today_appointments: todayAppts.n,
      upcoming_7days    : upcoming.n,
      cancelled         : cancelled.n,
      history_entries   : histEntries.n,
      revenue_paid      : revenue.n,
      revenue_unpaid    : unpaid.n
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/reports/monthly ───────────────────────────────
// Returns appointment count grouped by YYYY-MM for last 12 months.
router.get('/monthly', (req, res) => {
  db.all(
    `SELECT strftime('%Y-%m', date) AS month, COUNT(*) AS count
     FROM appointments
     WHERE date >= date('now', '-12 months')
     GROUP BY month
     ORDER BY month ASC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// ── GET /api/reports/status ────────────────────────────────
router.get('/status', (req, res) => {
  db.all(
    `SELECT status, COUNT(*) AS count
     FROM appointments GROUP BY status ORDER BY count DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// ── GET /api/reports/gender ────────────────────────────────
router.get('/gender', (req, res) => {
  db.all(
    `SELECT gender, COUNT(*) AS count
     FROM patients GROUP BY gender`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// ── GET /api/reports/top-doctors ──────────────────────────
// ?limit=6
router.get('/top-doctors', (req, res) => {
  const limit = parseInt(req.query.limit) || 6;
  db.all(
    `SELECT doctor_name, COUNT(*) AS count
     FROM appointments
     WHERE status != 'Cancelled'
     GROUP BY doctor_name
     ORDER BY count DESC
     LIMIT ?`,
    [limit],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// ── GET /api/reports/billing-summary ──────────────────────
// Revenue grouped by month.
router.get('/billing-summary', (req, res) => {
  db.all(
    `SELECT strftime('%Y-%m', date) AS month,
            SUM(CASE WHEN status='Paid'   THEN total ELSE 0 END) AS paid,
            SUM(CASE WHEN status='Unpaid' THEN total ELSE 0 END) AS unpaid,
            COUNT(*) AS invoices
     FROM invoices
     WHERE date >= date('now', '-12 months')
     GROUP BY month
     ORDER BY month ASC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// ── GET /api/reports/today ─────────────────────────────────
// Today's appointments joined with patient name.
router.get('/today', (req, res) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  db.all(
    `SELECT a.*, p.name AS patient_name, p.contact AS patient_contact
     FROM appointments a
     LEFT JOIN patients p ON a.patient_id = p.id
     WHERE a.date = ?
     ORDER BY a.time ASC`,
    [todayStr],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ date: todayStr, count: rows.length, data: rows });
    }
  );
});

module.exports = router;
