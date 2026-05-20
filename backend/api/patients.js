// api/patients.js
const express = require('express');
const { query, execProc, sql, getPool } = require('../db');
const { authMiddleware, adminOnly } = require('../middleware/auth');
const router = express.Router();

// Ensure :id params are numeric to avoid accidental string tokens reaching SQL
router.param('id', (req, res, next, val) => {
  if (!/^\d+$/.test(String(val))) return res.status(400).json({ error: 'Invalid id parameter' });
  req.params.id = parseInt(val, 10);
  next();
});

// GET all patients (admin)
router.get('/', authMiddleware, async (req, res) => {
  try {
    const result = await query(`
      SELECT Patient_ID, Full_Name, Age, Gender, Blood_Group, Phone, Email, Registration_Date, Is_Active
      FROM Patients ORDER BY Registration_Date DESC
    `);
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// NOTE: single-patient route moved to the end to avoid capturing longer paths (/:id/portal, /:id/profile, etc.)

// GET patient portal data (patient auth)
router.get('/:id/portal', authMiddleware, async (req, res) => {
  if (req.user.type === 'patient' && req.user.id != req.params.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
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
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET complete patient profile (multiple result sets)
router.get('/:id/profile', authMiddleware, async (req, res) => {
  if (req.user.type === 'patient' && req.user.id != req.params.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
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
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST create patient (admin)
router.post('/', authMiddleware, async (req, res) => {
  const { full_name, date_of_birth, gender, blood_group, phone, email, address,
          emergency_contact_name, emergency_contact_phone, portal_pin } = req.body;
  try {
    const result = await query(`
      INSERT INTO Patients (Full_Name, Date_Of_Birth, Gender, Blood_Group, Phone, Email, Address,
        Emergency_Contact_Name, Emergency_Contact_Phone, Portal_PIN)
      OUTPUT INSERTED.Patient_ID, INSERTED.Full_Name
      VALUES (@fn, @dob, @gender, @bg, @phone, @email, @addr, @ecn, @ecp, @pin)
    `, { fn: full_name, dob: date_of_birth, gender, bg: blood_group, phone, email: email || null,
         addr: address || null, ecn: emergency_contact_name || null,
         ecp: emergency_contact_phone || null, pin: portal_pin || '0000' });
    res.status(201).json(result.recordset[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST patient self-registration (public)
router.post('/register', async (req, res) => {
  const { name, email, phone, date_of_birth, gender, blood_type, pin } = req.body;
  try {
    const result = await query(`
      INSERT INTO Patients (Full_Name, Email, Phone, Date_Of_Birth, Gender, Blood_Group, Portal_PIN, Is_Active)
      OUTPUT INSERTED.Patient_ID, INSERTED.Full_Name
      VALUES (@name, @email, @phone, @dob, @gender, @blood, @pin, 1)
    `, { name, email: email || null, phone, dob: date_of_birth, gender, blood: blood_type, pin });
    res.status(201).json({ patient_id: result.recordset[0].Patient_ID, message: 'Registration successful' });
  } catch (err) { 
    if (err.message.includes('UNIQUE'))
      return res.status(409).json({ error: 'Email or phone already registered' });
    res.status(500).json({ error: err.message }); 
  }
});

// PUT update patient
router.put('/:id', authMiddleware, async (req, res) => {
  const { phone, email, address, emergency_contact_name, emergency_contact_phone } = req.body;
  try {
    await query(`
      UPDATE Patients SET Phone=@phone, Email=@email, Address=@addr,
        Emergency_Contact_Name=@ecn, Emergency_Contact_Phone=@ecp
      WHERE Patient_ID=@id
    `, { phone, email: email||null, addr: address||null, ecn: emergency_contact_name||null,
         ecp: emergency_contact_phone||null, id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST admit patient (uses stored procedure)
router.post('/:id/admit', authMiddleware, async (req, res) => {
  const { doctor_id, department_id, room_type, admission_type, diagnosis, notes, equipment_ids } = req.body;
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('PatientID', sql.Int, req.params.id);
    request.input('DoctorID', sql.Int, doctor_id);
    request.input('DepartmentID', sql.Int, department_id);
    request.input('RoomType', sql.NVarChar, room_type);
    request.input('AdmissionType', sql.NVarChar, admission_type);
    request.input('Diagnosis', sql.NVarChar, diagnosis);
    request.input('Notes', sql.NVarChar, notes || null);
    request.output('NewAdmissionID', sql.Int);
    const result = await request.execute('sp_AdmitPatient');
    const admissionId = result.output.NewAdmissionID;
    const selectedEquipmentIds = Array.isArray(equipment_ids) ? equipment_ids.filter(Boolean) : [];
    for (const equipmentId of selectedEquipmentIds) {
      await query(
        `INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Assigned_By, Notes)
         VALUES (@aid, @eid, @assignedBy, @notes)`,
        { aid: admissionId, eid: equipmentId, assignedBy: doctor_id || null, notes: notes || null }
      );
      await query(`UPDATE Equipment SET Status = 'In Use' WHERE Equipment_ID = @eid`, { eid: equipmentId });
    }
    if (admissionId) {
      const billRequest = pool.request();
      billRequest.input('AdmissionID', sql.Int, admissionId);
      billRequest.input('PaymentMethod', sql.NVarChar, null);
      await billRequest.execute('sp_GenerateBill');
    }
    res.status(201).json({ admission_id: admissionId });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST discharge patient
router.post('/admissions/:admissionId/discharge', authMiddleware, async (req, res) => {
  const { notes } = req.body;
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('AdmissionID', sql.Int, req.params.admissionId);
    request.input('DischargeNotes', sql.NVarChar, notes || null);
    await request.execute('sp_DischargePatient');
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET patient appointments
router.get('/:id/appointments', authMiddleware, async (req, res) => {
  if (req.user.type === 'patient' && req.user.id != req.params.id && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Access denied' });
  }
  try {
    const result = await query(`
      SELECT a.Appointment_ID, a.Appointment_Date, a.Start_Time, a.End_Time,
             d.Full_Name AS Doctor_Name, d.Specialization,
             a.Type, a.Status, a.Reason
      FROM Appointments a
      JOIN Doctors d ON a.Doctor_ID = d.Doctor_ID
      WHERE a.Patient_ID = @pid
      ORDER BY a.Appointment_Date DESC, a.Start_Time
    `, { pid: req.params.id });
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET patient record/report as HTML (for PDF)
router.get('/:id/record/pdf', authMiddleware, async (req, res) => {
  if (req.user.type === 'patient' && req.user.id != req.params.id && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Access denied' });
  }
  try {
    const { generatePatientReportPDF } = require('../services/pdf-service');
    const html = await generatePatientReportPDF(req.params.id);
    res.type('text/html').send(html);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET patient report as PDF (downloadable)
router.get('/:id/report/pdf', authMiddleware, async (req, res) => {
  if (req.user.type === 'patient' && req.user.id != req.params.id && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Access denied' });
  }
  try {
    const { generatePatientReportPDF } = require('../services/pdf-service');
    const html = await generatePatientReportPDF(req.params.id);
    res.type('application/pdf').send(Buffer.from(html));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE patient (admin only)
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    await query(`DELETE FROM Patients WHERE Patient_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET single patient (placed after other /:id/* routes to avoid param collisions)
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const result = await query(`SELECT * FROM Patients WHERE Patient_ID = @id`, { id: req.params.id });
    if (!result.recordset[0]) return res.status(404).json({ error: 'Patient not found' });
    res.json(result.recordset[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
