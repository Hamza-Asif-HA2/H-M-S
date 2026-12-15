const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const sql = require('mssql');
const { buildConfig } = require('../backend/db');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const cfg = buildConfig();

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

const extraStaff = [
  { username: 'reception', fullName: 'Front Desk Staff', role: 'Receptionist', email: 'reception@hospital.com', password: 'Reception@123' },
  { username: 'finance', fullName: 'Finance Manager', role: 'Finance', email: 'finance@hospital.com', password: 'Finance@123' },
];

const adminUser = {
  username: 'admin',
  fullName: 'System Administrator',
  role: 'Super Admin',
  email: 'admin@hospital.com',
  password: 'Admin@12345',
};

const doctorAvailabilities = [
  { doctor: 'Dr. Ahmed Raza', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], start: '08:00:00', end: '16:00:00' },
  { doctor: 'Dr. Sara Khan', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], start: '09:00:00', end: '17:00:00' },
  { doctor: 'Dr. Bilal Hussain', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], start: '10:00:00', end: '18:00:00' },
  { doctor: 'Dr. Fatima Malik', days: ['Monday', 'Wednesday', 'Friday'], start: '08:00:00', end: '14:00:00' },
  { doctor: 'Dr. Usman Tariq', days: ['Tuesday', 'Thursday', 'Saturday'], start: '08:00:00', end: '16:00:00' },
];

const appointmentSeeds = [
  { patient: 'Muhammad Ali Raza', doctor: 'Dr. Ahmed Raza', date: '2026-05-20', start: '09:00:00', end: '09:30:00', type: 'Consultation', reason: 'Fever and cough' },
  { patient: 'Ayesha Nadeem', doctor: 'Dr. Sara Khan', date: '2026-05-21', start: '10:00:00', end: '10:30:00', type: 'Follow-Up', reason: 'Post-ICU check' },
  { patient: 'Tariq Mehmood', doctor: 'Dr. Bilal Hussain', date: '2026-05-22', start: '11:00:00', end: '11:30:00', type: 'Consultation', reason: 'Chest pain' },
];

async function getId(pool, table, idColumn, nameColumn, value) {
  const result = await pool.request()
    .input('v', sql.NVarChar, value)
    .query(`SELECT TOP 1 ${idColumn} AS id FROM ${table} WHERE ${nameColumn} = @v`);
  if (!result.recordset.length) throw new Error(`Missing ${table}.${nameColumn} = ${value}`);
  return result.recordset[0].id;
}

function timeToDate(timeText) {
  const match = String(timeText || '').trim().match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (!match) throw new Error(`Invalid seed time: ${timeText}`);
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3]);
  return new Date(Date.UTC(1970, 0, 1, hour, minute, second));
}

async function main() {
  const pool = await sql.connect(cfg);
  console.log('Connected to SQL Server');

  await pool.request().query(`
    DELETE FROM Payments;
    DELETE FROM Bill_Items;
    DELETE FROM Billing;
    DELETE FROM Prescription_Items;
    DELETE FROM Prescriptions;
    DELETE FROM Patient_Assignments;
    DELETE FROM Appointments;
    DELETE FROM Doctor_Availability;
    DELETE FROM Patient_Admissions;
    DELETE FROM Medical_History;
    DELETE FROM Equipment;
    DELETE FROM Beds;
    DELETE FROM Rooms;
    DELETE FROM Doctors;
    DELETE FROM Admin_Users;
    DELETE FROM Patients;
    DELETE FROM Departments;
    DBCC CHECKIDENT ('Departments', RESEED, 0);
    DBCC CHECKIDENT ('Doctors', RESEED, 0);
    DBCC CHECKIDENT ('Patients', RESEED, 999);
    DBCC CHECKIDENT ('Rooms', RESEED, 0);
    DBCC CHECKIDENT ('Beds', RESEED, 0);
    DBCC CHECKIDENT ('Equipment', RESEED, 0);
    DBCC CHECKIDENT ('Admin_Users', RESEED, 0);
    DBCC CHECKIDENT ('Doctor_Availability', RESEED, 0);
    DBCC CHECKIDENT ('Appointments', RESEED, 0);
    DBCC CHECKIDENT ('Patient_Admissions', RESEED, 0);
    DBCC CHECKIDENT ('Prescriptions', RESEED, 0);
    DBCC CHECKIDENT ('Prescription_Items', RESEED, 0);
    DBCC CHECKIDENT ('Billing', RESEED, 0);
    DBCC CHECKIDENT ('Bill_Items', RESEED, 0);
    DBCC CHECKIDENT ('Payments', RESEED, 0);
  `);

  for (const dep of departments) {
    await pool.request()
      .input('name', sql.NVarChar, dep.name)
      .input('floor', sql.Int, dep.floor)
      .input('desc', sql.NVarChar, dep.description)
      .query(`INSERT INTO Departments (Name, Floor, Description) VALUES (@name, @floor, @desc)`);
  }

  const deptIds = Object.fromEntries(await Promise.all(departments.map(async dep => [dep.name, await getId(pool, 'Departments', 'Department_ID', 'Name', dep.name)])));

  for (const doc of doctors) {
    const passwordHash = await bcrypt.hash(doc.password, 10);
    await pool.request()
      .input('name', sql.NVarChar, doc.name)
      .input('spec', sql.NVarChar, doc.specialization)
      .input('deptId', sql.Int, deptIds[doc.department])
      .input('phone', sql.NVarChar, doc.phone)
      .input('email', sql.NVarChar, doc.email)
      .input('license', sql.NVarChar, doc.license)
      .input('hash', sql.NVarChar, passwordHash)
      .query(`
        INSERT INTO Doctors (Full_Name, Specialization, Department_ID, Phone, Email, License_Number, Password_Hash, Is_Available, Is_Active)
        VALUES (@name, @spec, @deptId, @phone, @email, @license, @hash, 1, 1)
      `);
  }

  const patientPins = {};
  for (const pat of patients) {
    patientPins[pat.name] = pat.pin;
    await pool.request()
      .input('name', sql.NVarChar, pat.name)
      .input('dob', sql.Date, pat.dob)
      .input('gender', sql.NVarChar, pat.gender)
      .input('blood', sql.NVarChar, pat.blood)
      .input('phone', sql.NVarChar, pat.phone)
      .input('email', sql.NVarChar, pat.email)
      .input('address', sql.NVarChar, pat.address)
      .input('cname', sql.NVarChar, pat.contactName)
      .input('cphone', sql.NVarChar, pat.contactPhone)
      .input('pin', sql.NVarChar, await bcrypt.hash(pat.pin, 10))
      .query(`
        INSERT INTO Patients (Full_Name, Date_Of_Birth, Gender, Blood_Group, Phone, Email, Address, Emergency_Contact_Name, Emergency_Contact_Phone, Portal_PIN_Hash, Is_Active)
        VALUES (@name, @dob, @gender, @blood, @phone, @email, @address, @cname, @cphone, @pin, 1)
      `);
  }

  for (const room of rooms) {
    await pool.request()
      .input('number', sql.NVarChar, room.number)
      .input('type', sql.NVarChar, room.type)
      .input('deptId', sql.Int, deptIds[room.department])
      .input('floor', sql.Int, room.floor)
      .input('beds', sql.Int, room.beds)
      .input('rate', sql.Decimal(10,2), room.rate)
      .query(`
        INSERT INTO Rooms (Room_Number, Room_Type, Department_ID, Floor, Total_Beds, Daily_Rate, Occupied_Beds, Is_Operational)
        VALUES (@number, @type, @deptId, @floor, @beds, @rate, 0, 1)
      `);
  }

  const roomIds = Object.fromEntries(await Promise.all(rooms.map(async room => [room.number, await getId(pool, 'Rooms', 'Room_ID', 'Room_Number', room.number)])));

  for (const room of rooms) {
    for (let i = 1; i <= room.beds; i += 1) {
      const bedNumber = `${room.number}-${i}`;
      await pool.request()
        .input('bedNumber', sql.NVarChar, bedNumber)
        .input('roomId', sql.Int, roomIds[room.number])
        .input('bedType', sql.NVarChar, i === 1 && room.type === 'ICU' ? 'ICU' : 'Standard')
        .query(`
          INSERT INTO Beds (Bed_Number, Room_ID, Bed_Type, Status, Last_Sanitized)
          VALUES (@bedNumber, @roomId, @bedType, 'Available', GETDATE())
        `);
    }
  }

  for (const item of equipment) {
    await pool.request()
      .input('name', sql.NVarChar, item.name)
      .input('type', sql.NVarChar, item.type)
      .input('serial', sql.NVarChar, item.serial)
      .input('deptId', sql.Int, deptIds[item.department])
      .query(`
        INSERT INTO Equipment (Name, Equipment_Type, Serial_Number, Department_ID, Status, Purchase_Date, Notes)
        VALUES (@name, @type, @serial, @deptId, 'Available', GETDATE(), NULL)
      `);
  }

  const adminHash = await bcrypt.hash(adminUser.password, 10);
  await pool.request()
    .input('username', sql.NVarChar, adminUser.username)
    .input('hash', sql.NVarChar, adminHash)
    .input('fullName', sql.NVarChar, adminUser.fullName)
    .input('role', sql.NVarChar, adminUser.role)
    .input('email', sql.NVarChar, adminUser.email)
    .query(`
      INSERT INTO Admin_Users (Username, Password_Hash, Full_Name, Role, Email, Is_Active)
      VALUES (@username, @hash, @fullName, @role, @email, 1)
    `);
  for (const staff of extraStaff) {
    await pool.request()
      .input('username', sql.NVarChar, staff.username)
      .input('hash', sql.NVarChar, await bcrypt.hash(staff.password, 10))
      .input('fullName', sql.NVarChar, staff.fullName)
      .input('role', sql.NVarChar, staff.role)
      .input('email', sql.NVarChar, staff.email)
      .query(`INSERT INTO Admin_Users (Username, Password_Hash, Full_Name, Role, Email, Is_Active)
              VALUES (@username, @hash, @fullName, @role, @email, 1)`);
  }

  for (const doc of doctors) {
    const doctorSchedule = doctorAvailabilities.find(x => x.doctor === doc.name);
    const doctorId = await getId(pool, 'Doctors', 'Doctor_ID', 'Email', doc.email);
    for (const day of doctorSchedule.days) {
      await pool.request()
        .input('doctorId', sql.Int, doctorId)
        .input('day', sql.NVarChar, day)
        .input('start', sql.Time, timeToDate(doctorSchedule.start))
        .input('end', sql.Time, timeToDate(doctorSchedule.end))
        .query(`
          INSERT INTO Doctor_Availability (Doctor_ID, Day_Of_Week, Start_Time, End_Time, Is_Active)
          VALUES (@doctorId, @day, @start, @end, 1)
        `);
    }
  }

  for (const appt of appointmentSeeds) {
    const patientId = await getId(pool, 'Patients', 'Patient_ID', 'Full_Name', appt.patient);
    const doctorId = await getId(pool, 'Doctors', 'Doctor_ID', 'Full_Name', appt.doctor);
    await pool.request()
      .input('patientId', sql.Int, patientId)
      .input('doctorId', sql.Int, doctorId)
      .input('date', sql.Date, appt.date)
      .input('start', sql.Time, timeToDate(appt.start))
      .input('end', sql.Time, timeToDate(appt.end))
      .input('type', sql.NVarChar, appt.type)
      .input('reason', sql.NVarChar, appt.reason)
      .query(`
        INSERT INTO Appointments (Patient_ID, Doctor_ID, Appointment_Date, Start_Time, End_Time, Type, Reason, Status)
        VALUES (@patientId, @doctorId, @date, @start, @end, @type, @reason, 'Scheduled')
      `);
  }

  const admissionCases = [
    { patient: 'Ayesha Nadeem', doctor: 'Dr. Sara Khan', department: 'ICU', room: 'ICU-201', bed: 'ICU-201-1', admissionType: 'Emergency', diagnosis: 'Respiratory failure', notes: 'Auto-seeded ICU admission' },
    { patient: 'Noor Fatima', doctor: 'Dr. Usman Tariq', department: 'General Medicine', room: 'G-501', bed: 'G-501-1', admissionType: 'Transfer', diagnosis: 'Chemotherapy session', notes: 'Auto-seeded general medicine admission' },
  ];

  for (const adm of admissionCases) {
    const patientId = await getId(pool, 'Patients', 'Patient_ID', 'Full_Name', adm.patient);
    const doctorId = await getId(pool, 'Doctors', 'Doctor_ID', 'Full_Name', adm.doctor);
    const deptId = deptIds[adm.department];
    const roomId = await getId(pool, 'Rooms', 'Room_ID', 'Room_Number', adm.room);
    const bedId = await getId(pool, 'Beds', 'Bed_ID', 'Bed_Number', adm.bed);
    const admitRes = await pool.request()
      .input('PatientID', sql.Int, patientId)
      .input('DoctorID', sql.Int, doctorId)
      .input('DepartmentID', sql.Int, deptId)
      .input('RoomType', sql.NVarChar, adm.department === 'ICU' ? 'ICU' : 'General')
      .input('AdmissionType', sql.NVarChar, adm.admissionType)
      .input('Diagnosis', sql.NVarChar, adm.diagnosis)
      .input('Notes', sql.NVarChar, adm.notes)
      .output('NewAdmissionID', sql.Int)
      .execute('sp_AdmitPatient');

    const admissionId = admitRes.output.NewAdmissionID;
    await pool.request()
      .input('AdmissionID', sql.Int, admissionId)
      .input('PaymentMethod', sql.NVarChar, null)
      .execute('sp_GenerateBill');

    if (adm.department !== 'ICU') {
      const equipId = await getId(pool, 'Equipment', 'Equipment_ID', 'Name', 'Infusion Pump A');
      await pool.request()
        .input('aid', sql.Int, admissionId)
        .input('eid', sql.Int, equipId)
        .input('assignedBy', sql.Int, doctorId)
        .input('notes', sql.NVarChar, 'Seeded equipment requirement')
        .query(`INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Assigned_By, Notes) VALUES (@aid, @eid, @assignedBy, @notes)`);
      await pool.request().input('eid', sql.Int, equipId).query(`UPDATE Equipment SET Status = 'In-Use' WHERE Equipment_ID = @eid`);
    }
  }

  // Demo prescriptions (medicine names come from the Medicines catalogue) and typed bills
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
  for (const rx of demoPrescriptions) {
    const patientId = await getId(pool, 'Patients', 'Patient_ID', 'Full_Name', rx.patient);
    const doctorId = await getId(pool, 'Doctors', 'Doctor_ID', 'Full_Name', rx.doctor);
    const head = await pool.request()
      .input('pid', sql.Int, patientId).input('did', sql.Int, doctorId).input('notes', sql.NVarChar, rx.notes)
      .query(`INSERT INTO Prescriptions (Patient_ID, Doctor_ID, Expiry_Date, Notes)
              OUTPUT INSERTED.Prescription_ID VALUES (@pid, @did, DATEADD(DAY, 30, GETDATE()), @notes)`);
    const rxId = head.recordset[0].Prescription_ID;
    let total = 0;
    const lines = [];
    for (const it of rx.items) {
      const med = (await pool.request().input('n', sql.NVarChar, it.medicine)
        .query(`SELECT Medicine_ID, Name, Strength, Unit_Price FROM Medicines WHERE Name = @n`)).recordset[0];
      total += Number(med.Unit_Price) * it.quantity;
      lines.push({ med, it });
      await pool.request()
        .input('rid', sql.Int, rxId).input('mid', sql.Int, med.Medicine_ID)
        .input('name', sql.NVarChar, `${med.Name} ${med.Strength || ''}`.trim())
        .input('dosage', sql.NVarChar, it.dosage).input('freq', sql.NVarChar, it.frequency)
        .input('dur', sql.NVarChar, it.duration).input('ins', sql.NVarChar, it.instructions || null)
        .input('qty', sql.Int, it.quantity).input('price', sql.Decimal(10, 2), med.Unit_Price)
        .query(`INSERT INTO Prescription_Items (Prescription_ID, Medicine_ID, Medicine_Name, Dosage, Frequency, Duration, Instructions, Quantity, Unit_Price)
                VALUES (@rid, @mid, @name, @dosage, @freq, @dur, @ins, @qty, @price)`);
    }
    const bill = await pool.request()
      .input('pid', sql.Int, patientId).input('rid', sql.Int, rxId).input('total', sql.Decimal(10, 2), total)
      .query(`INSERT INTO Billing (Patient_ID, Prescription_ID, Billing_Type, Due_Date, Medicine_Charges, Notes)
              OUTPUT INSERTED.Bill_ID VALUES (@pid, @rid, 'Pharmacy', DATEADD(DAY, 7, GETDATE()), @total, 'Pharmacy bill for prescription')`);
    const billId = bill.recordset[0].Bill_ID;
    for (const { med, it } of lines) {
      await pool.request().input('bid', sql.Int, billId).input('d', sql.NVarChar, `${med.Name} ${med.Strength || ''}`.trim())
        .input('q', sql.Int, it.quantity).input('p', sql.Decimal(10, 2), med.Unit_Price)
        .query(`INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price) VALUES (@bid, 'Medicine', @d, @q, @p)`);
    }
  }

  const consultPatient = await getId(pool, 'Patients', 'Patient_ID', 'Full_Name', 'Muhammad Ali Raza');
  const consult = await pool.request().input('pid', sql.Int, consultPatient)
    .query(`INSERT INTO Billing (Patient_ID, Billing_Type, Due_Date, Doctor_Charges, Amount_Paid, Payment_Method, Payment_Status, Notes)
            OUTPUT INSERTED.Bill_ID VALUES (@pid, 'Consultation', DATEADD(DAY, 7, GETDATE()), 1500, 1500, 'Cash', 'Paid', 'General consultation')`);
  await pool.request().input('bid', sql.Int, consult.recordset[0].Bill_ID).query(`
    INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price) VALUES (@bid, 'Doctor', 'Consultation fee', 1, 1500);
    INSERT INTO Payments (Bill_ID, Amount, Method, Received_By) VALUES (@bid, 1500, 'Cash', 'Front Desk')`);

  console.log('Seed complete. Credentials:');
  console.log(`Admin: ${adminUser.username} / ${adminUser.password}`);
  for (const st of extraStaff) console.log(`${st.role}: ${st.username} / ${st.password}`);
  for (const doc of doctors) console.log(`Doctor: ${doc.email} / ${doc.password}`);
  for (const pat of patients) console.log(`Patient ${pat.name}: ID seeded by DB, PIN ${pat.pin}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
