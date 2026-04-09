// ============================================================
//  routes/doctors.js
//  GET    /api/doctors         – list all doctors
//  GET    /api/doctors/:id     – single doctor + stats
//  POST   /api/doctors         – create doctor
//  PUT    /api/doctors/:id     – update doctor
//  DELETE /api/doctors/:id     – delete doctor
// ============================================================

const express = require('express');
const router  = express.Router();
const db      = require('../db');

function newDoctorId() {
  return 'D' + Date.now().toString(36).slice(-6).toUpperCase();
}

// ── GET /api/doctors ───────────────────────────────────────
// Optional ?search=  ?specialty=
router.get('/', (req, res) => {
  const { search, specialty } = req.query;

  let sql  = 'SELECT * FROM doctors WHERE 1=1';
  const args = [];

  if (search) {
    sql += ' AND (name LIKE ? OR specialty LIKE ?)';
    args.push(`%${search}%`, `%${search}%`);
  }
  if (specialty) { sql += ' AND specialty = ?'; args.push(specialty); }

  sql += ' ORDER BY name ASC';

  db.all(sql, args, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ count: rows.length, data: rows });
  });
});

// ── GET /api/doctors/:id ───────────────────────────────────
// Returns doctor with appointment count stats.
router.get('/:id', (req, res) => {
  db.get('SELECT * FROM doctors WHERE id = ?', [req.params.id], (err, doctor) => {
    if (err)     return res.status(500).json({ error: err.message });
    if (!doctor) return res.status(404).json({ error: 'Doctor not found' });

    // Count appointments per status for this doctor
    db.all(
      `SELECT status, COUNT(*) AS count
       FROM appointments WHERE doctor_id = ? GROUP BY status`,
      [req.params.id],
      (err2, stats) => {
        if (err2) return res.status(500).json({ error: err2.message });
        const statMap = {};
        stats.forEach(s => { statMap[s.status] = s.count; });
        res.json({ ...doctor, appointmentStats: statMap });
      }
    );
  });
});

// ── POST /api/doctors ──────────────────────────────────────
router.post('/', (req, res) => {
  const { name, specialty, contact, email, hours, bio } = req.body;

  if (!name      || !name.trim())      return res.status(400).json({ errors: ['name is required'] });
  if (!specialty || !specialty.trim()) return res.status(400).json({ errors: ['specialty is required'] });

  const id = newDoctorId();

  db.run(
    `INSERT INTO doctors (id, name, specialty, contact, email, hours, bio)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, name.trim(), specialty.trim(),
     contact || null, email || null, hours || null, bio || null],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get('SELECT * FROM doctors WHERE id = ?', [id], (e, row) => {
        res.status(201).json(row);
      });
    }
  );
});

// ── PUT /api/doctors/:id ───────────────────────────────────
router.put('/:id', (req, res) => {
  const { name, specialty, contact, email, hours, bio } = req.body;

  if (!name      || !name.trim())      return res.status(400).json({ errors: ['name is required'] });
  if (!specialty || !specialty.trim()) return res.status(400).json({ errors: ['specialty is required'] });

  db.run(
    `UPDATE doctors
     SET name=?, specialty=?, contact=?, email=?, hours=?, bio=?
     WHERE id=?`,
    [name.trim(), specialty.trim(),
     contact || null, email || null, hours || null, bio || null,
     req.params.id],
    function(err) {
      if (err)           return res.status(500).json({ error: err.message });
      if (!this.changes) return res.status(404).json({ error: 'Doctor not found' });
      db.get('SELECT * FROM doctors WHERE id = ?', [req.params.id], (e, row) => {
        res.json(row);
      });
    }
  );
});

// ── DELETE /api/doctors/:id ────────────────────────────────
router.delete('/:id', (req, res) => {
  db.run('DELETE FROM doctors WHERE id = ?', [req.params.id], function(err) {
    if (err)           return res.status(500).json({ error: err.message });
    if (!this.changes) return res.status(404).json({ error: 'Doctor not found' });
    res.json({ message: 'Doctor deleted', id: req.params.id });
  });
});

module.exports = router;
