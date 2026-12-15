const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { app, db, ready, tokens, auth, api } = require('./helpers');

test.before(() => ready);
const one = (sql, p = {}) => db.getDb().prepare(sql).get(p);

// ---------- prescriptions ----------
test('prescription: needs at least one medicine', async () => {
  const res = await api('post', '/api/prescriptions', 'doctor', { patient_id: 1000, items: [] });
  assert.strictEqual(res.status, 400);
});

test('prescription: only doctors can write one', async () => {
  const res = await api('post', '/api/prescriptions', 'admin', { patient_id: 1000, items: [{ medicine_name: 'Panadol', quantity: 1 }] });
  assert.strictEqual(res.status, 403);
});

test('prescription: prices come from the catalogue and a Pharmacy bill is created', async () => {
  const med = one(`SELECT Medicine_ID, Name, Strength, Unit_Price FROM Medicines WHERE Name='Panadol'`);
  const res = await api('post', '/api/prescriptions', 'doctor', {
    patient_id: 1000, items: [{ medicine_id: med.Medicine_ID, quantity: 10, dosage: '1 tablet', frequency: 'Twice daily', unit_price: 9999 }],
  });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.total, med.Unit_Price * 10);
  const bill = one('SELECT * FROM Billing WHERE Bill_ID=@id', { id: res.body.bill_id });
  assert.strictEqual(bill.Billing_Type, 'Pharmacy');
  assert.strictEqual(bill.Total_Amount, med.Unit_Price * 10);
  const item = one('SELECT * FROM Prescription_Items WHERE Prescription_ID=@id', { id: res.body.prescription_id });
  assert.strictEqual(item.Medicine_Name, `${med.Name} ${med.Strength}`);
});

test('medicine search finds catalogue entries', async () => {
  const res = await api('get', '/api/medicines?q=para', 'doctor');
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.some((m) => /paracetamol/i.test(m.Generic_Name)));
});

// ---------- billing ----------
test('billing: patients cannot create bills', async () => {
  const res = await api('post', '/api/billing', 'patient', { patient_id: 1000, billing_type: 'Lab', items: [{ category: 'Lab', description: 'CBC', unit_price: 800 }] });
  assert.strictEqual(res.status, 403);
});

test('billing: rejects an unknown billing type', async () => {
  const res = await api('post', '/api/billing', 'admin', { patient_id: 1000, billing_type: 'Gift', items: [{ category: 'Lab', description: 'CBC', unit_price: 800 }] });
  assert.strictEqual(res.status, 400);
});

let labBill;
test('billing: creates a typed bill and maps categories to charge columns', async () => {
  const res = await api('post', '/api/billing', 'receptionist', {
    patient_id: 1000, billing_type: 'Lab', discount: 100,
    items: [{ category: 'Lab', description: 'CBC', quantity: 1, unit_price: 800 }, { category: 'Doctor', description: 'Review', quantity: 2, unit_price: 500 }],
  });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.total, 1700);
  labBill = res.body.bill_id;
  const row = one('SELECT * FROM Billing WHERE Bill_ID=@id', { id: labBill });
  assert.strictEqual(row.Lab_Charges, 800);
  assert.strictEqual(row.Doctor_Charges, 1000);
  assert.strictEqual(row.Total_Amount, 1700);
  assert.strictEqual(row.Balance, 1700);
});

test('billing: discount cannot exceed the subtotal', async () => {
  const res = await api('post', '/api/billing', 'admin', { patient_id: 1000, billing_type: 'Lab', discount: 5000, items: [{ category: 'Lab', description: 'CBC', unit_price: 800 }] });
  assert.strictEqual(res.status, 400);
});

test('billing: payment may not exceed the balance', async () => {
  const res = await api('patch', `/api/billing/${labBill}/pay`, 'admin', { amount: 99999, payment_method: 'Cash' });
  assert.strictEqual(res.status, 400);
  assert.match(res.body.error, /exceeds/);
});

test('billing: partial then full payment update the status and the payments ledger', async () => {
  let res = await api('patch', `/api/billing/${labBill}/pay`, 'admin', { amount: 700, payment_method: 'Card' });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(one('SELECT Payment_Status s, Balance b FROM Billing WHERE Bill_ID=@id', { id: labBill }).s, 'Partial');
  res = await api('patch', `/api/billing/${labBill}/pay`, 'admin', { payment_method: 'Cash' });
  assert.strictEqual(res.status, 200);
  const row = one('SELECT Payment_Status s, Balance b FROM Billing WHERE Bill_ID=@id', { id: labBill });
  assert.strictEqual(row.s, 'Paid');
  assert.strictEqual(row.b, 0);
  assert.strictEqual(one('SELECT COUNT(*) n FROM Payments WHERE Bill_ID=@id', { id: labBill }).n, 2);
  assert.strictEqual((await api('patch', `/api/billing/${labBill}/pay`, 'admin', { payment_method: 'Cash' })).status, 409);
});

test('patients only see their own bills regardless of the query string', async () => {
  const res = await api('get', '/api/billing?patient_id=1001', 'patient');
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.length > 0 && res.body.every((b) => b.Patient_ID === 1000));
});

// ---------- admissions (stored procedures ported to JS + triggers) ----------
test('admit: picks a bed, updates room occupancy, auto-assigns ICU oxygen and creates the first bill', async () => {
  db.getDb().exec(`INSERT INTO Equipment (Name, Equipment_Type, Serial_Number, Department_ID) VALUES ('O2 Concentrator 9', 'O2 Concentrator', 'O2C-009', 2)`);
  const before = one(`SELECT COUNT(*) n FROM Equipment WHERE Equipment_Type='O2 Concentrator' AND Status='Available'`).n;
  const res = await api('post', '/api/patients/1004/admit', 'admin', {
    doctor_id: 2, department_id: 2, room_type: 'ICU', admission_type: 'Emergency', diagnosis: 'Sepsis',
  });
  assert.strictEqual(res.status, 201);
  const adm = one('SELECT * FROM Patient_Admissions WHERE Admission_ID=@id', { id: res.body.admission_id });
  assert.strictEqual(adm.Status, 'Admitted');
  assert.strictEqual(one('SELECT Status s FROM Beds WHERE Bed_ID=@id', { id: adm.Bed_ID }).s, 'Occupied');
  assert.strictEqual(one('SELECT Occupied_Beds n FROM Rooms WHERE Room_ID=@id', { id: adm.Room_ID }).n >= 1, true);
  const after = one(`SELECT COUNT(*) n FROM Equipment WHERE Equipment_Type='O2 Concentrator' AND Status='Available'`).n;
  assert.strictEqual(after, before - 1);
  assert.strictEqual(one('SELECT COUNT(*) n FROM Billing WHERE Admission_ID=@id', { id: adm.Admission_ID }).n, 1);

  const again = await api('post', '/api/patients/1004/admit', 'admin', { doctor_id: 2, department_id: 2, room_type: 'ICU', admission_type: 'Emergency', diagnosis: 'x' });
  assert.strictEqual(again.status, 409);

  const discharge = await api('post', `/api/patients/admissions/${res.body.admission_id}/discharge`, 'admin', { notes: 'Recovered' });
  assert.strictEqual(discharge.status, 200);
  assert.strictEqual(one('SELECT Status s FROM Beds WHERE Bed_ID=@id', { id: adm.Bed_ID }).s, 'Available');
  assert.strictEqual(one(`SELECT COUNT(*) n FROM Equipment WHERE Equipment_Type='O2 Concentrator' AND Status='Available'`).n, before);
  assert.match(one('SELECT Notes n FROM Patient_Admissions WHERE Admission_ID=@id', { id: adm.Admission_ID }).n, /Discharge: Recovered/);
});

test('admit: no free bed gives a 400 with a message for the room type field', async () => {
  const res = await api('post', '/api/patients/1005/admit', 'admin', { doctor_id: 1, department_id: 3, room_type: 'ICU', admission_type: 'Elective', diagnosis: 'x' });
  assert.strictEqual(res.status, 400);
  assert.match(res.body.error, /NO_BED_AVAILABLE/);
  assert.ok(res.body.fields.room_type);
});

// ---------- appointments ----------
test('appointments: the trigger rejects a double booking with 409', async () => {
  const slot = { doctor_id: 5, appointment_date: '2031-01-06', start_time: '09:00', end_time: '09:30', type: 'Consultation', reason: 'Checkup' };
  const first = await api('post', '/api/appointments', 'patient', slot);
  assert.strictEqual(first.status, 201);
  const clash = await api('post', '/api/appointments', 'receptionist', { ...slot, patient_id: 1002, start_time: '09:15', end_time: '09:45' });
  assert.strictEqual(clash.status, 409);
  const ok = await api('post', '/api/appointments', 'receptionist', { ...slot, patient_id: 1002, start_time: '09:30', end_time: '10:00' });
  assert.strictEqual(ok.status, 201);
  // a consultation bill is created with the booking
  assert.strictEqual(one(`SELECT COUNT(*) n FROM Billing WHERE Appointment_ID=@id AND Billing_Type='Consultation'`, { id: first.body.appointment_id }).n, 1);
});

test('appointments: availability shows booked slots', async () => {
  const res = await request(app).get('/api/appointments/availability/5?date=2031-01-06');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.slots.find((s) => s.time === '09:00').available, false);
});

// ---------- forms: server-side field errors ----------
test('room form: an unknown type and a duplicate number come back as field errors', async () => {
  let res = await api('post', '/api/resources/rooms', 'admin', { room_number: 'Z-1', room_type: 'Spa', department_id: 1, total_beds: 2 });
  assert.strictEqual(res.status, 400);
  assert.ok(res.body.fields.room_type);
  res = await api('post', '/api/resources/rooms', 'admin', { room_number: 'E-101', room_type: 'General', department_id: 1, total_beds: 2 });
  assert.strictEqual(res.status, 409);
  assert.ok(res.body.fields.room_number);
});

test('doctor form: duplicate licence number is reported on the licence field', async () => {
  const res = await api('post', '/api/doctors', 'admin', { full_name: 'Dr. Test Case', specialization: 'ENT', department_id: 1, license_number: 'LIC-001' });
  assert.strictEqual(res.status, 409);
  assert.ok(res.body.fields.license_number);
});

// ---------- contact form ----------
test('contact form: validates every field and shows messages per field', async () => {
  const res = await request(app).post('/api/contact').send({ name: 'A', email: 'nope', subject: '', message: 'short' });
  assert.strictEqual(res.status, 400);
  for (const f of ['name', 'email', 'subject', 'message']) assert.ok(res.body.fields[f], `missing message for ${f}`);
});

test('contact form: a message is saved and only staff can read it', async () => {
  const sent = await request(app).post('/api/contact').send({
    name: 'Sara Ahmed', email: 'sara@example.com', phone: '0300-1234567', subject: 'Opening hours', message: 'What are your OPD opening hours on Saturday?',
  });
  assert.strictEqual(sent.status, 201);
  assert.strictEqual((await request(app).get('/api/contact')).status, 401);
  assert.strictEqual((await api('get', '/api/contact', 'doctor')).status, 403);
  const list = await api('get', '/api/contact', 'receptionist');
  assert.strictEqual(list.status, 200);
  assert.ok(list.body.some((m) => m.Message_ID === sent.body.message_id && m.Status === 'New'));
  const upd = await api('patch', `/api/contact/${sent.body.message_id}/status`, 'receptionist', { status: 'Replied' });
  assert.strictEqual(upd.status, 200);
  assert.strictEqual((await api('patch', `/api/contact/${sent.body.message_id}/status`, 'receptionist', { status: 'Bogus' })).status, 400);
});

// ---------- patient self-service forms ----------
test('edit details form: a patient updates their own contact details but not others', async () => {
  const body = { phone: '0300-9998887', email: 'new@example.com', address: 'New address', emergency_contact_name: 'Kin', emergency_contact_phone: '0300-1112223' };
  assert.strictEqual((await api('put', '/api/patients/1000', 'patient', body)).status, 200);
  assert.strictEqual(one('SELECT Phone p FROM Patients WHERE Patient_ID=1000').p, '0300-9998887');
  assert.strictEqual((await api('put', '/api/patients/1001', 'patient', body)).status, 403);
  const bad = await api('put', '/api/patients/1000', 'patient', { ...body, email: 'not-an-email', phone: '1' });
  assert.strictEqual(bad.status, 400);
  assert.ok(bad.body.fields.email && bad.body.fields.phone);
});

test('change PIN form: needs the current PIN, a matching confirmation and a new value', async () => {
  const url = '/api/patients/1002/change-pin';
  const asPatient = { id: 1002, role: 'Patient', type: 'patient', name: 'Tariq' };
  const jwt = require('jsonwebtoken');
  const t = jwt.sign(asPatient, process.env.JWT_SECRET);
  const send = (b) => request(app).post(url).set('Authorization', `Bearer ${t}`).send(b);
  let res = await send({ current_pin: '000000', new_pin: '246810', confirm_pin: '246810' });
  assert.strictEqual(res.status, 400);
  assert.ok(res.body.fields.current_pin);
  res = await send({ current_pin: '100003', new_pin: '246810', confirm_pin: '111111' });
  assert.strictEqual(res.status, 400);
  assert.ok(res.body.fields.confirm_pin);
  res = await send({ current_pin: '100003', new_pin: '100003', confirm_pin: '100003' });
  assert.strictEqual(res.status, 400);
  assert.ok(res.body.fields.new_pin);
  res = await send({ current_pin: '100003', new_pin: '246810', confirm_pin: '246810' });
  assert.strictEqual(res.status, 200);
  const login = await request(app).post('/api/auth/patient/login').send({ patient_id: 1002, pin: '246810' });
  assert.strictEqual(login.status, 200);
  assert.strictEqual((await api('post', '/api/patients/1001/change-pin', 'patient', { current_pin: '1', new_pin: '246810', confirm_pin: '246810' })).status, 403);
});

test('medical history form: doctors add a note and it shows on the patient record', async () => {
  const body = { diagnosis: 'Migraine', treatment: 'Rest and hydration', allergies: 'None known', chronic_conditions: '', notes: 'Follow up in two weeks' };
  assert.strictEqual((await api('post', '/api/patients/1003/history', 'patient', body)).status, 403);
  assert.strictEqual((await api('post', '/api/patients/1003/history', 'admin', body)).status, 403);
  const bad = await api('post', '/api/patients/1003/history', 'doctor', { ...body, diagnosis: '' });
  assert.strictEqual(bad.status, 400);
  assert.ok(bad.body.fields.diagnosis);
  const ok = await api('post', '/api/patients/1003/history', 'doctor', body);
  assert.strictEqual(ok.status, 201);
  const profile = await api('get', '/api/patients/1003/profile', 'doctor');
  assert.strictEqual(profile.body.recent_medical_history[0].Diagnosis, 'Migraine');
  assert.strictEqual((await api('post', '/api/patients/9999/history', 'doctor', body)).status, 404);
});
