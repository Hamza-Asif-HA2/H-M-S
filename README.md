# MediCore HMS

A hospital management system with a Node.js and Express API, a SQLite database (nothing to install), and a plain HTML, CSS and JavaScript frontend. Three portals share one design system: staff (administrators, front desk, finance), doctors and patients.

![Admin dashboard](docs/screenshots/admin-dashboard.png)

## Features

- **Appointments** with doctor availability, 30 minute slots and double-booking protection in the database.
- **Admissions** that pick a free bed, reserve equipment (ventilators, monitors) and release both on discharge.
- **Prescriptions with medicine names.** Doctors search a medicine catalogue (66 seeded medicines), set dose, frequency, duration and quantity, and the system creates a pharmacy bill from the catalogue prices. Patients see each medicine in their portal, and anyone with access can download a prescription PDF.
- **Billing types.** Every bill is a Consultation, Admission, Pharmacy, Lab, Procedure or Emergency bill. Bills have line items, a payment history (partial payments are supported), a revenue-by-type summary and a PDF.
- **Role-based access.** Patients see only their own record. Administrators, receptionists, finance staff and doctors each get only the tools their role needs.
- **Proper forms everywhere.** Every input is a real `<form>` with labels, required markers, HTML5 validation (`required`, `minlength`, `pattern`, `min`/`max`, `type`), a message next to each wrong field, focus on the first error, live re-checking as you type, character counters and show/hide for passwords. Errors found by the server (a duplicate licence number, no free ICU bed, a wrong current PIN) appear on the matching field too. See [Forms](#forms).
- **Modern interface.** Light and dark themes, responsive down to phone width, keyboard accessible.

| Prescription with medicine search | Bill with line items and payments |
| --- | --- |
| ![Prescription drawer](docs/screenshots/prescription.png) | ![Bill detail](docs/screenshots/bill-detail.png) |

## Tech stack

- Backend: Node.js 22.13 or newer, Express, JSON Web Tokens, `bcryptjs`, `zod` (validation), `helmet`, `express-rate-limit`, `pdfkit`
- Database: SQLite through the `node:sqlite` module built into Node.js (tables, triggers and views in `database/schema.sql`; the former stored procedures are functions in `backend/services/hospital.js`)
- Frontend: HTML, CSS and vanilla JavaScript (no build step)
- Tests: `node:test` and `supertest`

## Project structure

```
backend/
  index.js                 Express app (exports the app; listens only when run directly)
  db.js                    SQLite connection, query helper, withTransaction helper
  middleware/              auth.js (JWT + role guards), rateLimit.js
  utils/http.js            error handling, id and body validation helpers
  api/                     auth, patients, appointments, doctors, resources, billing, prescriptions, contact
  services/hospital.js     admit, discharge, bill generation, patient portal and profile
  services/pdf-service.js  bill, prescription and patient report PDFs
database/
  schema.sql               tables, triggers, views and the medicine catalogue
  hospital.db              the database file, created on first start (git-ignored)
frontend/
  main.css                 design system (tokens, components, light and dark themes)
  js/app.js                safe HTML templates, auth, API client, Form helper, toasts, modals, formatters
  js/layout.js             app shell (sidebar, topbar) and public site chrome
  js/rx.js                 prescription drawer with medicine search
  admin/ doctor/ patient/  portal pages;  index, about, contact, appointment-booking are public
scripts/                   run-schema.js, seed-hms.js
tests/                     API tests that run against a real in-memory SQLite database
```

## Getting started

You need Node.js 22.13 or newer (`node --version`). There is no database server to install.

**Easiest way (any computer):** install Node.js 22.13 or newer, copy the project folder, then

| | Windows | macOS / Linux | Any system |
| --- | --- | --- | --- |
| Start | double-click `start.bat` | `./start.sh` | `npm run launch` |
| Stop | double-click `stop.bat` | `./stop.sh` | `npm run stop` |

Start installs the packages the first time, creates and fills the database, starts the server in the background and opens http://localhost:3001. Running it again is safe. Server output goes to `server.log`.

Or by hand:

```bash
npm install
npm start
```

Open http://localhost:3001. The first start creates `database/hospital.db` and fills it with demo data (see the demo accounts below). To reset the demo data at any time run `npm run setup`.

Optional: copy `env.example` to `.env` to change settings.

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Signs login tokens. If it is missing the server makes a temporary one for local use (everyone is signed out on restart). Required when `NODE_ENV=production` |
| `DB_FILE` | Path of the SQLite file, default `database/hospital.db` |
| `FRONTEND_URL` | Extra allowed CORS origin (localhost is always allowed) |
| `PORT` | Server port, default 3001 |

## Demo accounts (created automatically on first start)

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
| Contact messages (inbox) | | | read | read | manage |
| Edit own details and PIN | yes | | | | |
| Add medical history notes | | yes | | | |
| Delete or deactivate records | | | | | yes |

## API overview

Base URL `/api`. Everything except login, registration, the doctor list, departments and appointment slot lookup needs a `Bearer` token.

| Group | Endpoints |
| --- | --- |
| Auth | `POST /auth/admin/login`, `/auth/doctor/login`, `/auth/patient/login` (rate limited) |
| Patients | `GET/POST /patients`, `GET/PUT/DELETE /patients/:id`, `POST /patients/register`, `POST /patients/:id/admit`, `POST /patients/admissions/:id/discharge`, `GET /patients/:id/profile\|portal\|appointments\|report/pdf`, `POST /patients/:id/reset-pin`, `POST /patients/:id/change-pin` (patient), `POST /patients/:id/history` (doctor) |
| Appointments | `GET/POST /appointments`, `PATCH /appointments/:id/status`, `GET /appointments/availability/:doctorId?date=` |
| Doctors | `GET /doctors`, `GET /doctors/my-patients\|my-appointments\|my-availability`, availability and admin CRUD |
| Medicines | `GET /medicines?q=`, `POST/PUT/DELETE /medicines` (admin) |
| Prescriptions | `POST /prescriptions` (doctor), `GET /prescriptions?patient_id=`, `GET /prescriptions/:id`, `PATCH /prescriptions/:id/status`, `GET /prescriptions/:id/pdf` |
| Billing | `GET/POST /billing`, `GET /billing/summary`, `GET /billing/:id`, `PATCH /billing/:id/pay`, `PATCH /billing/:id/status`, `GET /billing/:id/pdf` |
| Contact | `POST /contact` (public, rate limited), `GET /contact`, `PATCH /contact/:id/status` (staff) |
| Resources | rooms, beds, equipment CRUD, `GET /resources/dashboard`, `GET /resources/admissions/current`, `GET /resources/departments` |

## Security notes

- Every route checks the caller's role; patients can only reach their own data.
- Passwords and patient PINs are stored as bcrypt hashes. Logins are rate limited.
- All request bodies are validated with `zod` (the same rules as the form attributes), SQL uses parameters only, and errors returned to clients are generic (details are logged on the server).
- The frontend escapes all database values before inserting them into the page, and `helmet` sets a content security policy.
- Patients, doctors and bills are deactivated, not deleted, so history is kept.
- Multi-step operations (admission with equipment and bill, payments, prescriptions with a pharmacy bill) run in a single database transaction.

## Forms

Every page loads `frontend/js/app.js`, which contains a small `Form` helper that upgrades all forms automatically:

- **Native validation, custom messages.** The inputs carry the standard attributes (`required`, `minlength`, `maxlength`, `pattern`, `min`, `max`, `type=email`, `inputmode`, `autocomplete`). The helper turns the browser's validity state into a readable message under the field (`aria-invalid` and `aria-describedby` are set for screen readers).
- **Behaviour.** Fields are checked when you leave them and re-checked as you type; the first wrong field gets focus and a summary appears at the top; required fields get an asterisk; textareas show a character counter; password fields get a Show/Hide button; digit-only fields (PINs, IDs) ignore letters.
- **Cross-field rules** use data attributes: `data-match="#pin"` (confirm PIN) and `data-after="#start"` (end time after start time).
- **Server messages.** The API answers validation errors with `{ error, fields: { name: "message" } }`; `Form.fail(form, err)` puts each message on its input.
- **Search and filter bars** are `<form role="search">` elements.

Forms in the project: three sign-in forms, patient registration, contact, appointment booking, patient create/edit, admission, discharge, new bill, payment, doctor, room, bed, equipment, medicine, prescription (with a repeating medicine block), doctor weekly hours, medical history note, patient "My details" and "Change PIN", and the staff message status form.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` / `npm run dev` | Run the server (`dev` restarts on changes) |
| `npm run setup` | Re-create `database/hospital.db` and load the demo data |
| `npm run db:init` | Re-create the empty tables only |
| `npm run seed` | Wipe the data and load the demo data again |
| `npm test` | Run the API tests (each file gets its own in-memory SQLite database) |

## Database

SQLite keeps everything in one file, which makes the project easy to run and hand in. The rules that used to live in SQL Server are kept in the database itself:

- **Triggers:** room occupancy follows bed status, ICU admissions reserve an oxygen concentrator, double bookings (doctor or room) are rejected, admissions are audited, discharge frees the bed and equipment.
- **Views:** `vw_CurrentAdmissions`, `vw_AvailableBeds`, `vw_TodayAppointments`.
- **Services** (`backend/services/hospital.js`) replace the stored procedures: admit, discharge, generate bill, patient portal and profile.

The SQL Server version of the project is kept on the `feature/security-redesign` branch.

## Deployment

The server serves the frontend itself, so one Node process is enough (any VPS, Render, Railway or Fly.io with a persistent disk). Set `JWT_SECRET` and `NODE_ENV=production`. Vercel's file system is read-only and not persistent, so SQLite data would be lost there; use a host with a disk, or move the data layer to a hosted database.

## Screenshots

| Home | Patient overview | Booking on a phone |
| --- | --- | --- |
| ![Home](docs/screenshots/home.png) | ![Patient dashboard](docs/screenshots/patient-dashboard.png) | ![Booking](docs/screenshots/booking-mobile.png) |

The screenshots were captured against sample data.
