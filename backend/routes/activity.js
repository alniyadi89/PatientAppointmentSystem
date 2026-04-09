// ============================================================
//  routes/activity.js
//  GET    /api/activity         – list log entries (newest first)
//  POST   /api/activity         – add a log entry
//  DELETE /api/activity         – clear all entries (admin only)
// ============================================================

const express = require('express');
const router  = express.Router();
const db      = require('../db');

// ── GET /api/activity ──────────────────────────────────────
// ?search=  ?username=  ?limit=100
router.get('/', (req, res) => {
  const { search, username, limit = 200 } = req.query;

  let sql  = 'SELECT * FROM activity_log WHERE 1=1';
  const args = [];

  if (search)   { sql += ' AND (action LIKE ? OR detail LIKE ?)'; const q=`%${search}%`; args.push(q,q); }
  if (username) { sql += ' AND username = ?'; args.push(username); }

  sql += ' ORDER BY created_at DESC LIMIT ?';
  args.push(parseInt(limit) || 200);

  db.all(sql, args, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ count: rows.length, data: rows });
  });
});

// ── POST /api/activity ─────────────────────────────────────
// Body: { username, role, action, detail }
router.post('/', (req, res) => {
  const { username, role, action, detail } = req.body;

  if (!username) return res.status(400).json({ errors: ['username is required'] });
  if (!action)   return res.status(400).json({ errors: ['action is required'] });

  db.run(
    'INSERT INTO activity_log (username, role, action, detail) VALUES (?, ?, ?, ?)',
    [username, role || 'unknown', action, detail || null],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get('SELECT * FROM activity_log WHERE id=?', [this.lastID], (e, row) => {
        res.status(201).json(row);
      });
    }
  );
});

// ── DELETE /api/activity ───────────────────────────────────
// Clears all log entries.
router.delete('/', (req, res) => {
  db.run('DELETE FROM activity_log', [], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Activity log cleared', deleted: this.changes });
  });
});

module.exports = router;
