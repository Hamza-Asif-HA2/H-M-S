// api/resources.js — rooms, beds, equipment, departments and occupancy dashboard
const express = require('express');
const { query, withTransaction, NOW, TODAY } = require('../db');
const { authMiddleware, staffOnly, staffOrDoctor, adminOnly } = require('../middleware/auth');
const { httpError, handleError, numericParams, validate, z } = require('../utils/http');
const router = express.Router();

numericParams(router, 'id', 'admissionId');

const roomSchema = z.object({
  room_number: z.string().trim().min(1).max(20),
  room_type: z.enum(['General', 'ICU', 'Emergency', 'Private', 'Semi-Private', 'Operation', 'Recovery'], { message: 'Choose a room type' }),
  department_id: z.coerce.number().int().positive().optional(),
  floor: z.coerce.number().int().min(0).max(50).optional().nullable(),
  total_beds: z.coerce.number().int().min(1).max(50),
  daily_rate: z.coerce.number().min(0).max(1000000).optional().nullable(),
  is_operational: z.coerce.number().int().min(0).max(1).optional(),
});
const bedSchema = z.object({
  bed_number: z.string().trim().min(1).max(20),
  bed_type: z.enum(['Standard', 'ICU', 'Pediatric', 'Bariatric', 'Electric'], { message: 'Choose a bed type' }),
  room_id: z.coerce.number().int().positive().optional(),
  status: z.enum(['Available', 'Occupied', 'Maintenance', 'Reserved']).optional(),
});
const equipmentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  equipment_type: z.string().trim().min(1).max(100),
  serial_number: z.string().trim().max(100).optional().nullable().or(z.literal('')),
  department_id: z.coerce.number().int().positive().optional().nullable(),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date').optional().nullable().or(z.literal('')),
  status: z.enum(['Available','In-Use','Maintenance','Retired']).optional(),
  notes: z.string().trim().max(500).optional().nullable().or(z.literal('')),
});
const assignSchema = z.object({
  admission_id: z.coerce.number().int().positive(),
  equipment_ids: z.array(z.coerce.number().int().positive()).min(1),
  notes: z.string().trim().max(500).optional().nullable(),
});

// GET occupancy dashboard
router.get('/dashboard', authMiddleware, staffOrDoctor, async (req, res) => {
  try {
    const occupancy = await query(`
      SELECT d.Name AS Department, COUNT(b.Bed_ID) AS Total_Beds,
             SUM(CASE WHEN b.Status = 'Occupied' THEN 1 ELSE 0 END) AS Occupied_Beds,
             SUM(CASE WHEN b.Status = 'Available' THEN 1 ELSE 0 END) AS Available_Beds,
             ROUND(SUM(CASE WHEN b.Status = 'Occupied' THEN 1.0 ELSE 0 END) / COUNT(b.Bed_ID) * 100, 2) AS Occupancy_Rate
      FROM Departments d JOIN Rooms r ON d.Department_ID = r.Department_ID JOIN Beds b ON r.Room_ID = b.Room_ID
      GROUP BY d.Department_ID, d.Name`);
    const equipment = await query(`
      SELECT Equipment_Type, COUNT(*) AS Total,
             SUM(CASE WHEN Status = 'Available' THEN 1 ELSE 0 END) AS Available,
             SUM(CASE WHEN Status = 'In-Use' THEN 1 ELSE 0 END) AS In_Use,
             SUM(CASE WHEN Status = 'Maintenance' THEN 1 ELSE 0 END) AS Maintenance
      FROM Equipment GROUP BY Equipment_Type`);
    const today = await query(`SELECT COUNT(*) AS n FROM Appointments WHERE Appointment_Date = ${TODAY} AND Status = 'Scheduled'`);
    const active = await query(`SELECT COUNT(*) AS n FROM Patient_Admissions WHERE Status = 'Admitted'`);
    res.json({
      department_occupancy: occupancy.recordset,
      equipment_summary: equipment.recordset,
      todays_appointments: today.recordset[0].n,
      active_admissions: active.recordset[0].n,
    });
  } catch (err) { handleError(res, err); }
});

// GET available beds
router.get('/beds/available', authMiddleware, staffOrDoctor, async (req, res) => {
  const { department_id, room_type } = req.query;
  try {
    let q = `SELECT * FROM vw_AvailableBeds WHERE 1=1`;
    const params = {};
    if (room_type) { q += ' AND Room_Type = @rt'; params.rt = room_type; }
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// GET all rooms with occupancy
router.get('/rooms', authMiddleware, staffOrDoctor, async (req, res) => {
  try {
    const result = await query(`
      SELECT r.Room_ID, r.Room_Number, r.Room_Type, r.Floor, r.Department_ID, r.Total_Beds, r.Occupied_Beds,
             r.Daily_Rate, r.Is_Operational, d.Name AS Department,
             (r.Total_Beds - r.Occupied_Beds) AS Available_Beds
      FROM Rooms r JOIN Departments d ON r.Department_ID = d.Department_ID
      ORDER BY d.Name, r.Room_Number
    `);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// GET equipment
router.get('/equipment', authMiddleware, staffOrDoctor, async (req, res) => {
  const { status, department_id } = req.query;
  try {
    let q = `
      SELECT e.*, d.Name AS Department
      FROM Equipment e LEFT JOIN Departments d ON e.Department_ID = d.Department_ID
      WHERE 1=1
    `;
    const params = {};
    if (status) { q += ' AND e.Status = @s'; params.s = status; }
    if (department_id) { q += ' AND e.Department_ID = @did'; params.did = department_id; }
    q += ' ORDER BY e.Equipment_Type, e.Name';
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// GET current admissions view
router.get('/admissions/current', authMiddleware, staffOrDoctor, async (req, res) => {
  try {
    const result = await query(`SELECT * FROM vw_CurrentAdmissions ORDER BY Admission_Date DESC`);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// GET departments
router.get('/departments', async (req, res) => {
  try {
    const result = await query(`SELECT * FROM Departments ORDER BY Name`);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// POST assign equipment to an admission (all items or none)
router.post('/equipment/assign', authMiddleware, staffOnly, validate(assignSchema), async (req, res) => {
  const { admission_id, equipment_ids, notes } = req.body;
  try {
    await withTransaction(async ({ q }) => {
      for (const eqId of equipment_ids) {
        const claimed = await q(
          `UPDATE Equipment SET Status = 'In-Use'
           WHERE Equipment_ID = @eid AND Status = 'Available' RETURNING Equipment_ID`, { eid: eqId });
        if (!claimed.recordset.length) throw httpError(409, `Equipment ${eqId} is not available`);
        await q(`INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Assigned_By, Notes)
                 VALUES (@aid, @eid, NULL, @notes)`, { aid: admission_id, eid: eqId, notes: notes || null });
      }
    });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// POST release equipment from an admission (on discharge)
router.post('/equipment/release/:admissionId', authMiddleware, staffOnly, async (req, res) => {
  try {
    await withTransaction(async ({ q }) => {
      await q(`UPDATE Equipment SET Status = 'Available'
               WHERE Equipment_ID IN (SELECT Equipment_ID FROM Patient_Assignments
                                      WHERE Admission_ID = @aid AND Released_At IS NULL)`, { aid: req.params.admissionId });
      await q(`UPDATE Patient_Assignments SET Released_At = ${NOW}
               WHERE Admission_ID = @aid AND Released_At IS NULL`, { aid: req.params.admissionId });
    });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// ============================================================
// ROOMS CRUD
// ============================================================

// POST create room
router.post('/rooms', authMiddleware, staffOnly, validate(roomSchema), async (req, res) => {
  const { room_number, room_type, department_id, floor, total_beds, daily_rate } = req.body;
  try {
    const result = await query(`
      INSERT INTO Rooms (Room_Number, Room_Type, Department_ID, Floor, Total_Beds, Daily_Rate, Occupied_Beds, Is_Operational)
      VALUES (@rn, @rt, @dept, @floor, @tb, @dr, 0, 1)
      RETURNING Room_ID, Room_Number
    `, { rn: room_number, rt: room_type, dept: department_id, floor: floor||null, tb: total_beds, dr: daily_rate||0 });
    res.status(201).json(result.recordset[0]);
  } catch (err) { handleError(res, err); }
});

// PUT update room
router.put('/rooms/:id', authMiddleware, staffOnly, validate(roomSchema.partial()), async (req, res) => {
  const { room_number, room_type, floor, total_beds, daily_rate, is_operational } = req.body;
  try {
    await query(`
      UPDATE Rooms
      SET Room_Number=@rn, Room_Type=@rt, Floor=@floor, Total_Beds=@tb, Daily_Rate=@dr, Is_Operational=@op
      WHERE Room_ID=@id
    `, { rn: room_number, rt: room_type, floor: floor||null, tb: total_beds, dr: daily_rate||0, op: is_operational??1, id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// DELETE room
router.delete('/rooms/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await query(`DELETE FROM Rooms WHERE Room_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// ============================================================
// BEDS CRUD
// ============================================================

// GET all beds
router.get('/beds', authMiddleware, staffOnly, async (req, res) => {
  try {
    const result = await query(`
      SELECT b.Bed_ID, b.Bed_Number, b.Bed_Type, b.Status, b.Last_Sanitized, b.Room_ID,
             r.Room_Number, r.Room_Type, r.Department_ID, d.Name AS Department
      FROM Beds b
      JOIN Rooms r ON b.Room_ID = r.Room_ID
      JOIN Departments d ON r.Department_ID = d.Department_ID
      ORDER BY r.Room_Number, b.Bed_Number
    `);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// POST create bed
router.post('/beds', authMiddleware, staffOnly, validate(bedSchema), async (req, res) => {
  const { bed_number, bed_type, room_id } = req.body;
  try {
    const result = await query(`
      INSERT INTO Beds (Bed_Number, Bed_Type, Room_ID, Status, Last_Sanitized)
      VALUES (@bn, @bt, @rid, 'Available', ${NOW})
      RETURNING Bed_ID, Bed_Number
    `, { bn: bed_number, bt: bed_type, rid: room_id });
    res.status(201).json(result.recordset[0]);
  } catch (err) { handleError(res, err); }
});

// PUT update bed
router.put('/beds/:id', authMiddleware, staffOnly, validate(bedSchema.partial()), async (req, res) => {
  const { bed_number, bed_type, status } = req.body;
  try {
    await query(`
      UPDATE Beds
      SET Bed_Number=COALESCE(@bn,Bed_Number), Bed_Type=COALESCE(@bt,Bed_Type), Status=COALESCE(@s,Status)
      WHERE Bed_ID=@id
    `, { bn: bed_number, bt: bed_type, s: status, id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// DELETE bed
router.delete('/beds/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await query(`DELETE FROM Beds WHERE Bed_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// ============================================================
// EQUIPMENT CRUD
// ============================================================

// POST create equipment
router.post('/equipment', authMiddleware, staffOnly, validate(equipmentSchema), async (req, res) => {
  const { name, equipment_type, serial_number, department_id, purchase_date, notes } = req.body;
  try {
    const result = await query(`
      INSERT INTO Equipment (Name, Equipment_Type, Serial_Number, Department_ID, Status, Purchase_Date, Notes)
      VALUES (@name, @et, @sn, @dept, 'Available', @pd, @notes)
      RETURNING Equipment_ID, Name
    `, { name, et: equipment_type, sn: serial_number||null, dept: department_id||null, pd: purchase_date||null, notes: notes||null });
    res.status(201).json(result.recordset[0]);
  } catch (err) { handleError(res, err); }
});

// PUT update equipment
router.put('/equipment/:id', authMiddleware, staffOnly, validate(equipmentSchema), async (req, res) => {
  const { name, equipment_type, serial_number, department_id, status, notes } = req.body;
  try {
    await query(`
      UPDATE Equipment
      SET Name=@name, Equipment_Type=@et, Serial_Number=@sn, Department_ID=@dept, Status=COALESCE(@s,Status), Notes=@notes
      WHERE Equipment_ID=@id
    `, { name, et: equipment_type, sn: serial_number||null, dept: department_id||null, s: status, notes: notes||null, id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// DELETE equipment
router.delete('/equipment/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await query(`DELETE FROM Equipment WHERE Equipment_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});
module.exports = router;
