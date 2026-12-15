// api/auth.js — login endpoints for admin, patient and doctor
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query, NOW } = require('../db');
const { SECRET } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { handleError, validate, z } = require('../utils/http');
const router = express.Router();

// Compared against when the account does not exist, so response time doesn't reveal valid usernames.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const adminSchema = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(200) });
const patientSchema = z.object({ patient_id: z.coerce.number().int().positive(), pin: z.string().min(4).max(10) });
const doctorSchema = z.object({ email: z.string().email().max(150), password: z.string().min(1).max(200) });

router.use(['/admin/login', '/patient/login', '/doctor/login'], loginLimiter);

// Admin login
router.post('/admin/login', validate(adminSchema), async (req, res) => {
  const { username, password } = req.body;
  try {
    const result = await query(
      `SELECT * FROM Admin_Users WHERE Username = @u AND Is_Active = 1`, { u: username });
    const user = result.recordset[0];
    const valid = await bcrypt.compare(password, user ? user.Password_Hash : DUMMY_HASH);
    if (!user || !valid) return res.status(401).json({ error: 'Invalid credentials' });

    await query(`UPDATE Admin_Users SET Last_Login = ${NOW} WHERE Admin_ID = @id`, { id: user.Admin_ID });
    const token = jwt.sign(
      { id: user.Admin_ID, username: user.Username, role: user.Role, name: user.Full_Name },
      SECRET, { expiresIn: '8h' });
    res.json({ token, user: { id: user.Admin_ID, name: user.Full_Name, role: user.Role } });
  } catch (err) { handleError(res, err); }
});

// Patient portal login (Patient ID + PIN). PINs are stored as bcrypt hashes;
// a legacy plaintext PIN is accepted once and upgraded to a hash.
router.post('/patient/login', validate(patientSchema), async (req, res) => {
  const { patient_id, pin } = req.body;
  try {
    const result = await query(
      `SELECT Patient_ID, Full_Name, Portal_PIN, Portal_PIN_Hash FROM Patients WHERE Patient_ID = @id AND Is_Active = 1`,
      { id: patient_id });
    const patient = result.recordset[0];
    let valid = false;
    if (patient && patient.Portal_PIN_Hash) {
      valid = await bcrypt.compare(pin, patient.Portal_PIN_Hash);
    } else if (patient && patient.Portal_PIN) {
      valid = patient.Portal_PIN === pin;
      if (valid) {
        const hash = await bcrypt.hash(pin, 10);
        await query(`UPDATE Patients SET Portal_PIN_Hash=@h, Portal_PIN=NULL WHERE Patient_ID=@id`, { h: hash, id: patient.Patient_ID });
      }
    } else {
      await bcrypt.compare(pin, DUMMY_HASH);
    }
    if (!patient || !valid) return res.status(401).json({ error: 'Invalid Patient ID or PIN' });

    const token = jwt.sign(
      { id: patient.Patient_ID, name: patient.Full_Name, role: 'Patient', type: 'patient' },
      SECRET, { expiresIn: '4h' });
    res.json({ token, user: { id: patient.Patient_ID, name: patient.Full_Name, role: 'Patient' } });
  } catch (err) { handleError(res, err); }
});

// Doctor login
router.post('/doctor/login', validate(doctorSchema), async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await query(
      `SELECT Doctor_ID, Full_Name, Email, Specialization, Password_Hash FROM Doctors WHERE Email = @email AND Is_Active = 1`,
      { email });
    const doctor = result.recordset[0];
    const valid = await bcrypt.compare(password, doctor && doctor.Password_Hash ? doctor.Password_Hash : DUMMY_HASH);
    if (!doctor || !doctor.Password_Hash || !valid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { id: doctor.Doctor_ID, name: doctor.Full_Name, email: doctor.Email, role: 'Doctor', specialization: doctor.Specialization },
      SECRET, { expiresIn: '12h' });
    res.json({ token, user: { id: doctor.Doctor_ID, name: doctor.Full_Name, role: 'Doctor', specialization: doctor.Specialization } });
  } catch (err) { handleError(res, err); }
});

module.exports = router;
