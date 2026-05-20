// api/resources.js
const express = require('express');
const { query, getPool, sql } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const router = express.Router();

// GET occupancy dashboard
router.get('/dashboard', authMiddleware, async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    const result = await request.execute('sp_GetOccupancyDashboard');
    res.json({
      department_occupancy: result.recordsets[0],
      equipment_summary: result.recordsets[1],
      todays_appointments: result.recordsets[2]?.[0]?.Todays_Appointments,
      active_admissions: result.recordsets[3]?.[0]?.Active_Admissions,
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET available beds
router.get('/beds/available', async (req, res) => {
  const { department_id, room_type } = req.query;
  try {
    let q = `SELECT * FROM vw_AvailableBeds WHERE 1=1`;
    const params = {};
    if (room_type) { q += ' AND Room_Type = @rt'; params.rt = room_type; }
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET all rooms with occupancy
router.get('/rooms', async (req, res) => {
  try {
    const result = await query(`
      SELECT r.Room_ID, r.Room_Number, r.Room_Type, r.Total_Beds, r.Occupied_Beds,
             r.Daily_Rate, r.Is_Operational, d.Name AS Department,
             (r.Total_Beds - r.Occupied_Beds) AS Available_Beds
      FROM Rooms r JOIN Departments d ON r.Department_ID = d.Department_ID
      ORDER BY d.Name, r.Room_Number
    `);
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET equipment
router.get('/equipment', authMiddleware, async (req, res) => {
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
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET current admissions view
router.get('/admissions/current', authMiddleware, async (req, res) => {
  try {
    const result = await query(`SELECT * FROM vw_CurrentAdmissions ORDER BY Admission_Date DESC`);
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET departments
router.get('/departments', async (req, res) => {
  try {
    const result = await query(`SELECT * FROM Departments ORDER BY Name`);
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST assign equipment to admission
router.post('/equipment/assign', authMiddleware, async (req, res) => {
  const { admission_id, equipment_ids, notes } = req.body;
  try {
    const selectedEquipment = Array.isArray(equipment_ids) ? equipment_ids : [];
    for (const eqId of selectedEquipment) {
      await query(`
        INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Assigned_By, Notes)
        VALUES (@aid, @eid, NULL, @notes)
      `, { aid: admission_id, eid: eqId, notes: notes || null });
      
      // Update equipment status to In_Use
      await query(`UPDATE Equipment SET Status = 'In Use' WHERE Equipment_ID = @eid`, { eid: eqId });
    }
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST release equipment from admission (on discharge)
router.post('/equipment/release/:admissionId', authMiddleware, async (req, res) => {
  try {
    const result = await query(`
      SELECT Equipment_ID FROM Patient_Assignments WHERE Admission_ID = @aid AND Released_At IS NULL
    `, { aid: req.params.admissionId });
    
    for (const { Equipment_ID } of result.recordset) {
      await query(`UPDATE Equipment SET Status = 'Available' WHERE Equipment_ID = @eid`, { eid: Equipment_ID });
      await query(`UPDATE Patient_Assignments SET Released_At = GETDATE() WHERE Admission_ID = @aid AND Equipment_ID = @eid AND Released_At IS NULL`, { aid: req.params.admissionId, eid: Equipment_ID });
    }
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
// ============================================================
// ROOMS CRUD
// ============================================================

// POST create room
router.post('/rooms', authMiddleware, async (req, res) => {
  const { room_number, room_type, department_id, floor, total_beds, daily_rate } = req.body;
  try {
    const result = await query(`
      INSERT INTO Rooms (Room_Number, Room_Type, Department_ID, Floor, Total_Beds, Daily_Rate, Occupied_Beds, Is_Operational)
      OUTPUT INSERTED.Room_ID, INSERTED.Room_Number
      VALUES (@rn, @rt, @dept, @floor, @tb, @dr, 0, 1)
    `, { rn: room_number, rt: room_type, dept: department_id, floor: floor||null, tb: total_beds, dr: daily_rate||0 });
    res.status(201).json(result.recordset[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT update room
router.put('/rooms/:id', authMiddleware, async (req, res) => {
  const { room_number, room_type, floor, total_beds, daily_rate, is_operational } = req.body;
  try {
    await query(`
      UPDATE Rooms
      SET Room_Number=@rn, Room_Type=@rt, Floor=@floor, Total_Beds=@tb, Daily_Rate=@dr, Is_Operational=@op
      WHERE Room_ID=@id
    `, { rn: room_number, rt: room_type, floor: floor||null, tb: total_beds, dr: daily_rate||0, op: is_operational??1, id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE room
router.delete('/rooms/:id', authMiddleware, async (req, res) => {
  try {
    await query(`DELETE FROM Rooms WHERE Room_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ============================================================
// BEDS CRUD
// ============================================================

// GET all beds
router.get('/beds', authMiddleware, async (req, res) => {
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
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST create bed
router.post('/beds', authMiddleware, async (req, res) => {
  const { bed_number, bed_type, room_id } = req.body;
  try {
    const result = await query(`
      INSERT INTO Beds (Bed_Number, Bed_Type, Room_ID, Status, Last_Sanitized)
      OUTPUT INSERTED.Bed_ID, INSERTED.Bed_Number
      VALUES (@bn, @bt, @rid, 'Available', GETDATE())
    `, { bn: bed_number, bt: bed_type, rid: room_id });
    res.status(201).json(result.recordset[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT update bed
router.put('/beds/:id', authMiddleware, async (req, res) => {
  const { bed_number, bed_type, status } = req.body;
  try {
    await query(`
      UPDATE Beds
      SET Bed_Number=@bn, Bed_Type=@bt, Status=@s
      WHERE Bed_ID=@id
    `, { bn: bed_number, bt: bed_type, s: status, id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE bed
router.delete('/beds/:id', authMiddleware, async (req, res) => {
  try {
    await query(`DELETE FROM Beds WHERE Bed_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ============================================================
// EQUIPMENT CRUD
// ============================================================

// POST create equipment
router.post('/equipment', authMiddleware, async (req, res) => {
  const { name, equipment_type, serial_number, department_id, purchase_date, notes } = req.body;
  try {
    const result = await query(`
      INSERT INTO Equipment (Name, Equipment_Type, Serial_Number, Department_ID, Status, Purchase_Date, Notes)
      OUTPUT INSERTED.Equipment_ID, INSERTED.Name
      VALUES (@name, @et, @sn, @dept, 'Available', @pd, @notes)
    `, { name, et: equipment_type, sn: serial_number||null, dept: department_id||null, pd: purchase_date||null, notes: notes||null });
    res.status(201).json(result.recordset[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT update equipment
router.put('/equipment/:id', authMiddleware, async (req, res) => {
  const { name, equipment_type, serial_number, department_id, status, notes } = req.body;
  try {
    await query(`
      UPDATE Equipment
      SET Name=@name, Equipment_Type=@et, Serial_Number=@sn, Department_ID=@dept, Status=@s, Notes=@notes
      WHERE Equipment_ID=@id
    `, { name, et: equipment_type, sn: serial_number||null, dept: department_id||null, s: status, notes: notes||null, id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE equipment
router.delete('/equipment/:id', authMiddleware, async (req, res) => {
  try {
    await query(`DELETE FROM Equipment WHERE Equipment_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
module.exports = router;


// ============================================================
// api/billing.js
// ============================================================
const billingRouter = express.Router();

// GET bills
billingRouter.get('/', authMiddleware, async (req, res) => {
  const { patient_id, status } = req.query;
  try {
    let q = `
      SELECT b.*, p.Full_Name AS Patient_Name
      FROM Billing b JOIN Patients p ON b.Patient_ID = p.Patient_ID
      WHERE 1=1
    `;
    const params = {};
    if (patient_id) { q += ' AND b.Patient_ID = @pid'; params.pid = patient_id; }
    if (status)     { q += ' AND b.Payment_Status = @s'; params.s = status; }
    q += ' ORDER BY b.Bill_Date DESC';
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST generate bill for admission
billingRouter.post('/generate/:admissionId', authMiddleware, async (req, res) => {
  const { payment_method } = req.body;
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('AdmissionID', sql.Int, req.params.admissionId);
    request.input('PaymentMethod', sql.NVarChar, payment_method || null);
    await request.execute('sp_GenerateBill');
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH process payment
billingRouter.patch('/:id/pay', authMiddleware, async (req, res) => {
  const { amount, payment_method } = req.body;
  try {
    // If amount not provided, charge the remaining balance
    let payAmount = amount;
    if (payAmount == null) {
      const cur = await query(`SELECT Amount_Paid, Total_Amount FROM Billing WHERE Bill_ID = @id`, { id: req.params.id });
      if (!cur.recordset.length) return res.status(404).json({ error: 'Bill not found' });
      const row = cur.recordset[0];
      const due = Number(row.Total_Amount || 0) - Number(row.Amount_Paid || 0);
      payAmount = due > 0 ? due : 0;
    }
    await query(`
      UPDATE Billing
      SET Amount_Paid = ISNULL(Amount_Paid,0) + @amount,
          Payment_Method = @method,
          Payment_Status = CASE 
            WHEN (ISNULL(Amount_Paid,0) + @amount) >= Total_Amount THEN 'Paid'
            WHEN (ISNULL(Amount_Paid,0) + @amount) > 0 THEN 'Partial'
            ELSE 'Pending' END
      WHERE Bill_ID = @id
    `, { amount: payAmount, method: payment_method || null, id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET bill as PDF
billingRouter.get('/:id/pdf', authMiddleware, async (req, res) => {
  try {
    const { generateBillPDF } = require('../services/pdf-service');
    const pdfBuffer = await generateBillPDF(req.params.id);
    res.type('application/pdf').set('Content-Disposition', `attachment; filename="bill-${req.params.id}.pdf"`).send(pdfBuffer);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = { resourcesRouter: router, billingRouter };
