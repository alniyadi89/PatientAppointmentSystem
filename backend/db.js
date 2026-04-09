// ============================================================
//  db.js — Database connection & table initialisation
//  Opens (or creates) database/database.db and creates all
//  tables if they do not exist yet.
// ============================================================

const sqlite3 = require('sqlite3').verbose();
const path    = require('path');

// Path to the SQLite file (created automatically on first run)
const DB_PATH = path.join(__dirname, 'database', 'database.db');

// Open connection (creates the file if it doesn't exist)
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('❌  Could not connect to database:', err.message);
    process.exit(1);
  }
  console.log('✅  Connected to SQLite database at', DB_PATH);
});

// Enable foreign key enforcement (SQLite disables it by default)
db.run('PRAGMA foreign_keys = ON');

// ── CREATE TABLES ─────────────────────────────────────────────
db.serialize(() => {

  // ── DOCTORS ────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS doctors (
      id          TEXT PRIMARY KEY,          -- e.g. D001
      name        TEXT NOT NULL,
      specialty   TEXT NOT NULL,
      contact     TEXT,
      email       TEXT,
      hours       TEXT,                      -- working hours string
      bio         TEXT,
      created_at  TEXT DEFAULT (date('now'))
    )
  `);

  // ── PATIENTS ───────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS patients (
      id           TEXT PRIMARY KEY,         -- e.g. P10001
      name         TEXT NOT NULL,
      age          INTEGER NOT NULL,
      gender       TEXT NOT NULL CHECK(gender IN ('Male','Female','Other')),
      contact      TEXT NOT NULL,
      email        TEXT,
      blood_type   TEXT,
      address      TEXT,
      notes        TEXT,                     -- allergies / conditions
      created_at   TEXT DEFAULT (date('now'))
    )
  `);

  // ── MEDICAL HISTORY ────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS medical_history (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id  TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      date        TEXT NOT NULL,
      doctor      TEXT,
      notes       TEXT NOT NULL,
      rx          TEXT,                      -- prescription
      created_at  TEXT DEFAULT (datetime('now'))
    )
  `);

  // ── APPOINTMENTS ───────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS appointments (
      id           TEXT PRIMARY KEY,         -- e.g. A10001
      patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      doctor_id    TEXT REFERENCES doctors(id) ON DELETE SET NULL,
      doctor_name  TEXT NOT NULL,            -- denormalised for display speed
      date         TEXT NOT NULL,
      time         TEXT NOT NULL,
      reason       TEXT,
      status       TEXT NOT NULL DEFAULT 'Scheduled'
                        CHECK(status IN (
                          'Scheduled','Checked In',
                          'In Progress','Completed','Cancelled'
                        )),
      created_at   TEXT DEFAULT (datetime('now'))
    )
  `);

  // ── INVOICES (BILLING) ─────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS invoices (
      id           TEXT PRIMARY KEY,         -- e.g. INV001
      patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      appt_id      TEXT REFERENCES appointments(id) ON DELETE SET NULL,
      date         TEXT NOT NULL,
      due_date     TEXT,
      notes        TEXT,
      total        REAL NOT NULL DEFAULT 0,
      status       TEXT NOT NULL DEFAULT 'Unpaid'
                        CHECK(status IN ('Unpaid','Paid','Waived')),
      created_at   TEXT DEFAULT (datetime('now'))
    )
  `);

  // ── INVOICE LINE ITEMS ─────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS invoice_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id  TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      qty         REAL NOT NULL DEFAULT 1,
      price       REAL NOT NULL DEFAULT 0
    )
  `);

  // ── ACTIVITY LOG ───────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS activity_log (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      username    TEXT NOT NULL,
      role        TEXT NOT NULL,
      action      TEXT NOT NULL,
      detail      TEXT,
      created_at  TEXT DEFAULT (datetime('now'))
    )
  `);

  console.log('✅  All tables ready.');
});

module.exports = db;
