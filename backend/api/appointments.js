// api/appointments.js
const express = require('express');
const { query, getPool, sql } = require('../db');
const { authMiddleware, staffOnly, staffOrDoctor, STAFF_ROLES } = require('../middleware/auth');
const { publicWriteLimiter } = require('../middleware/rateLimit');
const { handleError, numericParams, validate, z } = require('../utils/http');
const router = express.Router();

numericParams(router, 'id', 'doctorId');

const STATUSES = ['Scheduled', 'Confirmed', 'Completed', 'Cancelled', 'No-Show'];
const bookSchema = z.object({
  patient_id: z.coerce.number().int().positive().optional(),
  doctor_id: z.coerce.number().int().positive(),
  appointment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start_time: z.string().regex(/^\d{1,2}:\d{2}(:\d{2})?$/),
  end_time: z.string().regex(/^\d{1,2}:\d{2}(:\d{2})?$/),
  type: z.string().trim().max(30).optional().nullable(),
  reason: z.string().trim().max(500).optional().nullable(),
});
const statusSchema = z.object({ status: z.enum(STATUSES) });

function toHHMM(value) {
  if (!value) return null;
  if (value instanceof Date) {
    const hh = String(value.getUTCHours()).padStart(2, '0');
    const mm = String(value.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  const s = String(value).trim();
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeSqlTime(value) {
  if (!value) return null;
  const v = String(value).trim();
  if (/^\d{1,2}:\d{2}$/.test(v)) {
    const [h, m] = v.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
    return null;
  }
  if (/^\d{1,2}:\d{2}:\d{2}(\.\d{1,3})?$/.test(v)) {
    const [hms] = v.split('.');
    const [h, m, s] = hms.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59 && s >= 0 && s <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return null;
  }
  return null;
}

function timeToDate(value) {
  const normalized = normalizeSqlTime(value);
  if (!normalized) return null;
  const [h, m, s] = normalized.split(':').map(Number);
  return new Date(Date.UTC(1970, 0, 1, h, m, s));
}

function timeToSeconds(value) {
  const normalized = normalizeSqlTime(value);
  if (!normalized) return null;
  const [h, m, s] = normalized.split(':').map(Number);
  return (h * 3600) + (m * 60) + s;
}

function normalizeAppointmentType(value) {
  const allowed = ['Consultation','Follow-Up','Emergency','Procedure'];
  if (!value) return 'Consultation';
  const v = String(value).trim();
  // Case-insensitive match or common variants
  for (const a of allowed) if (a.toLowerCase() === v.toLowerCase()) return a;
  // Accept short aliases
  if (v.toLowerCase().startsWith('cons')) return 'Consultation';
  if (v.toLowerCase().startsWith('follow')) return 'Follow-Up';
  if (v.toLowerCase().startsWith('emer')) return 'Emergency';
  if (v.toLowerCase().startsWith('proc')) return 'Procedure';
  return 'Consultation';
}

// GET all appointments
router.get('/', authMiddleware, staffOrDoctor, async (req, res) => {
  const { date, doctor_id, patient_id, status } = req.query;
  try {
    let q = `
      SELECT a.Appointment_ID, p.Full_Name AS Patient_Name, p.Patient_ID,
             d.Full_Name AS Doctor_Name, d.Specialization,
             a.Appointment_Date, a.Start_Time, a.End_Time, a.Type, a.Status, a.Reason
      FROM Appointments a
      JOIN Patients p ON a.Patient_ID = p.Patient_ID
      JOIN Doctors d ON a.Doctor_ID = d.Doctor_ID
      WHERE 1=1
    `;
    const params = {};
    if (date)       { q += ' AND a.Appointment_Date = @date'; params.date = date; }
    if (doctor_id)  { q += ' AND a.Doctor_ID = @did'; params.did = doctor_id; }
    if (patient_id) { q += ' AND a.Patient_ID = @pid'; params.pid = patient_id; }
    if (status)     { q += ' AND a.Status = @status'; params.status = status; }
    q += ' ORDER BY a.Appointment_Date DESC, a.Start_Time';
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// POST book appointment
// Patients book for themselves; staff may book for any patient.
router.post('/', publicWriteLimiter, authMiddleware, validate(bookSchema), async (req, res) => {
  const { doctor_id, appointment_date, start_time, end_time, type, reason } = req.body;
  const patient_id = req.user.role === 'Patient' ? req.user.id : req.body.patient_id;
  try {
    if (req.user.role !== 'Patient' && !STAFF_ROLES.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const startSqlTime = normalizeSqlTime(start_time);
    const endSqlTime = normalizeSqlTime(end_time);
    const startDateTime = timeToDate(start_time);
    const endDateTime = timeToDate(end_time);
    const startSecs = timeToSeconds(start_time);
    const endSecs = timeToSeconds(end_time);

    if (!patient_id || !doctor_id || !appointment_date || !startSqlTime || !endSqlTime || !startDateTime || !endDateTime) {
      return res.status(400).json({ error: 'patient_id, doctor_id, appointment_date, start_time, and end_time are required in HH:MM or HH:MM:SS format.' });
    }

    // Validate patient and doctor exist to avoid FK constraint errors
    const pCheck = await query('SELECT 1 AS found FROM Patients WHERE Patient_ID = @pid', { pid: patient_id });
    if (!pCheck.recordset.length) return res.status(400).json({ error: `Patient ID ${patient_id} not found` });
    const dCheck = await query('SELECT 1 AS found FROM Doctors WHERE Doctor_ID = @did', { did: doctor_id });
    if (!dCheck.recordset.length) return res.status(400).json({ error: `Doctor ID ${doctor_id} not found` });
    if (endSecs <= startSecs) {
      return res.status(400).json({ error: 'end_time must be after start_time.' });
    }

    const pool = await getPool();
    const request = pool.request();
    request.input('PatientID', sql.Int, patient_id);
    request.input('DoctorID', sql.Int, doctor_id);
    request.input('AppDate', sql.Date, appointment_date);
    request.input('StartTime', sql.Time, startDateTime);
    request.input('EndTime', sql.Time, endDateTime);
    const canonicalType = normalizeAppointmentType(type);
    request.input('Type', sql.NVarChar, canonicalType);
    request.input('Reason', sql.NVarChar, reason || null);
    request.output('NewApptID', sql.Int);
    const result = await request.execute('sp_BookAppointment');
    let appointmentId = result.output.NewApptID;
    // If the DB uses an INSTEAD OF INSERT trigger, SCOPE_IDENTITY inside the proc
    // may not return the inserted id. Fallback: lookup the appointment by unique keys.
    if (!appointmentId || appointmentId <= 0) {
      const lookup = await query(`
        SELECT TOP 1 Appointment_ID FROM Appointments
        WHERE Patient_ID = @pid AND Doctor_ID = @did AND Appointment_Date = @date
          AND CONVERT(varchar(8), Start_Time, 108) = @startStr
          AND CONVERT(varchar(8), End_Time, 108) = @endStr
        ORDER BY Appointment_ID DESC
      `, { pid: patient_id, did: doctor_id, date: appointment_date, startStr: startSqlTime, endStr: endSqlTime });
      if (lookup && lookup.recordset && lookup.recordset.length) appointmentId = lookup.recordset[0].Appointment_ID;
    }
    if (appointmentId) {
      const fee = canonicalType === 'Emergency' ? 2500 : canonicalType === 'Procedure' ? 5000 : 1000;
      const billingType = canonicalType === 'Emergency' ? 'Emergency' : canonicalType === 'Procedure' ? 'Procedure' : 'Consultation';
      const bill = await query(`
        INSERT INTO Billing (Patient_ID, Appointment_ID, Billing_Type, Due_Date, Doctor_Charges, Notes)
        OUTPUT INSERTED.Bill_ID
        VALUES (@pid, @aid, @btype, DATEADD(DAY, 7, GETDATE()), @fee, @notes)
      `, { pid: patient_id, aid: appointmentId, btype: billingType, fee, notes: `Appointment charge for ${canonicalType}` });
      await query(`INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price)
                   VALUES (@bid, 'Doctor', @d, 1, @fee)`,
        { bid: bill.recordset[0].Bill_ID, d: `${canonicalType} fee`, fee });
    }
    res.status(201).json({ appointment_id: appointmentId });
  } catch (err) {
    // Handle trigger-raised errors gracefully
    const msg = err.message || '';
    if (msg.includes('BOOKING_CONFLICT')) return res.status(409).json({ error: 'Doctor is already booked at this time.' });
    if (msg.includes('ROOM_CONFLICT'))    return res.status(409).json({ error: 'Room is already booked at this time.' });
    handleError(res, err);
  }
});

// PATCH update appointment status
// Staff and doctors set any status; a patient may only cancel their own appointment.
router.patch('/:id/status', authMiddleware, validate(statusSchema), async (req, res) => {
  const { status } = req.body;
  try {
    if (req.user.role === 'Patient') {
      if (status !== 'Cancelled') return res.status(403).json({ error: 'Patients can only cancel appointments' });
      const own = await query(`SELECT 1 AS ok FROM Appointments WHERE Appointment_ID=@id AND Patient_ID=@pid`, { id: req.params.id, pid: req.user.id });
      if (!own.recordset.length) return res.status(403).json({ error: 'Access denied' });
    } else if (![...STAFF_ROLES, 'Doctor'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    // Doctors may only update their own appointments
    const doctorClause = req.user.role === 'Doctor' ? ' AND Doctor_ID=@did' : '';
    const result = await query(`UPDATE Appointments SET Status=@s WHERE Appointment_ID=@id${doctorClause}`,
      { s: status, id: req.params.id, did: req.user.id });
    if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Appointment not found' });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// GET doctor availability for a date (with available time slots)
router.get('/availability/:doctorId', async (req, res) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: 'Date required' });
  
  try {
    const dayName = new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long' });
    
    // Get doctor's availability for this day
    const avail = await query(`
      SELECT Start_Time, End_Time FROM Doctor_Availability
      WHERE Doctor_ID = @did AND Day_Of_Week = @day
    `, { did: req.params.doctorId, day: dayName });

    let startHHMM;
    let endHHMM;
    if (!avail.recordset.length) {
      // Fallback business window for doctors without explicit availability setup.
      startHHMM = '09:00';
      endHHMM = '17:00';
    } else {
      const [{ Start_Time, End_Time }] = avail.recordset;
      startHHMM = toHHMM(Start_Time);
      endHHMM = toHHMM(End_Time);
    }
    if (!startHHMM || !endHHMM) {
      return res.status(500).json({ error: 'Invalid doctor availability time format.' });
    }
    
    // Get existing appointments
    const appts = await query(`
      SELECT Start_Time FROM Appointments
      WHERE Doctor_ID = @did AND Appointment_Date = @date AND Status != 'Cancelled'
    `, { did: req.params.doctorId, date });

    const bookedTimes = new Set(
      appts.recordset
        .map(a => toHHMM(a.Start_Time))
        .filter(Boolean)
    );
    
    // Generate 30-minute slots
    const slots = [];
    const [startHour, startMin] = startHHMM.split(':').map(Number);
    const [endHour, endMin] = endHHMM.split(':').map(Number);
    
    let current = new Date(0, 0, 0, startHour, startMin);
    const end = new Date(0, 0, 0, endHour, endMin);
    
    while (current < end) {
      const timeStr = current.toTimeString().slice(0, 5);
      slots.push({
        time: timeStr,
        available: !bookedTimes.has(timeStr)
      });
      current.setMinutes(current.getMinutes() + 30);
    }

    res.json({ slots });
  } catch (err) { handleError(res, err); }
});

// DELETE appointment (staff only; patients cancel through PATCH status)
router.delete('/:id', authMiddleware, staffOnly, async (req, res) => {
  try {
    // Remove any billing tied to this appointment first to avoid FK constraint errors
    await query(`DELETE FROM Bill_Items WHERE Bill_ID IN (SELECT Bill_ID FROM Billing WHERE Appointment_ID=@id AND Amount_Paid = 0)`, { id: req.params.id });
    await query(`DELETE FROM Billing WHERE Appointment_ID=@id AND Amount_Paid = 0`, { id: req.params.id });
    await query(`DELETE FROM Appointments WHERE Appointment_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

module.exports = router;
