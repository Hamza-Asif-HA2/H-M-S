// api/doctors.js
const express = require('express');
const { query, getPool, sql } = require('./db');
const { authMiddleware } = require('./middleware/auth');
const router = express.Router();

// Validate numeric :id params to avoid accidental string values like 'my-patients'
router.param('id', (req, res, next, val) => {
  if (!/^\d+$/.test(String(val))) return res.status(400).json({ error: 'Invalid id parameter' });
  req.params.id = parseInt(val, 10);
  next();
});

router.get('/', async (req, res) => {
  const { department } = req.query;
  try {
    let q = `
      SELECT d.Doctor_ID, d.Full_Name, d.Specialization, d.Phone, d.Email,
             d.Is_Available, dept.Department_ID, dept.Name AS Department
      FROM Doctors d
      JOIN Departments dept ON d.Department_ID = dept.Department_ID
      WHERE 1=1
    `;
    const params = {};
    if (department) { q += ' AND dept.Department_ID = @dept'; params.dept = department; }
    q += ' ORDER BY d.Full_Name';
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// NOTE: route for specific doctor by id is defined at the end to avoid
// catching literal paths like '/my-patients' as an id parameter.

// Doctor Portal: Get my patients
router.get('/my-patients', authMiddleware, async (req, res) => {
  if (req.user.role !== 'Doctor') return res.status(403).json({ error: 'Access denied' });
  try {
    const result = await query(`
      SELECT DISTINCT p.Patient_ID, p.Full_Name AS Patient_Name, p.Age, p.Gender,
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
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Doctor Portal: Get my appointments
router.get('/my-appointments', authMiddleware, async (req, res) => {
  if (req.user.role !== 'Doctor') return res.status(403).json({ error: 'Access denied' });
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
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Doctor Portal: Get my availability
router.get('/my-availability', authMiddleware, async (req, res) => {
  if (req.user.role !== 'Doctor') return res.status(403).json({ error: 'Access denied' });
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
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Doctor Portal: Add availability
router.post('/availability', authMiddleware, async (req, res) => {
  if (req.user.role !== 'Doctor') return res.status(403).json({ error: 'Access denied' });
  const { day, start_time, end_time } = req.body;
  try {
    await query(`
      INSERT INTO Doctor_Availability (Doctor_ID, Day_Of_Week, Start_Time, End_Time)
      VALUES (@docid, @day, @start, @end)
    `, { docid: req.user.id, day, start: start_time, end: end_time });
    res.status(201).json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Doctor Portal: Delete availability
router.delete('/availability/:id', authMiddleware, async (req, res) => {
  if (req.user.role !== 'Doctor') return res.status(403).json({ error: 'Access denied' });
  try {
    await query(`DELETE FROM Doctor_Availability WHERE Availability_ID = @id AND Doctor_ID = @docid`, 
      { id: req.params.id, docid: req.user.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Admin: Add new doctor
router.post('/', authMiddleware, async (req, res) => {
  const { full_name, specialization, department_id, phone, email, license_number } = req.body;
  try {
    const result = await query(`
      INSERT INTO Doctors (Full_Name, Specialization, Department_ID, Phone, Email, License_Number)
      OUTPUT INSERTED.Doctor_ID, INSERTED.Full_Name
      VALUES (@fn, @spec, @dept, @phone, @email, @lic)
    `, { fn: full_name, spec: specialization, dept: department_id, phone, email: email||null, lic: license_number||null });
    res.status(201).json(result.recordset[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Admin: Update doctor
router.put('/:id', authMiddleware, async (req, res) => {
  const { full_name, specialization, department_id, phone, email, is_available } = req.body;
  try {
    await query(`
      UPDATE Doctors
      SET Full_Name=@fn, Specialization=@spec, Department_ID=@dept,
          Phone=@phone, Email=@email, Is_Available=@av
      WHERE Doctor_ID=@id
    `, { fn: full_name, spec: specialization, dept: department_id, phone, email: email||null, av: is_available??1, id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Admin: Delete doctor
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    await query(`DELETE FROM Doctors WHERE Doctor_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Admin: Update doctor availability
router.patch('/:id/availability', authMiddleware, async (req, res) => {
  const { is_available } = req.body;
  try {
    await query(`UPDATE Doctors SET Is_Available=@v WHERE Doctor_ID=@id`, { v: is_available, id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Get doctor by id (placed after other /my-* routes to avoid route param collisions)
router.get('/:id', async (req, res) => {
  try {
    const result = await query(`
      SELECT d.*, dept.Name AS Department,
        (SELECT COUNT(*) FROM Appointments a WHERE a.Doctor_ID = d.Doctor_ID 
         AND a.Appointment_Date = CAST(GETDATE() AS DATE) AND a.Status = 'Scheduled') AS Todays_Appointments
      FROM Doctors d JOIN Departments dept ON d.Department_ID = dept.Department_ID
      WHERE d.Doctor_ID = @id
    `, { id: req.params.id });
    if (!result.recordset[0]) return res.status(404).json({ error: 'Doctor not found' });
    res.json(result.recordset[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
