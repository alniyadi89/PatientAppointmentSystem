# MedCare Backend API

Node.js + Express + SQLite backend for the MedCare Patient Management System.

---

## Quick Start

```bash
cd backend
npm install
node server.js
```

Server runs on **http://localhost:3000**

---

## Folder Structure

```
backend/
├── server.js          ← Express app + middleware + route mounting
├── db.js              ← SQLite connection + CREATE TABLE statements
├── package.json
├── database/
│   └── database.db    ← Auto-created on first run
└── routes/
    ├── patients.js    ← CRUD + medical history
    ├── doctors.js     ← CRUD + appointment stats
    ├── appointments.js← CRUD + conflict detection + status workflow
    ├── billing.js     ← CRUD + line items + mark paid
    ├── activity.js    ← Audit log
    └── reports.js     ← Analytics / dashboard KPIs
```

---

## API Reference

### Patients
| Method | Endpoint                            | Description               |
|--------|-------------------------------------|---------------------------|
| GET    | /api/patients                       | List all patients         |
| GET    | /api/patients/:id                   | Patient + medical history |
| POST   | /api/patients                       | Create patient            |
| PUT    | /api/patients/:id                   | Update patient            |
| DELETE | /api/patients/:id                   | Delete patient            |
| GET    | /api/patients/:id/history           | List history entries      |
| POST   | /api/patients/:id/history           | Add history entry         |
| PUT    | /api/patients/:id/history/:hid      | Edit history entry        |
| DELETE | /api/patients/:id/history/:hid      | Delete history entry      |

### Doctors
| Method | Endpoint            | Description                    |
|--------|---------------------|--------------------------------|
| GET    | /api/doctors        | List all doctors               |
| GET    | /api/doctors/:id    | Doctor + appointment stats     |
| POST   | /api/doctors        | Create doctor                  |
| PUT    | /api/doctors/:id    | Update doctor                  |
| DELETE | /api/doctors/:id    | Delete doctor                  |

### Appointments
| Method | Endpoint                          | Description                        |
|--------|-----------------------------------|------------------------------------|
| GET    | /api/appointments                 | List (with patient name)           |
| GET    | /api/appointments/:id             | Single appointment                 |
| POST   | /api/appointments                 | Book appointment                   |
| PUT    | /api/appointments/:id             | Update appointment                 |
| PATCH  | /api/appointments/:id/status      | Advance / set status               |
| DELETE | /api/appointments/:id             | Delete appointment                 |

### Billing
| Method | Endpoint                     | Description                 |
|--------|------------------------------|-----------------------------|
| GET    | /api/billing                 | List invoices + items       |
| GET    | /api/billing/:id             | Single invoice + items      |
| POST   | /api/billing                 | Create invoice              |
| PUT    | /api/billing/:id             | Update invoice              |
| PATCH  | /api/billing/:id/status      | Mark Paid / Unpaid / Waived |
| DELETE | /api/billing/:id             | Delete invoice              |

### Activity Log
| Method | Endpoint       | Description          |
|--------|----------------|----------------------|
| GET    | /api/activity  | List log entries     |
| POST   | /api/activity  | Add log entry        |
| DELETE | /api/activity  | Clear all entries    |

### Reports
| Method | Endpoint                        | Description                    |
|--------|---------------------------------|--------------------------------|
| GET    | /api/reports/summary            | Dashboard KPI counters         |
| GET    | /api/reports/monthly            | Appointments per month         |
| GET    | /api/reports/status             | Breakdown by status            |
| GET    | /api/reports/gender             | Patients by gender             |
| GET    | /api/reports/top-doctors        | Top doctors by appointment     |
| GET    | /api/reports/billing-summary    | Revenue per month              |
| GET    | /api/reports/today              | Today's appointments           |

---

## Frontend fetch() Examples

### Get all patients
```js
const res  = await fetch('http://localhost:3000/api/patients');
const data = await res.json();
console.log(data.data); // array of patients
```

### Add a new patient
```js
const res = await fetch('http://localhost:3000/api/patients', {
  method : 'POST',
  headers: { 'Content-Type': 'application/json' },
  body   : JSON.stringify({
    name      : 'Alice Johnson',
    age       : 34,
    gender    : 'Female',
    contact   : '555-0101',
    email     : 'alice@email.com',
    blood_type: 'A+',
    address   : '123 Maple St',
    notes     : 'Penicillin allergy'
  })
});
const patient = await res.json();
```

### Book an appointment
```js
const res = await fetch('http://localhost:3000/api/appointments', {
  method : 'POST',
  headers: { 'Content-Type': 'application/json' },
  body   : JSON.stringify({
    patient_id : 'P10001',
    doctor_name: 'Dr. Sarah Johnson',
    date       : '2026-04-10',
    time       : '09:00',
    reason     : 'Follow-up visit',
    status     : 'Scheduled'
  })
});
const appt = await res.json();
// appt.conflict === true  → doctor already booked at that slot
```

### Advance appointment status
```js
await fetch('http://localhost:3000/api/appointments/A10001/status', {
  method : 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body   : JSON.stringify({ status: 'Checked In' })
});
```

### Create an invoice
```js
const res = await fetch('http://localhost:3000/api/billing', {
  method : 'POST',
  headers: { 'Content-Type': 'application/json' },
  body   : JSON.stringify({
    patient_id: 'P10001',
    date      : '2026-04-10',
    due_date  : '2026-05-10',
    items     : [
      { name: 'Consultation', qty: 1, price: 150 },
      { name: 'Blood Test',   qty: 1, price: 80  }
    ]
  })
});
const invoice = await res.json(); // total auto-calculated = 230
```

### Get dashboard summary
```js
const res  = await fetch('http://localhost:3000/api/reports/summary');
const kpis = await res.json();
// { total_patients, today_appointments, revenue_paid, ... }
```

### Search patients
```js
const res  = await fetch('http://localhost:3000/api/patients?search=alice&gender=Female');
const data = await res.json();
```

---

## Query Parameters

| Route          | Params                              |
|----------------|-------------------------------------|
| GET /patients  | `search`, `gender`, `blood_type`    |
| GET /doctors   | `search`, `specialty`               |
| GET /appointments | `search`, `date`, `status`, `patient_id` |
| GET /billing   | `search`, `status`, `patient_id`    |
| GET /activity  | `search`, `username`, `limit`       |
