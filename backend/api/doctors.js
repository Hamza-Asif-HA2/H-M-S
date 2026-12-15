// api/doctors.js
const express = require('express');
const bcrypt = require('bcryptjs');
const { query, TODAY } = require('../db');
const { AGE_SQL } = require('../services/hospital');
const { authMiddleware, doctorOnly, adminOnly } = require('../middleware/auth');
const { httpError, handleError, numericParams, validate, z } = require('../utils/http');
const router = express.Router();

numericParams(router, 'id');

const doctorSchema = z.object({
  full_name: z.string().trim().min(2).max(150),
  specialization: z.string().trim().min(2).max(100),
  department_id: z.coerce.number().int().positive(),
  phone: z.string().trim().max(20).optional().nullable(),
  email: z.string().email().max(150).optional().nullable().or(z.literal('')),
  license_number: z.string().trim().max(50).optional().nullable(),
  is_available: z.coerce.number().int().min(0).max(1).optional(),
  password: z.string().min(8).max(100).optional(),
});
const availabilitySchema = z.object({
  day: z.enum(['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Enter a valid time'),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Enter a valid time'),
});

router.get('/', async (req, res) => {
  const { department } = req.query;
  try {
    let q = `
      SELECT d.Doctor_ID, d.Full_Name, d.Specialization, d.Phone, d.Email,
             d.Is_Available, dept.Department_ID, dept.Name AS Department
      FROM Doctors d
      JOIN Departments dept ON d.Department_ID = dept.Department_ID
      WHERE d.Is_Active = 1
    `;
    const params = {};
    if (department) { q += ' AND dept.Department_ID = @dept'; params.dept = department; }
    q += ' ORDER BY d.Full_Name';
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// NOTE: route for specific doctor by id is defined at the end to avoid
// catching literal paths like '/my-patients' as an id parameter.

// Doctor Portal: Get my patients
router.get('/my-patients', authMiddleware, doctorOnly, async (req, res) => {
  try {
    const result = await query(`
      SELECT DISTINCT p.Patient_ID, p.Full_Name AS Patient_Name, ${AGE_SQL('p.Date_Of_Birth')} AS Age, p.Gender,
             a.Admission_ID, a.Admission_Date, a.Status,
             dept.Name AS Department, r.Room_Number, b.Bed_Number, a.Diagnosis,
             d.Doctor_ID, d.Full_Name AS Assigned_Doctor
      FROM Patients p
      JOIN Patient_Admissions a ON p.Patient_ID = a.Patient_ID
      JOIN Departments dept ON a.Department_ID = dept.Department_ID
      JOIN Rooms r ON a.Room_ID = r.Room_ID
      JOIN Beds b ON a.Bed_ID = b.Bed_ID
      JOIN Doctors d ON a.Admitting_Doctor_ID = d.Doctor_ID
      WHERE a.Admitting_Doctor_ID = @docid AND a.Status = 'Admitted'
      ORDER BY a.Admission_Date DESC
    `, { docid: req.user.id });
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// Doctor Portal: Get my appointments
router.get('/my-appointments', authMiddleware, doctorOnly, async (req, res) => {
  try {
    const result = await query(`
      SELECT a.Appointment_ID, a.Appointment_Date, a.Start_Time, a.End_Time,
             p.Patient_ID, p.Full_Name AS Patient_Name,
             a.Type, a.Status, a.Reason
      FROM Appointments a
      JOIN Patients p ON a.Patient_ID = p.Patient_ID
      WHERE a.Doctor_ID = @docid
      ORDER BY a.Appointment_Date DESC, a.Start_Time
    `, { docid: req.user.id });
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// Doctor Portal: Get my availability
router.get('/my-availability', authMiddleware, doctorOnly, async (req, res) => {
  try {
    const result = await query(`
      SELECT Availability_ID, Day_Of_Week, Start_Time, End_Time
      FROM Doctor_Availability
      WHERE Doctor_ID = @docid
      ORDER BY CASE WHEN Day_Of_Week = 'Monday' THEN 1
                    WHEN Day_Of_Week = 'Tuesday' THEN 2
                    WHEN Day_Of_Week = 'Wednesday' THEN 3
                    WHEN Day_Of_Week = 'Thursday' THEN 4
                    WHEN Day_Of_Week = 'Friday' THEN 5
                    WHEN Day_Of_Week = 'Saturday' THEN 6
                    WHEN Day_Of_Week = 'Sunday' THEN 7 END
    `, { docid: req.user.id });
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// Doctor Portal: Add availability
router.post('/availability', authMiddleware, doctorOnly, validate(availabilitySchema), async (req, res) => {
  const { day, start_time, end_time } = req.body;
  const norm = (t) => (t.length === 5 ? `${t}:00` : t);
  if (norm(end_time) <= norm(start_time)) {
    return handleError(res, httpError(400, 'End time must be after start time.', { end_time: 'End time must be after start time' }));
  }
  try {
    await query(`
      INSERT INTO Doctor_Availability (Doctor_ID, Day_Of_Week, Start_Time, End_Time)
      VALUES (@docid, @day, @start, @end)
    `, { docid: req.user.id, day, start: norm(start_time), end: norm(end_time) });
    res.status(201).json({ success: true });
  } catch (err) { handleError(res, err); }
});

// Doctor Portal: Delete availability
router.delete('/availability/:id', authMiddleware, doctorOnly, async (req, res) => {
  try {
    await query(`DELETE FROM Doctor_Availability WHERE Availability_ID = @id AND Doctor_ID = @docid`, 
      { id: req.params.id, docid: req.user.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// Admin: Add new doctor
router.post('/', authMiddleware, adminOnly, validate(doctorSchema), async (req, res) => {
  const { full_name, specialization, department_id, phone, email, license_number, password } = req.body;
  try {
    const hash = password ? await bcrypt.hash(password, 10) : null;
    const result = await query(`
      INSERT INTO Doctors (Full_Name, Specialization, Department_ID, Phone, Email, License_Number, Password_Hash)
      VALUES (@fn, @spec, @dept, @phone, @email, @lic, @hash)
      RETURNING Doctor_ID, Full_Name
    `, { fn: full_name, spec: specialization, dept: department_id, phone: phone||null, email: email||null, lic: license_number||null, hash });
    res.status(201).json(result.recordset[0]);
  } catch (err) { handleError(res, err); }
});

// Admin: Update doctor
router.put('/:id', authMiddleware, adminOnly, validate(doctorSchema), async (req, res) => {
  const { full_name, specialization, department_id, phone, email, license_number, is_available, password } = req.body;
  try {
    const hash = password ? await bcrypt.hash(password, 10) : null;
    await query(`
      UPDATE Doctors
      SET Full_Name=@fn, Specialization=@spec, Department_ID=@dept,
          Phone=@phone, Email=@email, License_Number=COALESCE(@lic, License_Number), Is_Available=@av,
          Password_Hash=COALESCE(@hash, Password_Hash)
      WHERE Doctor_ID=@id
    `, { fn: full_name, spec: specialization, dept: department_id, phone: phone||null, email: email||null,
         lic: license_number||null, av: is_available??1, hash, id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// Admin: Delete doctor
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await query(`UPDATE Doctors SET Is_Active=0, Is_Available=0 WHERE Doctor_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// Admin: Update doctor availability
router.patch('/:id/availability', authMiddleware, adminOnly, async (req, res) => {
  const is_available = req.body.is_available ? 1 : 0;
  try {
    await query(`UPDATE Doctors SET Is_Available=@v WHERE Doctor_ID=@id`, { v: is_available, id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// Get doctor by id (placed after other /my-* routes to avoid route param collisions)
router.get('/:id', async (req, res) => {
  try {
    const result = await query(`
      SELECT d.Doctor_ID, d.Full_Name, d.Specialization, d.Department_ID, d.Phone, d.Email, d.License_Number,
        d.Is_Available, d.Joining_Date, dept.Name AS Department,
        (SELECT COUNT(*) FROM Appointments a WHERE a.Doctor_ID = d.Doctor_ID
         AND a.Appointment_Date = ${TODAY} AND a.Status = 'Scheduled') AS Todays_Appointments
      FROM Doctors d JOIN Departments dept ON d.Department_ID = dept.Department_ID
      WHERE d.Doctor_ID = @id
    `, { id: req.params.id });
    if (!result.recordset[0]) return res.status(404).json({ error: 'Doctor not found' });
    res.json(result.recordset[0]);
  } catch (err) { handleError(res, err); }
});

module.exports = router;
