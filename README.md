# MediCore HMS

A hospital management system with a Node.js and Express API, a Microsoft SQL Server database, and a plain HTML, CSS and JavaScript frontend. Three portals share one design system: staff (administrators, front desk, finance), doctors and patients.

![Admin dashboard](docs/screenshots/admin-dashboard.png)

## Features

- **Appointments** with doctor availability, 30 minute slots and double-booking protection in the database.
- **Admissions** that pick a free bed, reserve equipment (ventilators, monitors) and release both on discharge.
- **Prescriptions with medicine names.** Doctors search a medicine catalogue (66 seeded medicines), set dose, frequency, duration and quantity, and the system creates a pharmacy bill from the catalogue prices. Patients see each medicine in their portal, and anyone with access can download a prescription PDF.
- **Billing types.** Every bill is a Consultation, Admission, Pharmacy, Lab, Procedure or Emergency bill. Bills have line items, a payment history (partial payments are supported), a revenue-by-type summary and a PDF.
- **Role-based access.** Patients see only their own record. Administrators, receptionists, finance staff and doctors each get only the tools their role needs.
- **Modern interface.** Light and dark themes, responsive down to phone width, keyboard accessible.

| Prescription with medicine search | Bill with line items and payments |
| --- | --- |
| ![Prescription drawer](docs/screenshots/prescription.png) | ![Bill detail](docs/screenshots/bill-detail.png) |

## Tech stack

- Backend: Node.js, Express, `mssql`, JSON Web Tokens, `bcryptjs`, `zod` (validation), `helmet`, `express-rate-limit`, `pdfkit`
- Database: Microsoft SQL Server (tables, triggers, stored procedures and views in `database/schema.sql`)
- Frontend: HTML, CSS and vanilla JavaScript (no build step)
- Tests: `node:test` and `supertest`

## Project structure

```
backend/
  index.js                 Express app (exports the app; listens only when run directly)
  db.js                    Connection pool, query helper, withTransaction helper
  middleware/              auth.js (JWT + role guards), rateLimit.js
  utils/http.js            error handling, id and body validation helpers
  api/                     auth, patients, appointments, doctors, resources, billing, prescriptions
  services/pdf-service.js  bill, prescription and patient report PDFs
database/
  schema.sql               full schema, procedures, views and sample data (drops and recreates HospitalDB)
  migrations/              002_prescriptions_billing.sql upgrades an older database
frontend/
  main.css                 design system (tokens, components, light and dark themes)
  js/app.js                safe HTML templates, auth, API client, toasts, modals, formatters
  js/layout.js             app shell (sidebar, topbar) and public site chrome
  js/rx.js                 prescription drawer with medicine search
  admin/ doctor/ patient/  portal pages;  index, about, contact, appointment-booking are public
scripts/                   run-schema.js, seed-hms.js
tests/                     API guard, billing, prescription and PDF tests
```

## Getting started

1. Install dependencies

   ```bash
   npm install
   ```

2. Create your environment file

   ```bash
   cp env.example .env
   ```

   Fill in the SQL Server connection and set `JWT_SECRET`. The server will not start without a `JWT_SECRET` of at least 16 characters. Generate one with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

   | Variable | Purpose |
   | --- | --- |
   | `DB_SERVER`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | SQL Server connection (`host,port` or a named instance) |
   | `JWT_SECRET` | Required. Signs login tokens |
   | `FRONTEND_URL` | Extra allowed CORS origin (localhost is always allowed) |
   | `PORT` | Server port, default 3001 |
   | `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE` | Optional SQL Server TLS settings |

3. Create and seed the database. **This drops and recreates `HospitalDB`.**

   ```bash
   npm run setup
   ```

4. Start the app and open http://localhost:3001

   ```bash
   npm start        # or: npm run dev
   ```

### Upgrading an existing database

If you already have a database from an earlier version, run `database/migrations/002_prescriptions_billing.sql`, then re-run the `CREATE OR ALTER PROCEDURE` blocks for `sp_GenerateBill`, `sp_GetPatientPortal` and `sp_GetCompletePatientProfile` from `schema.sql`. Patient PINs saved in the old plaintext column are converted to hashes the first time each patient signs in.

## Demo accounts (created by `npm run db:seed`)

| Role | Sign in at | Credentials |
| --- | --- | --- |
| Super Admin | `/admin/login.html` | `admin` / `Admin@12345` |
| Receptionist | `/admin/login.html` | `reception` / `Reception@123` |
| Finance | `/admin/login.html` | `finance` / `Finance@123` |
| Doctor | `/doctor/doctor-login.html` | `bilal.h@hospital.com` / `Bilal@123` (others are listed in the seed output) |
| Patient | `/patient/patient-portal.html` | Patient ID `1000` and PIN `100001` (IDs 1000 to 1009, PINs 100001 to 100010) |

These are demo credentials for local use. Change them before any real deployment.

## Who can do what

| Area | Patient | Doctor | Receptionist | Finance | Admin |
| --- | --- | --- | --- | --- | --- |
| Own record, bills, prescriptions | yes | | | | |
| Book and cancel own appointments | yes | | | | |
| Patients, admissions, appointments | | read | manage | | manage |
| Write prescriptions | | yes | | | |
| Create bills and record payments | | | yes | yes | yes |
| Doctors, rooms, beds, equipment | | | manage | | manage |
| Medicine catalogue | | search | | | manage |
| Delete or deactivate records | | | | | yes |

## API overview

Base URL `/api`. Everything except login, registration, the doctor list, departments and appointment slot lookup needs a `Bearer` token.

| Group | Endpoints |
| --- | --- |
| Auth | `POST /auth/admin/login`, `/auth/doctor/login`, `/auth/patient/login` (rate limited) |
| Patients | `GET/POST /patients`, `GET/PUT/DELETE /patients/:id`, `POST /patients/register`, `POST /patients/:id/admit`, `POST /patients/admissions/:id/discharge`, `GET /patients/:id/profile\|portal\|appointments\|report/pdf`, `POST /patients/:id/reset-pin` |
| Appointments | `GET/POST /appointments`, `PATCH /appointments/:id/status`, `GET /appointments/availability/:doctorId?date=` |
| Doctors | `GET /doctors`, `GET /doctors/my-patients\|my-appointments\|my-availability`, availability and admin CRUD |
| Medicines | `GET /medicines?q=`, `POST/PUT/DELETE /medicines` (admin) |
| Prescriptions | `POST /prescriptions` (doctor), `GET /prescriptions?patient_id=`, `GET /prescriptions/:id`, `PATCH /prescriptions/:id/status`, `GET /prescriptions/:id/pdf` |
| Billing | `GET/POST /billing`, `GET /billing/summary`, `GET /billing/:id`, `PATCH /billing/:id/pay`, `PATCH /billing/:id/status`, `GET /billing/:id/pdf` |
| Resources | rooms, beds, equipment CRUD, `GET /resources/dashboard`, `GET /resources/admissions/current`, `GET /resources/departments` |

## Security notes

- Every route checks the caller's role; patients can only reach their own data.
- Passwords and patient PINs are stored as bcrypt hashes. Logins are rate limited.
- All request bodies are validated with `zod`, SQL uses parameters only, and errors returned to clients are generic (details are logged on the server).
- The frontend escapes all database values before inserting them into the page, and `helmet` sets a content security policy.
- Patients, doctors and bills are deactivated, not deleted, so history is kept.
- Multi-step operations (admission with equipment and bill, payments, prescriptions with a pharmacy bill) run in a single SQL transaction.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` / `npm run dev` | Run the server (`dev` restarts on changes) |
| `npm run db:init` | Run `database/schema.sql` (drops and recreates the database) |
| `npm run db:seed` | Load demo data, including prescriptions and typed bills |
| `npm run setup` | `db:init` then `db:seed` |
| `npm test` | Run the API tests (they use a stubbed database, so SQL Server is not needed) |

## Deployment

The server serves the frontend itself. For Vercel, `vercel.json` routes everything to `backend/index.js` and bundles `frontend/`. Set the environment variables in the project settings and make sure SQL Server is reachable from there.

## Screenshots

| Home | Patient overview | Booking on a phone |
| --- | --- | --- |
| ![Home](docs/screenshots/home.png) | ![Patient dashboard](docs/screenshots/patient-dashboard.png) | ![Booking](docs/screenshots/booking-mobile.png) |

The screenshots were captured against sample data.
