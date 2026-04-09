// ============================================================
//  routes/appointments.js
//  GET    /api/appointments            – list (with patient & doctor names)
//  GET    /api/appointments/:id        – single appointment
//  POST   /api/appointments            – create
//  PUT    /api/appointments/:id        – update
//  PATCH  /api/appointments/:id/status – advance status only
//  DELETE /api/appointments/:id        – delete
// ============================================================

const express = require('express');
const router  = express.Router();
const db      = require('../db');

const VALID_STATUSES = ['Scheduled','Checked In','In Progress','Completed','Cancelled'];

function newApptId() {
  return 'A' + Date.now().toString(36).slice(-6).toUpperCase();
}

function validateAppt(body) {
  const errors = [];
  if (!body.patient_id)                        errors.push('patient_id is required');
  if (!body.doctor_name || !body.doctor_name.trim()) errors.push('doctor_name is required');
  if (!body.date)                              errors.push('date is required');
  if (!body.time)                              errors.push('time is required');
  if (body.status && !VALID_STATUSES.includes(body.status))
    errors.push(`status must be one of: ${VALID_STATUSES.join(', ')}`);
  return errors;
}

// ── GET /api/appointments ──────────────────────────────────
// Joins patient name from patients table.
// Query params: ?search= ?date= ?status= ?patient_id=
router.get('/', (req, res) => {
  const { search, date, status, patient_id } = req.query;

  let sql = `
    SELECT a.*,
           p.name  AS patient_name,
           p.age   AS patient_age,
           p.gender AS patient_gender
    FROM appointments a
    LEFT JOIN patients p ON a.patient_id = p.id
    WHERE 1=1
  `;
  const args = [];

  if (search) {
    sql += ' AND (p.name LIKE ? OR a.doctor_name LIKE ? OR a.id LIKE ?)';
    const q = `%${search}%`;
    args.push(q, q, q);
  }
  if (date)       { sql += ' AND a.date = ?';        args.push(date); }
  if (status)     { sql += ' AND a.status = ?';      args.push(status); }
  if (patient_id) { sql += ' AND a.patient_id = ?';  args.push(patient_id); }

  sql += ' ORDER BY a.date ASC, a.time ASC';

  db.all(sql, args, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ count: rows.length, data: rows });
  });
});

// ── GET /api/appointments/:id ──────────────────────────────
router.get('/:id', (req, res) => {
  db.get(
    `SELECT a.*, p.name AS patient_name
     FROM appointments a
     LEFT JOIN patients p ON a.patient_id = p.id
     WHERE a.id = ?`,
    [req.params.id],
    (err, row) => {
      if (err)  return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Appointment not found' });
      res.json(row);
    }
  );
});

// ── POST /api/appointments ─────────────────────────────────
router.post('/', (req, res) => {
  const errors = validateAppt(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { patient_id, doctor_id, doctor_name, date, time, reason, status } = req.body;

  // Check for scheduling conflict (same doctor, date, time — not cancelled)
  db.get(
    `SELECT id FROM appointments
     WHERE doctor_name=? AND date=? AND time=? AND status != 'Cancelled'`,
    [doctor_name, date, time],
    (err, conflict) => {
      if (err) return res.status(500).json({ error: err.message });
      // We warn but still allow saving (conflict flag returned)
      const hasConflict = !!conflict;

      const id = newApptId();
      db.run(
        `INSERT INTO appointments
           (id, patient_id, doctor_id, doctor_name, date, time, reason, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, patient_id, doctor_id || null, doctor_name.trim(),
         date, time, reason || null, status || 'Scheduled'],
        function(insertErr) {
          if (insertErr) return res.status(500).json({ error: insertErr.message });
          db.get(
            `SELECT a.*, p.name AS patient_name
             FROM appointments a LEFT JOIN patients p ON a.patient_id=p.id
             WHERE a.id=?`,
            [id],
            (e, row) => res.status(201).json({ ...row, conflict: hasConflict })
          );
        }
      );
    }
  );
});

// ── PUT /api/appointments/:id ──────────────────────────────
router.put('/:id', (req, res) => {
  const errors = validateAppt(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { patient_id, doctor_id, doctor_name, date, time, reason, status } = req.body;

  db.run(
    `UPDATE appointments
     SET patient_id=?, doctor_id=?, doctor_name=?, date=?, time=?, reason=?, status=?
     WHERE id=?`,
    [patient_id, doctor_id || null, doctor_name.trim(),
     date, time, reason || null, status || 'Scheduled', req.params.id],
    function(err) {
      if (err)           return res.status(500).json({ error: err.message });
      if (!this.changes) return res.status(404).json({ error: 'Appointment not found' });
      db.get(
        `SELECT a.*, p.name AS patient_name
         FROM appointments a LEFT JOIN patients p ON a.patient_id=p.id
         WHERE a.id=?`,
        [req.params.id],
        (e, row) => res.json(row)
      );
    }
  );
});

// ── PATCH /api/appointments/:id/status ────────────────────
// Advance appointment to the next status in the workflow.
const STATUS_FLOW = ['Scheduled','Checked In','In Progress','Completed'];

router.patch('/:id/status', (req, res) => {
  const { status } = req.body;

  // Allow direct status set or auto-advance
  let nextStatus = status;

  if (!nextStatus) {
    // Auto-advance
    db.get('SELECT status FROM appointments WHERE id=?', [req.params.id], (err, row) => {
      if (err)  return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Appointment not found' });

      const idx = STATUS_FLOW.indexOf(row.status);
      if (idx === -1 || idx === STATUS_FLOW.length - 1)
        return res.status(400).json({ error: 'Appointment already at final status' });

      const next = STATUS_FLOW[idx + 1];
      db.run('UPDATE appointments SET status=? WHERE id=?', [next, req.params.id], function(e) {
        if (e) return res.status(500).json({ error: e.message });
        res.json({ id: req.params.id, status: next });
      });
    });
    return;
  }

  // Direct status assignment
  if (!VALID_STATUSES.includes(nextStatus))
    return res.status(400).json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` });

  db.run('UPDATE appointments SET status=? WHERE id=?', [nextStatus, req.params.id], function(err) {
    if (err)           return res.status(500).json({ error: err.message });
    if (!this.changes) return res.status(404).json({ error: 'Appointment not found' });
    res.json({ id: req.params.id, status: nextStatus });
  });
});

// ── DELETE /api/appointments/:id ───────────────────────────
router.delete('/:id', (req, res) => {
  db.run('DELETE FROM appointments WHERE id=?', [req.params.id], function(err) {
    if (err)           return res.status(500).json({ error: err.message });
    if (!this.changes) return res.status(404).json({ error: 'Appointment not found' });
    res.json({ message: 'Appointment deleted', id: req.params.id });
  });
});

module.exports = router;
