// ============================================================
//  routes/patients.js
//  GET    /api/patients            – list all patients
//  GET    /api/patients/:id        – single patient + history
//  POST   /api/patients            – create patient
//  PUT    /api/patients/:id        – update patient
//  DELETE /api/patients/:id        – delete patient (cascades)
//
//  Medical History (nested under patient):
//  GET    /api/patients/:id/history          – all history entries
//  POST   /api/patients/:id/history          – add entry
//  PUT    /api/patients/:id/history/:hid     – edit entry
//  DELETE /api/patients/:id/history/:hid     – delete entry
// ============================================================

const express = require('express');
const router  = express.Router();
const db      = require('../db');

// ── Helpers ────────────────────────────────────────────────

/** Generate a short unique patient ID */
function newPatientId() {
  return 'P' + Date.now().toString(36).slice(-6).toUpperCase();
}

/** Validate required patient fields, return array of error messages */
function validatePatient(body) {
  const errors = [];
  if (!body.name    || !body.name.trim())    errors.push('name is required');
  if (!body.age     || isNaN(body.age))      errors.push('age must be a number');
  if (body.age < 0  || body.age > 150)       errors.push('age must be between 0 and 150');
  if (!body.gender)                          errors.push('gender is required');
  if (!['Male','Female','Other'].includes(body.gender)) errors.push('gender must be Male, Female, or Other');
  if (!body.contact || !body.contact.trim()) errors.push('contact is required');
  return errors;
}

// ── GET /api/patients ──────────────────────────────────────
// Returns all patients, newest first.
// Optional query params: ?search=alice  ?gender=Female  ?blood_type=A+
router.get('/', (req, res) => {
  const { search, gender, blood_type } = req.query;

  let sql    = 'SELECT * FROM patients WHERE 1=1';
  const args = [];

  if (search) {
    sql += ' AND (name LIKE ? OR id LIKE ? OR contact LIKE ?)';
    const q = `%${search}%`;
    args.push(q, q, q);
  }
  if (gender)     { sql += ' AND gender = ?';     args.push(gender); }
  if (blood_type) { sql += ' AND blood_type = ?'; args.push(blood_type); }

  sql += ' ORDER BY created_at DESC';

  db.all(sql, args, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ count: rows.length, data: rows });
  });
});

// ── GET /api/patients/:id ──────────────────────────────────
// Returns a single patient plus their medical history.
router.get('/:id', (req, res) => {
  db.get('SELECT * FROM patients WHERE id = ?', [req.params.id], (err, patient) => {
    if (err)      return res.status(500).json({ error: err.message });
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    // Fetch medical history for this patient
    db.all(
      'SELECT * FROM medical_history WHERE patient_id = ? ORDER BY date DESC',
      [req.params.id],
      (err2, history) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json({ ...patient, medicalHistory: history });
      }
    );
  });
});

// ── POST /api/patients ─────────────────────────────────────
// Create a new patient.
router.post('/', (req, res) => {
  const errors = validatePatient(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { name, age, gender, contact, email, blood_type, address, notes } = req.body;
  const id = newPatientId();

  db.run(
    `INSERT INTO patients (id, name, age, gender, contact, email, blood_type, address, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, name.trim(), age, gender, contact.trim(), email || null,
     blood_type || null, address || null, notes || null],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get('SELECT * FROM patients WHERE id = ?', [id], (e, row) => {
        res.status(201).json(row);
      });
    }
  );
});

// ── PUT /api/patients/:id ──────────────────────────────────
// Update an existing patient.
router.put('/:id', (req, res) => {
  const errors = validatePatient(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { name, age, gender, contact, email, blood_type, address, notes } = req.body;

  db.run(
    `UPDATE patients
     SET name=?, age=?, gender=?, contact=?, email=?, blood_type=?, address=?, notes=?
     WHERE id=?`,
    [name.trim(), age, gender, contact.trim(), email || null,
     blood_type || null, address || null, notes || null, req.params.id],
    function(err) {
      if (err)             return res.status(500).json({ error: err.message });
      if (!this.changes)   return res.status(404).json({ error: 'Patient not found' });
      db.get('SELECT * FROM patients WHERE id = ?', [req.params.id], (e, row) => {
        res.json(row);
      });
    }
  );
});

// ── DELETE /api/patients/:id ───────────────────────────────
// Delete patient (cascades to history, appointments, invoices).
router.delete('/:id', (req, res) => {
  db.run('DELETE FROM patients WHERE id = ?', [req.params.id], function(err) {
    if (err)           return res.status(500).json({ error: err.message });
    if (!this.changes) return res.status(404).json({ error: 'Patient not found' });
    res.json({ message: 'Patient deleted successfully', id: req.params.id });
  });
});

// ── GET /api/patients/:id/history ─────────────────────────
router.get('/:id/history', (req, res) => {
  db.all(
    'SELECT * FROM medical_history WHERE patient_id = ? ORDER BY date DESC',
    [req.params.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ count: rows.length, data: rows });
    }
  );
});

// ── POST /api/patients/:id/history ────────────────────────
router.post('/:id/history', (req, res) => {
  const { date, doctor, notes, rx } = req.body;
  if (!date)  return res.status(400).json({ errors: ['date is required'] });
  if (!notes) return res.status(400).json({ errors: ['notes is required'] });

  db.run(
    `INSERT INTO medical_history (patient_id, date, doctor, notes, rx)
     VALUES (?, ?, ?, ?, ?)`,
    [req.params.id, date, doctor || null, notes, rx || null],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get('SELECT * FROM medical_history WHERE id = ?', [this.lastID], (e, row) => {
        res.status(201).json(row);
      });
    }
  );
});

// ── PUT /api/patients/:id/history/:hid ────────────────────
router.put('/:id/history/:hid', (req, res) => {
  const { date, doctor, notes, rx } = req.body;
  if (!date)  return res.status(400).json({ errors: ['date is required'] });
  if (!notes) return res.status(400).json({ errors: ['notes is required'] });

  db.run(
    `UPDATE medical_history SET date=?, doctor=?, notes=?, rx=?
     WHERE id=? AND patient_id=?`,
    [date, doctor || null, notes, rx || null, req.params.hid, req.params.id],
    function(err) {
      if (err)           return res.status(500).json({ error: err.message });
      if (!this.changes) return res.status(404).json({ error: 'Entry not found' });
      db.get('SELECT * FROM medical_history WHERE id = ?', [req.params.hid], (e, row) => {
        res.json(row);
      });
    }
  );
});

// ── DELETE /api/patients/:id/history/:hid ─────────────────
router.delete('/:id/history/:hid', (req, res) => {
  db.run(
    'DELETE FROM medical_history WHERE id=? AND patient_id=?',
    [req.params.hid, req.params.id],
    function(err) {
      if (err)           return res.status(500).json({ error: err.message });
      if (!this.changes) return res.status(404).json({ error: 'Entry not found' });
      res.json({ message: 'History entry deleted', id: req.params.hid });
    }
  );
});

module.exports = router;
