// ============================================================
//  routes/billing.js
//  GET    /api/billing              – list all invoices (with patient name)
//  GET    /api/billing/:id          – single invoice with line items
//  POST   /api/billing              – create invoice + items
//  PUT    /api/billing/:id          – update invoice + items
//  PATCH  /api/billing/:id/status   – mark Paid / Waived
//  DELETE /api/billing/:id          – delete invoice
// ============================================================

const express = require('express');
const router  = express.Router();
const db      = require('../db');

function newInvId() {
  return 'INV' + Date.now().toString(36).slice(-5).toUpperCase();
}

// ── GET /api/billing ───────────────────────────────────────
// ?search=  ?status=  ?patient_id=
router.get('/', (req, res) => {
  const { search, status, patient_id } = req.query;

  let sql = `
    SELECT i.*, p.name AS patient_name
    FROM invoices i
    LEFT JOIN patients p ON i.patient_id = p.id
    WHERE 1=1
  `;
  const args = [];

  if (search)     { sql += ' AND (p.name LIKE ? OR i.id LIKE ?)'; const q=`%${search}%`; args.push(q,q); }
  if (status)     { sql += ' AND i.status = ?';      args.push(status); }
  if (patient_id) { sql += ' AND i.patient_id = ?';  args.push(patient_id); }

  sql += ' ORDER BY i.created_at DESC';

  db.all(sql, args, (err, invoices) => {
    if (err) return res.status(500).json({ error: err.message });

    // Attach line items to each invoice
    const ids = invoices.map(i => i.id);
    if (!ids.length) return res.json({ count: 0, data: [] });

    const placeholders = ids.map(() => '?').join(',');
    db.all(
      `SELECT * FROM invoice_items WHERE invoice_id IN (${placeholders})`,
      ids,
      (err2, items) => {
        if (err2) return res.status(500).json({ error: err2.message });
        const itemMap = {};
        items.forEach(item => {
          if (!itemMap[item.invoice_id]) itemMap[item.invoice_id] = [];
          itemMap[item.invoice_id].push(item);
        });
        const result = invoices.map(inv => ({ ...inv, items: itemMap[inv.id] || [] }));
        res.json({ count: result.length, data: result });
      }
    );
  });
});

// ── GET /api/billing/:id ───────────────────────────────────
router.get('/:id', (req, res) => {
  db.get(
    `SELECT i.*, p.name AS patient_name
     FROM invoices i LEFT JOIN patients p ON i.patient_id=p.id
     WHERE i.id=?`,
    [req.params.id],
    (err, invoice) => {
      if (err)      return res.status(500).json({ error: err.message });
      if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

      db.all(
        'SELECT * FROM invoice_items WHERE invoice_id=?',
        [req.params.id],
        (err2, items) => {
          if (err2) return res.status(500).json({ error: err2.message });
          res.json({ ...invoice, items });
        }
      );
    }
  );
});

// ── POST /api/billing ──────────────────────────────────────
// Body: { patient_id, appt_id?, date, due_date?, notes?, items: [{name,qty,price}] }
router.post('/', (req, res) => {
  const { patient_id, appt_id, date, due_date, notes, items } = req.body;

  if (!patient_id) return res.status(400).json({ errors: ['patient_id is required'] });
  if (!date)       return res.status(400).json({ errors: ['date is required'] });
  if (!items || !items.length)
    return res.status(400).json({ errors: ['at least one line item is required'] });

  // Calculate total from items
  const total = items.reduce((sum, i) => sum + (parseFloat(i.qty)||0) * (parseFloat(i.price)||0), 0);
  const id    = newInvId();

  db.run(
    `INSERT INTO invoices (id, patient_id, appt_id, date, due_date, notes, total)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, patient_id, appt_id || null, date, due_date || null, notes || null, total],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });

      // Insert line items
      const stmt = db.prepare(
        'INSERT INTO invoice_items (invoice_id, name, qty, price) VALUES (?, ?, ?, ?)'
      );
      items.forEach(item => {
        stmt.run([id, item.name, parseFloat(item.qty)||1, parseFloat(item.price)||0]);
      });
      stmt.finalize();

      // Return full invoice
      db.get('SELECT * FROM invoices WHERE id=?', [id], (e, row) => {
        res.status(201).json({ ...row, items });
      });
    }
  );
});

// ── PUT /api/billing/:id ───────────────────────────────────
router.put('/:id', (req, res) => {
  const { patient_id, appt_id, date, due_date, notes, items } = req.body;

  if (!patient_id) return res.status(400).json({ errors: ['patient_id is required'] });
  if (!date)       return res.status(400).json({ errors: ['date is required'] });
  if (!items || !items.length)
    return res.status(400).json({ errors: ['at least one line item is required'] });

  const total = items.reduce((sum, i) => sum + (parseFloat(i.qty)||0) * (parseFloat(i.price)||0), 0);

  db.run(
    `UPDATE invoices
     SET patient_id=?, appt_id=?, date=?, due_date=?, notes=?, total=?
     WHERE id=?`,
    [patient_id, appt_id || null, date, due_date || null, notes || null, total, req.params.id],
    function(err) {
      if (err)           return res.status(500).json({ error: err.message });
      if (!this.changes) return res.status(404).json({ error: 'Invoice not found' });

      // Replace line items
      db.run('DELETE FROM invoice_items WHERE invoice_id=?', [req.params.id], () => {
        const stmt = db.prepare(
          'INSERT INTO invoice_items (invoice_id, name, qty, price) VALUES (?, ?, ?, ?)'
        );
        items.forEach(item => {
          stmt.run([req.params.id, item.name, parseFloat(item.qty)||1, parseFloat(item.price)||0]);
        });
        stmt.finalize();
        db.get('SELECT * FROM invoices WHERE id=?', [req.params.id], (e, row) => {
          res.json({ ...row, items });
        });
      });
    }
  );
});

// ── PATCH /api/billing/:id/status ─────────────────────────
router.patch('/:id/status', (req, res) => {
  const { status } = req.body;
  if (!['Paid','Unpaid','Waived'].includes(status))
    return res.status(400).json({ error: 'status must be Paid, Unpaid, or Waived' });

  db.run('UPDATE invoices SET status=? WHERE id=?', [status, req.params.id], function(err) {
    if (err)           return res.status(500).json({ error: err.message });
    if (!this.changes) return res.status(404).json({ error: 'Invoice not found' });
    res.json({ id: req.params.id, status });
  });
});

// ── DELETE /api/billing/:id ────────────────────────────────
router.delete('/:id', (req, res) => {
  db.run('DELETE FROM invoices WHERE id=?', [req.params.id], function(err) {
    if (err)           return res.status(500).json({ error: err.message });
    if (!this.changes) return res.status(404).json({ error: 'Invoice not found' });
    res.json({ message: 'Invoice deleted', id: req.params.id });
  });
});

module.exports = router;
