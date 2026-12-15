// api/patients.js — patients, admissions, portal data and PDF reports
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { query, getPool, sql, withTransaction } = require('../db');
const {
  authMiddleware, adminOnly, staffOnly, staffOrDoctor, patientSelfOrStaff,
} = require('../middleware/auth');
const { publicWriteLimiter } = require('../middleware/rateLimit');
const { handleError, numericParams, validate, z } = require('../utils/http');
const { generatePatientReportPDF } = require('../services/pdf-service');
const router = express.Router();

numericParams(router, 'id', 'admissionId');

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDER = ['Male', 'Female', 'Other'];
const optStr = (max) => z.string().trim().max(max).optional().nullable().or(z.literal(''));
const pinSchema = z.string().regex(/^\d{6}$/, 'PIN must be exactly 6 digits');

const createSchema = z.object({
  full_name: z.string().trim().min(2).max(150),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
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
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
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
const admitSchema = z.object({
  doctor_id: z.coerce.number().int().positive(),
  department_id: z.coerce.number().int().positive(),
  room_type: z.string().trim().min(1).max(50),
  admission_type: z.string().trim().min(1).max(50),
  diagnosis: z.string().trim().min(1).max(1000),
  notes: optStr(1000),
  equipment_ids: z.array(z.coerce.number().int().positive()).optional(),
});

const PATIENT_COLUMNS = `Patient_ID, Full_Name, Date_Of_Birth, Age, Gender, Blood_Group, Phone, Email, Address,
  Emergency_Contact_Name, Emergency_Contact_Phone, Registration_Date, Is_Active`;

// GET all patients
router.get('/', authMiddleware, staffOrDoctor, async (req, res) => {
  try {
    const result = await query(`
      SELECT Patient_ID, Full_Name, Age, Gender, Blood_Group, Phone, Email, Registration_Date, Is_Active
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
      OUTPUT INSERTED.Patient_ID
      VALUES (@name, @email, @phone, @dob, @gender, @blood, @hash, 1)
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
      OUTPUT INSERTED.Patient_ID, INSERTED.Full_Name
      VALUES (@fn, @dob, @gender, @bg, @phone, @email, @addr, @ecn, @ecp, @hash)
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
    const pool = await getPool();
    const request = pool.request();
    request.input('AdmissionID', sql.Int, req.params.admissionId);
    request.input('DischargeNotes', sql.NVarChar, req.body.notes || null);
    await request.execute('sp_DischargePatient');
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// GET patient portal data
router.get('/:id/portal', authMiddleware, patientSelfOrStaff(), async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('PatientID', sql.Int, req.params.id);
    const result = await request.execute('sp_GetPatientPortal');
    res.json({
      patient: result.recordsets[0]?.[0],
      current_admission: result.recordsets[1]?.[0],
      prescriptions: result.recordsets[2],
      medical_history: result.recordsets[3],
      billing: result.recordsets[4],
    });
  } catch (err) { handleError(res, err); }
});

// GET complete patient profile (multiple result sets)
router.get('/:id/profile', authMiddleware, patientSelfOrStaff(), async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('PatientID', sql.Int, req.params.id);
    const result = await request.execute('sp_GetCompletePatientProfile');
    res.json({
      patient: result.recordsets[0]?.[0] || null,
      current_admission: result.recordsets[1]?.[0] || null,
      active_prescriptions: result.recordsets[2] || [],
      prescription_items: result.recordsets[3] || [],
      recent_medical_history: result.recordsets[4] || [],
      lab_reports: result.recordsets[5] || [],
      billing: result.recordsets[6] || [],
    });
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
    const admissionId = await withTransaction(async ({ q, proc }) => {
      const result = await proc('sp_AdmitPatient', {
        PatientID: [sql.Int, req.params.id],
        DoctorID: [sql.Int, b.doctor_id],
        DepartmentID: [sql.Int, b.department_id],
        RoomType: [sql.NVarChar, b.room_type],
        AdmissionType: [sql.NVarChar, b.admission_type],
        Diagnosis: [sql.NVarChar, b.diagnosis],
        Notes: [sql.NVarChar, b.notes || null],
      }, { NewAdmissionID: sql.Int });
      const id = result.output.NewAdmissionID;
      for (const equipmentId of b.equipment_ids || []) {
        const claimed = await q(
          `UPDATE Equipment SET Status = 'In-Use' OUTPUT INSERTED.Equipment_ID
           WHERE Equipment_ID = @eid AND Status = 'Available'`, { eid: equipmentId });
        if (!claimed.recordset.length) {
          const err = new Error(`Equipment ${equipmentId} is not available`);
          err.status = 409;
          throw err;
        }
        await q(`INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Assigned_By, Notes)
                 VALUES (@aid, @eid, @by, @notes)`,
          { aid: id, eid: equipmentId, by: b.doctor_id, notes: b.notes || null });
      }
      if (id) {
        await proc('sp_GenerateBill', {
          AdmissionID: [sql.Int, id],
          PaymentMethod: [sql.NVarChar, null],
        });
      }
      return id;
    });
    res.status(201).json({ admission_id: admissionId });
  } catch (err) {
    if (err.status === 409) return res.status(409).json({ error: err.message });
    // Stored procedures raise readable business-rule errors (no free bed, patient already admitted)
    if (err.number >= 50000) return res.status(400).json({ error: err.message });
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
