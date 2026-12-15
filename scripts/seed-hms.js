// scripts/seed-hms.js — fill the SQLite database with demo data.
//   npm run seed        wipes the demo tables and re-creates the sample hospital
// Also used automatically the first time the server starts on an empty database.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const db = require('../backend/db');
const hospital = require('../backend/services/hospital');

const departments = [
  { name: 'Emergency', floor: 1, description: '24/7 emergency and trauma care' },
  { name: 'ICU', floor: 2, description: 'Intensive care unit' },
  { name: 'Cardiology', floor: 3, description: 'Heart and vascular care' },
  { name: 'Neurology', floor: 4, description: 'Brain and nervous system care' },
  { name: 'General Medicine', floor: 4, description: 'General medical care' },
  { name: 'Pediatrics', floor: 5, description: 'Children care' },
  { name: 'Orthopedics', floor: 2, description: 'Bones and joints' },
  { name: 'Oncology', floor: 4, description: 'Cancer care' },
  { name: 'Gastroenterology', floor: 4, description: 'Digestive system care' },
  { name: 'Nephrology', floor: 3, description: 'Kidney care' },
];

const doctors = [
  { name: 'Dr. Ahmed Raza', specialization: 'Emergency Medicine', department: 'Emergency', phone: '0300-1111001', email: 'ahmed.raza@hospital.com', license: 'LIC-001', password: 'Ahmed@123' },
  { name: 'Dr. Sara Khan', specialization: 'Intensive Care', department: 'ICU', phone: '0300-1111002', email: 'sara.khan@hospital.com', license: 'LIC-002', password: 'Sara@123' },
  { name: 'Dr. Bilal Hussain', specialization: 'Cardiology', department: 'Cardiology', phone: '0300-1111003', email: 'bilal.h@hospital.com', license: 'LIC-003', password: 'Bilal@123' },
  { name: 'Dr. Fatima Malik', specialization: 'Neurology', department: 'Neurology', phone: '0300-1111004', email: 'fatima.m@hospital.com', license: 'LIC-004', password: 'Fatima@123' },
  { name: 'Dr. Usman Tariq', specialization: 'General Medicine', department: 'General Medicine', phone: '0300-1111005', email: 'usman.t@hospital.com', license: 'LIC-005', password: 'Usman@123' },
];

const patients = [
  { name: 'Muhammad Ali Raza', dob: '1985-03-15', gender: 'Male', blood: 'B+', phone: '0321-5550001', email: 'ali.raza@email.com', address: 'House 5, Model Town, Lahore', contactName: 'Fatima Raza', contactPhone: '0321-5550002', pin: '100001' },
  { name: 'Ayesha Nadeem', dob: '1992-07-22', gender: 'Female', blood: 'O+', phone: '0322-5550003', email: 'ayesha.n@email.com', address: 'Street 3, Gulberg, Lahore', contactName: 'Ahmed Nadeem', contactPhone: '0322-5550004', pin: '100002' },
  { name: 'Tariq Mehmood', dob: '1965-11-08', gender: 'Male', blood: 'A-', phone: '0333-5550005', email: 'tariq.m@email.com', address: 'Flat 12, DHA Phase 4, Lahore', contactName: 'Sadia Mehmood', contactPhone: '0333-5550006', pin: '100003' },
  { name: 'Sana Iqbal', dob: '2001-04-30', gender: 'Female', blood: 'AB+', phone: '0311-5550007', email: 'sana.i@email.com', address: 'Block C, Johar Town, Lahore', contactName: 'Wasim Iqbal', contactPhone: '0311-5550008', pin: '100004' },
  { name: 'Hamid Ullah Khan', dob: '1978-09-12', gender: 'Male', blood: 'O-', phone: '0345-5550009', email: 'hamid.k@email.com', address: 'Village Road, Faisalabad', contactName: 'Rabia Khan', contactPhone: '0345-5550010', pin: '100005' },
  { name: 'Zainab Hussain', dob: '2010-02-17', gender: 'Female', blood: 'B-', phone: '0300-5550011', email: 'zainab.h@email.com', address: 'Near Masjid, Multan', contactName: 'Ali Hussain', contactPhone: '0300-5550012', pin: '100006' },
  { name: 'Adeel Chaudhry', dob: '1990-06-25', gender: 'Male', blood: 'A+', phone: '0312-5550013', email: 'adeel.c@email.com', address: 'Allama Iqbal Town, Lahore', contactName: 'Amna Chaudhry', contactPhone: '0312-5550014', pin: '100007' },
  { name: 'Noor Fatima', dob: '1955-12-01', gender: 'Female', blood: 'AB-', phone: '0302-5550015', email: 'noor.f@email.com', address: 'Rawalpindi, Punjab', contactName: 'Usman Fatima', contactPhone: '0302-5550016', pin: '100008' },
  { name: 'Rizwan Ahmed', dob: '1982-09-30', gender: 'Male', blood: 'O+', phone: '0303-5550017', email: 'rizwan.a@email.com', address: 'Garden Town, Lahore', contactName: 'Mehwish Ahmed', contactPhone: '0303-5550018', pin: '100009' },
  { name: 'Fariha Khalid', dob: '1995-01-20', gender: 'Female', blood: 'A+', phone: '0304-5550019', email: 'fariha.k@email.com', address: 'Wapda Town, Lahore', contactName: 'Khalid Saeed', contactPhone: '0304-5550020', pin: '100010' },
];

const rooms = [
  { number: 'E-101', type: 'Emergency', department: 'Emergency', floor: 1, beds: 4, rate: 3000 },
  { number: 'ICU-201', type: 'ICU', department: 'ICU', floor: 2, beds: 3, rate: 8000 },
  { number: 'C-301', type: 'General', department: 'Cardiology', floor: 3, beds: 4, rate: 4000 },
  { number: 'N-401', type: 'General', department: 'Neurology', floor: 4, beds: 4, rate: 3500 },
  { number: 'G-501', type: 'General', department: 'General Medicine', floor: 4, beds: 6, rate: 2500 },
];

const equipment = [
  { name: 'Ventilator A', type: 'Ventilator', serial: 'VNT-001', department: 'ICU' },
  { name: 'O2 Concentrator 1', type: 'O2 Concentrator', serial: 'O2C-001', department: 'ICU' },
  { name: 'ECG Monitor A', type: 'ECG Monitor', serial: 'ECG-001', department: 'Cardiology' },
  { name: 'Defibrillator A', type: 'Defibrillator', serial: 'DEF-001', department: 'Emergency' },
  { name: 'Infusion Pump A', type: 'Infusion Pump', serial: 'INF-001', department: 'General Medicine' },
];

const staff = [
  { username: 'admin', fullName: 'System Administrator', role: 'Super Admin', email: 'admin@hospital.com', password: 'Admin@12345' },
  { username: 'reception', fullName: 'Front Desk Staff', role: 'Receptionist', email: 'reception@hospital.com', password: 'Reception@123' },
  { username: 'finance', fullName: 'Finance Manager', role: 'Finance', email: 'finance@hospital.com', password: 'Finance@123' },
];

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const availability = {
  'Dr. Ahmed Raza': { days: WEEKDAYS, start: '08:00:00', end: '16:00:00' },
  'Dr. Sara Khan': { days: WEEKDAYS, start: '09:00:00', end: '17:00:00' },
  'Dr. Bilal Hussain': { days: WEEKDAYS, start: '10:00:00', end: '18:00:00' },
  'Dr. Fatima Malik': { days: ['Monday', 'Wednesday', 'Friday'], start: '08:00:00', end: '14:00:00' },
  'Dr. Usman Tariq': { days: ['Tuesday', 'Thursday', 'Saturday'], start: '08:00:00', end: '16:00:00' },
};

const demoPrescriptions = [
  { patient: 'Ayesha Nadeem', doctor: 'Dr. Sara Khan', notes: 'Post-ICU care', items: [
    { medicine: 'Augmentin', dosage: '1 tablet', frequency: 'Twice daily', duration: '7 days', quantity: 14, instructions: 'After meals' },
    { medicine: 'Panadol', dosage: '1 tablet', frequency: 'When needed', duration: '5 days', quantity: 10, instructions: 'Max 4 per day' },
    { medicine: 'Ventolin', dosage: '2 puffs', frequency: 'Every 6 hours', duration: '14 days', quantity: 1, instructions: 'Rinse mouth after use' },
  ] },
  { patient: 'Tariq Mehmood', doctor: 'Dr. Bilal Hussain', notes: 'Cardiac follow-up', items: [
    { medicine: 'Lipitor', dosage: '1 tablet', frequency: 'Once at night', duration: '30 days', quantity: 30, instructions: '' },
    { medicine: 'Ascard', dosage: '1 tablet', frequency: 'Once daily', duration: '30 days', quantity: 30, instructions: 'After breakfast' },
    { medicine: 'Concor', dosage: '1 tablet', frequency: 'Once daily', duration: '30 days', quantity: 30, instructions: '' },
  ] },
];

const history = [
  { patient: 'Tariq Mehmood', doctor: 'Dr. Bilal Hussain', diagnosis: 'Hypertension', treatment: 'Lifestyle changes and beta blocker', allergies: 'Penicillin', chronic: 'Hypertension', notes: 'Review blood pressure in 4 weeks.' },
  { patient: 'Ayesha Nadeem', doctor: 'Dr. Sara Khan', diagnosis: 'Acute respiratory failure', treatment: 'Ventilator support, antibiotics', allergies: 'None known', chronic: 'Asthma', notes: 'Weaned off ventilator on day 3.' },
  { patient: 'Muhammad Ali Raza', doctor: 'Dr. Usman Tariq', diagnosis: 'Seasonal flu', treatment: 'Rest, fluids, paracetamol', allergies: 'None known', chronic: '', notes: '' },
];

const messages = [
  { name: 'Hira Anwar', email: 'hira.anwar@email.com', phone: '0301-5550101', subject: 'Visiting hours for the ICU', message: 'Could you please tell me the visiting hours for the ICU on weekends? My father was admitted yesterday.', status: 'New' },
  { name: 'Bilal Sheikh', email: 'bilal.sheikh@email.com', phone: '', subject: 'Request for a copy of my lab report', message: 'I had blood tests done last week and would like a printed copy of the report. How can I collect it?', status: 'Read' },
];

const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const appointments = [
  { patient: 'Muhammad Ali Raza', doctor: 'Dr. Ahmed Raza', date: addDays(0), start: '09:00:00', end: '09:30:00', type: 'Consultation', reason: 'Fever and cough' },
  { patient: 'Ayesha Nadeem', doctor: 'Dr. Sara Khan', date: addDays(1), start: '10:00:00', end: '10:30:00', type: 'Follow-Up', reason: 'Post-ICU check' },
  { patient: 'Tariq Mehmood', doctor: 'Dr. Bilal Hussain', date: addDays(2), start: '11:00:00', end: '11:30:00', type: 'Consultation', reason: 'Chest pain' },
];

const WIPE = ['Contact_Messages', 'Payments', 'Bill_Items', 'Billing', 'Prescription_Items', 'Prescriptions', 'Patient_Assignments',
  'Appointments', 'Doctor_Availability', 'Patient_Admissions', 'Medical_History', 'Equipment', 'Beds', 'Rooms', 'Doctors',
  'Admin_Users', 'Patients', 'Departments', 'Audit_Log'];

async function seed({ quiet = false } = {}) {
  const log = quiet ? () => {} : console.log;
  const conn = db.getDb();
  if (!db.hasSchema(conn)) db.applySchema(conn);

  await db.withTransaction(async ({ q }) => {
    conn.exec('PRAGMA defer_foreign_keys = ON');
    for (const t of WIPE) await q(`DELETE FROM ${t}`);
    conn.exec(`DELETE FROM sqlite_sequence WHERE name IN (${WIPE.map((t) => `'${t}'`).join(',')})`);
    conn.exec("INSERT INTO sqlite_sequence (name, seq) VALUES ('Patients', 999)");

    const id = async (sql, params) => (await q(sql, params)).recordset[0]?.id;
    const deptIds = {};
    for (const d of departments) {
      deptIds[d.name] = (await q('INSERT INTO Departments (Name, Floor, Description) VALUES (@n, @f, @d)', { n: d.name, f: d.floor, d: d.description })).insertId;
    }

    const doctorIds = {};
    for (const d of doctors) {
      doctorIds[d.name] = (await q(`
        INSERT INTO Doctors (Full_Name, Specialization, Department_ID, Phone, Email, License_Number, Password_Hash)
        VALUES (@n, @s, @dept, @p, @e, @l, @h)`,
      { n: d.name, s: d.specialization, dept: deptIds[d.department], p: d.phone, e: d.email, l: d.license, h: await bcrypt.hash(d.password, 10) })).insertId;
    }

    const patientIds = {};
    for (const p of patients) {
      patientIds[p.name] = (await q(`
        INSERT INTO Patients (Full_Name, Date_Of_Birth, Gender, Blood_Group, Phone, Email, Address,
          Emergency_Contact_Name, Emergency_Contact_Phone, Portal_PIN_Hash)
        VALUES (@n, @dob, @g, @b, @ph, @e, @a, @cn, @cp, @pin)`,
      { n: p.name, dob: p.dob, g: p.gender, b: p.blood, ph: p.phone, e: p.email, a: p.address, cn: p.contactName, cp: p.contactPhone, pin: await bcrypt.hash(p.pin, 10) })).insertId;
    }

    for (const r of rooms) {
      const roomId = (await q(`
        INSERT INTO Rooms (Room_Number, Room_Type, Department_ID, Floor, Total_Beds, Daily_Rate)
        VALUES (@n, @t, @d, @f, @b, @r)`,
      { n: r.number, t: r.type, d: deptIds[r.department], f: r.floor, b: r.beds, r: r.rate })).insertId;
      for (let i = 1; i <= r.beds; i += 1) {
        await q('INSERT INTO Beds (Bed_Number, Room_ID, Bed_Type) VALUES (@n, @r, @t)',
          { n: `${r.number}-${i}`, r: roomId, t: r.type === 'ICU' ? 'ICU' : 'Standard' });
      }
    }

    for (const e of equipment) {
      await q(`INSERT INTO Equipment (Name, Equipment_Type, Serial_Number, Department_ID, Purchase_Date)
               VALUES (@n, @t, @s, @d, date('now','localtime'))`, { n: e.name, t: e.type, s: e.serial, d: deptIds[e.department] });
    }

    for (const s of staff) {
      await q('INSERT INTO Admin_Users (Username, Password_Hash, Full_Name, Role, Email) VALUES (@u, @h, @n, @r, @e)',
        { u: s.username, h: await bcrypt.hash(s.password, 10), n: s.fullName, r: s.role, e: s.email });
    }

    for (const d of doctors) {
      const sched = availability[d.name];
      for (const day of sched.days) {
        await q('INSERT INTO Doctor_Availability (Doctor_ID, Day_Of_Week, Start_Time, End_Time) VALUES (@d, @day, @s, @e)',
          { d: doctorIds[d.name], day, s: sched.start, e: sched.end });
      }
    }

    for (const a of appointments) {
      await q(`INSERT INTO Appointments (Patient_ID, Doctor_ID, Appointment_Date, Start_Time, End_Time, Type, Reason)
               VALUES (@p, @d, @date, @s, @e, @t, @r)`,
      { p: patientIds[a.patient], d: doctorIds[a.doctor], date: a.date, s: a.start, e: a.end, t: a.type, r: a.reason });
    }

    // Admissions go through the same service the API uses (bed pick, triggers, first bill)
    const admissions = [
      { patient: 'Ayesha Nadeem', doctor: 'Dr. Sara Khan', department: 'ICU', roomType: 'ICU', admissionType: 'Emergency', diagnosis: 'Respiratory failure', notes: 'Seeded ICU admission' },
      { patient: 'Noor Fatima', doctor: 'Dr. Usman Tariq', department: 'General Medicine', roomType: 'General', admissionType: 'Transfer', diagnosis: 'Chemotherapy session', notes: 'Seeded general medicine admission' },
    ];
    for (const a of admissions) {
      const admissionId = await hospital.admitPatient(q, {
        patientId: patientIds[a.patient], doctorId: doctorIds[a.doctor], departmentId: deptIds[a.department],
        roomType: a.roomType, admissionType: a.admissionType, diagnosis: a.diagnosis, notes: a.notes,
      });
      if (a.department !== 'ICU') {
        const pump = await id("SELECT Equipment_ID AS id FROM Equipment WHERE Name='Infusion Pump A'");
        await q(`INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Assigned_By, Notes) VALUES (@a, @e, @d, 'Seeded equipment requirement')`,
          { a: admissionId, e: pump, d: doctorIds[a.doctor] });
        await q(`UPDATE Equipment SET Status='In-Use' WHERE Equipment_ID=@e`, { e: pump });
      }
      await hospital.generateBill(q, admissionId);
    }

    for (const rx of demoPrescriptions) {
      const pid = patientIds[rx.patient];
      const rxId = (await q(`INSERT INTO Prescriptions (Patient_ID, Doctor_ID, Expiry_Date, Notes)
                             VALUES (@p, @d, date('now','localtime','+30 day'), @n)`, { p: pid, d: doctorIds[rx.doctor], n: rx.notes })).insertId;
      const lines = [];
      let total = 0;
      for (const it of rx.items) {
        const med = (await q('SELECT Medicine_ID, Name, Strength, Unit_Price FROM Medicines WHERE Name=@n', { n: it.medicine })).recordset[0];
        const name = `${med.Name} ${med.Strength || ''}`.trim();
        total += med.Unit_Price * it.quantity;
        lines.push({ name, qty: it.quantity, price: med.Unit_Price });
        await q(`INSERT INTO Prescription_Items (Prescription_ID, Medicine_ID, Medicine_Name, Dosage, Frequency, Duration, Instructions, Quantity, Unit_Price)
                 VALUES (@r, @m, @n, @d, @f, @du, @i, @q, @p)`,
        { r: rxId, m: med.Medicine_ID, n: name, d: it.dosage, f: it.frequency, du: it.duration, i: it.instructions || null, q: it.quantity, p: med.Unit_Price });
      }
      const billId = (await q(`INSERT INTO Billing (Patient_ID, Prescription_ID, Billing_Type, Due_Date, Medicine_Charges, Notes)
                               VALUES (@p, @r, 'Pharmacy', date('now','localtime','+7 day'), @t, 'Pharmacy bill for prescription')`, { p: pid, r: rxId, t: total })).insertId;
      for (const l of lines) {
        await q(`INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price) VALUES (@b, 'Medicine', @d, @q, @p)`,
          { b: billId, d: l.name, q: l.qty, p: l.price });
      }
    }

    const paidBill = (await q(`INSERT INTO Billing (Patient_ID, Billing_Type, Due_Date, Doctor_Charges, Amount_Paid, Payment_Method, Payment_Status, Notes)
      VALUES (@p, 'Consultation', date('now','localtime','+7 day'), 1500, 1500, 'Cash', 'Paid', 'General consultation')`, { p: patientIds['Muhammad Ali Raza'] })).insertId;
    await q(`INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price) VALUES (@b, 'Doctor', 'Consultation fee', 1, 1500)`, { b: paidBill });
    await q(`INSERT INTO Payments (Bill_ID, Amount, Method, Received_By) VALUES (@b, 1500, 'Cash', 'Front Desk')`, { b: paidBill });

    for (const h of history) {
      await q(`INSERT INTO Medical_History (Patient_ID, Doctor_ID, Diagnosis, Treatment, Allergies, Chronic_Conditions, Notes)
               VALUES (@p, @d, @di, @t, @a, @c, @n)`,
      { p: patientIds[h.patient], d: doctorIds[h.doctor], di: h.diagnosis, t: h.treatment, a: h.allergies, c: h.chronic || null, n: h.notes || null });
    }

    for (const m of messages) {
      await q('INSERT INTO Contact_Messages (Name, Email, Phone, Subject, Message, Status) VALUES (@n, @e, @p, @s, @m, @st)',
        { n: m.name, e: m.email, p: m.phone || null, s: m.subject, m: m.message, st: m.status });
    }
  });

  log('Seed complete. Demo logins:');
  for (const s of staff) log(`  ${s.role.padEnd(12)} ${s.username} / ${s.password}`);
  for (const d of doctors) log(`  Doctor       ${d.email} / ${d.password}`);
  patients.slice(0, 3).forEach((p, i) => log(`  Patient      ID ${1000 + i} / PIN ${p.pin}  (${p.name})`));
}

module.exports = { seed };

if (require.main === module) {
  seed().then(() => db.close()).catch((err) => { console.error(err); process.exit(1); });
}
