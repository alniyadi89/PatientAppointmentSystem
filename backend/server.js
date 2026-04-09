// ============================================================
//  server.js — MedCare Express Server
//  Run with:  node server.js   (or: npm start)
//  Dev mode:  npm run dev      (auto-restarts on file change)
// ============================================================

const express = require('express');
const cors    = require('cors');
const db      = require('./db');          // initialises the database

// ── Route files ────────────────────────────────────────────
const patientsRouter     = require('./routes/patients');
const doctorsRouter      = require('./routes/doctors');
const appointmentsRouter = require('./routes/appointments');
const billingRouter      = require('./routes/billing');
const activityRouter     = require('./routes/activity');
const reportsRouter      = require('./routes/reports');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Global Middleware ──────────────────────────────────────
app.use(cors());              // allow cross-origin requests from the frontend
app.use(express.json());      // parse JSON request bodies

// ── Health check ───────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    status  : 'ok',
    message : '🏥 MedCare API is running',
    version : '1.0.0',
    endpoints: [
      '/api/patients',
      '/api/doctors',
      '/api/appointments',
      '/api/billing',
      '/api/activity',
      '/api/reports'
    ]
  });
});

// ── Mount routes ───────────────────────────────────────────
app.use('/api/patients',     patientsRouter);
app.use('/api/doctors',      doctorsRouter);
app.use('/api/appointments', appointmentsRouter);
app.use('/api/billing',      billingRouter);
app.use('/api/activity',     activityRouter);
app.use('/api/reports',      reportsRouter);

// ── 404 handler ────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found` });
});

// ── Global error handler ───────────────────────────────────
app.use((err, req, res, next) => {
  console.error('❌  Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error', detail: err.message });
});

// ── Start server ───────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀  MedCare API listening on http://localhost:${PORT}`);
  console.log(`📋  Health check → http://localhost:${PORT}/\n`);
});
