// api/patients.js — patients, admissions, portal data and PDF reports
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const hospital = require('../services/hospital');
const {
  authMiddleware, adminOnly, staffOnly, staffOrDoctor, doctorOnly, requireRole, patientSelfOrStaff,
} = require('../middleware/auth');
const { publicWriteLimiter } = require('../middleware/rateLimit');
const { httpError, handleError, numericParams, validate, z } = require('../utils/http');
const { generatePatientReportPDF } = require('../services/pdf-service');
const router = express.Router();

numericParams(router, 'id', 'admissionId');

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDER = ['Male', 'Female', 'Other'];
const optStr = (max) => z.string().trim().max(max).optional().nullable().or(z.literal(''));
const pinSchema = z.string().regex(/^\d{6}$/, 'PIN must be exactly 6 digits');

const createSchema = z.object({
  full_name: z.string().trim().min(2).max(150),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date'),
  gender: z.enum(GENDER),
  blood_group: z.enum(BLOOD).optional().nullable().or(z.literal('')),
  phone: z.string().trim().min(7).max(20),
  email: z.string().email().max(150).optional().nullable().or(z.literal('')),
  address: optStr(500),
  emergency_contact_name: optStr(150),
  emergency_contact_phone: optStr(20),
  portal_pin: pinSchema.optional(),
});
const registerSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.string().email().max(150).optional().nullable().or(z.literal('')),
  phone: z.string().trim().min(7).max(20),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date'),
  gender: z.enum(GENDER),
  blood_type: z.enum(BLOOD).optional().nullable().or(z.literal('')),
  pin: pinSchema,
});
const updateSchema = z.object({
  phone: z.string().trim().min(7).max(20),
  email: z.string().email().max(150).optional().nullable().or(z.literal('')),
  address: optStr(500),
  emergency_contact_name: optStr(150),
  emergency_contact_phone: optStr(20),
});
const changePinSchema = z.object({
  current_pin: z.string().min(1, 'Enter your current PIN').max(10),
  new_pin: pinSchema,
  confirm_pin: z.string().min(1, 'Confirm your new PIN'),
}).refine((d) => d.new_pin === d.confirm_pin, { path: ['confirm_pin'], message: 'PINs do not match' });
const historySchema = z.object({
  diagnosis: z.string().trim().min(2).max(1000),
  treatment: optStr(2000),
  allergies: optStr(500),
  chronic_conditions: optStr(500),
  surgeries: optStr(1000),
  notes: optStr(2000),
});
const admitSchema = z.object({
  doctor_id: z.coerce.number().int().positive(),
  department_id: z.coerce.number().int().positive(),
  room_type: z.string().trim().min(1).max(50),
  admission_type: z.string().trim().min(1).max(50),
  diagnosis: z.string().trim().min(1).max(1000),
  notes: optStr(1000),
  equipment_ids: z.array(z.coerce.number().int().positive()).optional(),
});

const PATIENT_COLUMNS = `Patient_ID, Full_Name, Date_Of_Birth, ${hospital.AGE_SQL()} AS Age, Gender, Blood_Group, Phone, Email, Address,
  Emergency_Contact_Name, Emergency_Contact_Phone, Registration_Date, Is_Active`;

// GET all patients
router.get('/', authMiddleware, staffOrDoctor, async (req, res) => {
  try {
    const result = await query(`
      SELECT Patient_ID, Full_Name, ${hospital.AGE_SQL()} AS Age, Gender, Blood_Group, Phone, Email, Registration_Date, Is_Active
      FROM Patients WHERE Is_Active = 1 ORDER BY Registration_Date DESC
    `);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// POST patient self-registration (public, rate-limited)
router.post('/register', publicWriteLimiter, validate(registerSchema), async (req, res) => {
  const { name, email, phone, date_of_birth, gender, blood_type, pin } = req.body;
  try {
    const hash = await bcrypt.hash(pin, 10);
    const result = await query(`
      INSERT INTO Patients (Full_Name, Email, Phone, Date_Of_Birth, Gender, Blood_Group, Portal_PIN_Hash, Is_Active)
      VALUES (@name, @email, @phone, @dob, @gender, @blood, @hash, 1)
      RETURNING Patient_ID
    `, { name, email: email || null, phone, dob: date_of_birth, gender, blood: blood_type || null, hash });
    res.status(201).json({ patient_id: result.recordset[0].Patient_ID, message: 'Registration successful' });
  } catch (err) {
    if (/UNIQUE|duplicate key/i.test(err.message)) {
      return res.status(409).json({ error: 'Email or phone is already registered' });
    }
    handleError(res, err);
  }
});

// POST create patient (staff). A random PIN is generated unless one is supplied; it is shown once.
router.post('/', authMiddleware, staffOnly, validate(createSchema), async (req, res) => {
  const b = req.body;
  try {
    const pin = b.portal_pin || String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const hash = await bcrypt.hash(pin, 10);
    const result = await query(`
      INSERT INTO Patients (Full_Name, Date_Of_Birth, Gender, Blood_Group, Phone, Email, Address,
        Emergency_Contact_Name, Emergency_Contact_Phone, Portal_PIN_Hash)
      VALUES (@fn, @dob, @gender, @bg, @phone, @email, @addr, @ecn, @ecp, @hash)
      RETURNING Patient_ID, Full_Name
    `, {
      fn: b.full_name, dob: b.date_of_birth, gender: b.gender, bg: b.blood_group || null, phone: b.phone,
      email: b.email || null, addr: b.address || null, ecn: b.emergency_contact_name || null,
      ecp: b.emergency_contact_phone || null, hash,
    });
    res.status(201).json({ ...result.recordset[0], portal_pin: pin });
  } catch (err) { handleError(res, err); }
});

// POST discharge patient
router.post('/admissions/:admissionId/discharge', authMiddleware, staffOrDoctor,
  validate(z.object({ notes: optStr(1000) })), async (req, res) => {
  try {
    const done = await hospital.dischargePatient(query, req.params.admissionId, req.body.notes);
    if (!done) return res.status(404).json({ error: 'No active admission with this id' });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// GET patient portal data
router.get('/:id/portal', authMiddleware, patientSelfOrStaff(), async (req, res) => {
  try {
    res.json(await hospital.patientPortal(query, req.params.id));
  } catch (err) { handleError(res, err); }
});

// GET complete patient profile (multiple result sets)
router.get('/:id/profile', authMiddleware, patientSelfOrStaff(), async (req, res) => {
  try {
    res.json(await hospital.patientProfile(query, req.params.id));
  } catch (err) { handleError(res, err); }
});

// GET patient appointments
router.get('/:id/appointments', authMiddleware, patientSelfOrStaff(), async (req, res) => {
  try {
    const result = await query(`
      SELECT a.Appointment_ID, a.Appointment_Date, a.Start_Time, a.End_Time,
             d.Full_Name AS Doctor_Name, d.Specialization, a.Type, a.Status, a.Reason
      FROM Appointments a JOIN Doctors d ON a.Doctor_ID = d.Doctor_ID
      WHERE a.Patient_ID = @pid
      ORDER BY a.Appointment_Date DESC, a.Start_Time
    `, { pid: req.params.id });
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// GET patient report as PDF
async function sendReportPdf(req, res) {
  try {
    const pdf = await generatePatientReportPDF(req.params.id);
    res.type('application/pdf')
      .set('Content-Disposition', `inline; filename="patient-${req.params.id}.pdf"`)
      .send(pdf);
  } catch (err) {
    if (/not found/i.test(err.message)) return res.status(404).json({ error: err.message });
    handleError(res, err);
  }
}
router.get('/:id/record/pdf', authMiddleware, patientSelfOrStaff(), sendReportPdf);
router.get('/:id/report/pdf', authMiddleware, patientSelfOrStaff(), sendReportPdf);

// POST admit patient: admission, equipment and first bill succeed or fail together
router.post('/:id/admit', authMiddleware, staffOrDoctor, validate(admitSchema), async (req, res) => {
  const b = req.body;
  try {
    const admissionId = await withTransaction(async ({ q }) => {
      const id = await hospital.admitPatient(q, {
        patientId: req.params.id, doctorId: b.doctor_id, departmentId: b.department_id,
        roomType: b.room_type, admissionType: b.admission_type, diagnosis: b.diagnosis, notes: b.notes,
      });
      for (const equipmentId of b.equipment_ids || []) {
        const claimed = await q(
          `UPDATE Equipment SET Status = 'In-Use'
           WHERE Equipment_ID = @eid AND Status = 'Available' RETURNING Equipment_ID`, { eid: equipmentId });
        if (!claimed.recordset.length) throw httpError(409, `Equipment ${equipmentId} is not available`);
        await q(`INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Assigned_By, Notes)
                 VALUES (@aid, @eid, @by, @notes)`,
          { aid: id, eid: equipmentId, by: b.doctor_id, notes: b.notes || null });
      }
      await hospital.generateBill(q, id);
      return id;
    });
    res.status(201).json({ admission_id: admissionId });
  } catch (err) {
    handleError(res, err);
  }
});

// PUT update patient contact details
router.put('/:id', authMiddleware, patientSelfOrStaff(), validate(updateSchema), async (req, res) => {
  const b = req.body;
  try {
    await query(`
      UPDATE Patients SET Phone=@phone, Email=@email, Address=@addr,
        Emergency_Contact_Name=@ecn, Emergency_Contact_Phone=@ecp
      WHERE Patient_ID=@id
    `, {
      phone: b.phone, email: b.email || null, addr: b.address || null,
      ecn: b.emergency_contact_name || null, ecp: b.emergency_contact_phone || null, id: req.params.id,
    });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// POST change my own portal PIN (patient). Needs the current PIN.
router.post('/:id/change-pin', authMiddleware, requireRole('Patient'), patientSelfOrStaff(), validate(changePinSchema), async (req, res) => {
  const { current_pin, new_pin } = req.body;
  try {
    const row = (await query('SELECT Portal_PIN_Hash FROM Patients WHERE Patient_ID=@id', { id: req.params.id })).recordset[0];
    if (!row) return res.status(404).json({ error: 'Patient not found' });
    const ok = row.Portal_PIN_Hash && await bcrypt.compare(current_pin, row.Portal_PIN_Hash);
    if (!ok) return handleError(res, httpError(400, 'Your current PIN is incorrect.', { current_pin: 'Incorrect PIN' }));
    if (current_pin === new_pin) return handleError(res, httpError(400, 'Choose a PIN different from the current one.', { new_pin: 'Must be different from your current PIN' }));
    await query('UPDATE Patients SET Portal_PIN_Hash=@h, Portal_PIN=NULL WHERE Patient_ID=@id', { h: await bcrypt.hash(new_pin, 10), id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// POST add a medical history entry for a patient (doctors)
router.post('/:id/history', authMiddleware, doctorOnly, validate(historySchema), async (req, res) => {
  const b = req.body;
  try {
    const exists = await query('SELECT 1 AS ok FROM Patients WHERE Patient_ID=@id AND Is_Active=1', { id: req.params.id });
    if (!exists.recordset.length) return res.status(404).json({ error: 'Patient not found' });
    const r = await query(`
      INSERT INTO Medical_History (Patient_ID, Doctor_ID, Diagnosis, Treatment, Allergies, Chronic_Conditions, Surgeries, Notes)
      VALUES (@pid, @did, @dx, @tx, @al, @cc, @su, @no)`, {
      pid: req.params.id, did: req.user.id, dx: b.diagnosis, tx: b.treatment || null, al: b.allergies || null,
      cc: b.chronic_conditions || null, su: b.surgeries || null, no: b.notes || null });
    res.status(201).json({ history_id: r.insertId });
  } catch (err) { handleError(res, err); }
});

// POST reset a patient's portal PIN (staff). Returns the new PIN once.
router.post('/:id/reset-pin', authMiddleware, staffOnly, async (req, res) => {
  try {
    const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const hash = await bcrypt.hash(pin, 10);
    await query(`UPDATE Patients SET Portal_PIN_Hash=@h, Portal_PIN=NULL WHERE Patient_ID=@id`, { h: hash, id: req.params.id });
    res.json({ portal_pin: pin });
  } catch (err) { handleError(res, err); }
});

// DELETE patient: deactivate so medical and billing history is kept
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await query(`UPDATE Patients SET Is_Active = 0 WHERE Patient_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// GET single patient (kept after the /:id/* routes)
router.get('/:id', authMiddleware, staffOrDoctor, async (req, res) => {
  try {
    const result = await query(`SELECT ${PATIENT_COLUMNS} FROM Patients WHERE Patient_ID = @id`, { id: req.params.id });
    if (!result.recordset[0]) return res.status(404).json({ error: 'Patient not found' });
    res.json(result.recordset[0]);
  } catch (err) { handleError(res, err); }
});

module.exports = router;
