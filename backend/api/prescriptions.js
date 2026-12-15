// api/prescriptions.js — medicine catalogue and prescriptions (with a pharmacy bill per prescription)
const express = require('express');
const { query, withTransaction } = require('../db');
const { authMiddleware, adminOnly, doctorOnly, staffOrDoctor, STAFF_ROLES } = require('../middleware/auth');
const { handleError, numericParams, validate, z } = require('../utils/http');
const { generatePrescriptionPDF } = require('../services/pdf-service');

const medicinesRouter = express.Router();
const prescriptionsRouter = express.Router();
numericParams(medicinesRouter, 'id');
numericParams(prescriptionsRouter, 'id');

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Drops', 'Cream', 'Inhaler', 'Other'];
const medicineSchema = z.object({
  name: z.string().trim().min(2).max(150),
  generic_name: z.string().trim().max(150).optional().nullable().or(z.literal('')),
  form: z.enum(FORMS).default('Tablet'),
  strength: z.string().trim().max(50).optional().nullable().or(z.literal('')),
  unit_price: z.coerce.number().min(0).max(1000000),
});
const itemSchema = z.object({
  medicine_id: z.coerce.number().int().positive().optional().nullable(),
  medicine_name: z.string().trim().min(2).max(200).optional(),
  dosage: z.string().trim().max(100).optional().nullable(),
  frequency: z.string().trim().max(100).optional().nullable(),
  duration: z.string().trim().max(100).optional().nullable(),
  instructions: z.string().trim().max(500).optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(1000).default(1),
}).refine(i => i.medicine_id || i.medicine_name, { message: 'Choose a medicine or type its name' });
const createSchema = z.object({
  patient_id: z.coerce.number().int().positive(),
  appointment_id: z.coerce.number().int().positive().optional().nullable(),
  admission_id: z.coerce.number().int().positive().optional().nullable(),
  valid_days: z.coerce.number().int().min(1).max(365).default(30),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z.array(itemSchema).min(1).max(30),
});
const statusSchema = z.object({ status: z.enum(['Active', 'Completed', 'Cancelled']) });

// ---------- Medicine catalogue ----------

// GET /api/medicines?q=para: search for autocomplete (staff and doctors)
medicinesRouter.get('/', authMiddleware, staffOrDoctor, async (req, res) => {
  const q = String(req.query.q || '').trim();
  try {
    const params = {};
    // The catalogue page asks for everything (all=1); autocomplete gets the 25 best matches
    const top = req.query.all === '1' ? '' : 'TOP 25';
    let sqlText = `SELECT ${top} Medicine_ID, Name, Generic_Name, Form, Strength, Unit_Price, Is_Active
                   FROM Medicines WHERE Is_Active = 1`;
    if (q) {
      sqlText += ` AND (Name LIKE @q OR Generic_Name LIKE @q)`;
      params.q = `%${q.replace(/[%_\[]/g, m => `[${m}]`)}%`;
    }
    sqlText += ` ORDER BY Name`;
    const result = await query(sqlText, params);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

medicinesRouter.post('/', authMiddleware, adminOnly, validate(medicineSchema), async (req, res) => {
  const b = req.body;
  try {
    const result = await query(`
      INSERT INTO Medicines (Name, Generic_Name, Form, Strength, Unit_Price)
      OUTPUT INSERTED.Medicine_ID, INSERTED.Name
      VALUES (@n, @g, @f, @s, @p)`,
      { n: b.name, g: b.generic_name || null, f: b.form, s: b.strength || null, p: b.unit_price });
    res.status(201).json(result.recordset[0]);
  } catch (err) { handleError(res, err); }
});

medicinesRouter.put('/:id', authMiddleware, adminOnly, validate(medicineSchema), async (req, res) => {
  const b = req.body;
  try {
    await query(`UPDATE Medicines SET Name=@n, Generic_Name=@g, Form=@f, Strength=@s, Unit_Price=@p WHERE Medicine_ID=@id`,
      { n: b.name, g: b.generic_name || null, f: b.form, s: b.strength || null, p: b.unit_price, id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// Medicines already used on prescriptions are deactivated rather than deleted
medicinesRouter.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await query(`UPDATE Medicines SET Is_Active = 0 WHERE Medicine_ID=@id`, { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// ---------- Prescriptions ----------

function canSeePatient(req, patientId) {
  if (req.user.role === 'Patient') return Number(req.user.id) === Number(patientId);
  return STAFF_ROLES.includes(req.user.role) || req.user.role === 'Doctor';
}

async function loadItems(prescriptionIds) {
  if (!prescriptionIds.length) return [];
  const result = await query(`
    SELECT pi.*, m.Strength, m.Form FROM Prescription_Items pi
    LEFT JOIN Medicines m ON pi.Medicine_ID = m.Medicine_ID
    WHERE pi.Prescription_ID IN (${prescriptionIds.map(Number).join(',')})
    ORDER BY pi.Prescription_ID, pi.Item_ID`);
  return result.recordset;
}

// POST a prescription (doctors). Creates the items and a Pharmacy bill in one transaction.
prescriptionsRouter.post('/', authMiddleware, doctorOnly, validate(createSchema), async (req, res) => {
  const b = req.body;
  try {
    const out = await withTransaction(async ({ q }) => {
      const patient = await q(`SELECT 1 AS ok FROM Patients WHERE Patient_ID=@pid AND Is_Active=1`, { pid: b.patient_id });
      if (!patient.recordset.length) return { status: 404, error: 'Patient not found' };

      // Resolve each line against the catalogue so prices come from the server, not the browser
      const lines = [];
      for (const it of b.items) {
        let name = it.medicine_name;
        let price = 0;
        let medicineId = null;
        if (it.medicine_id) {
          const m = await q(`SELECT Medicine_ID, Name, Strength, Unit_Price FROM Medicines WHERE Medicine_ID=@id AND Is_Active=1`, { id: it.medicine_id });
          if (!m.recordset.length) return { status: 400, error: `Medicine ${it.medicine_id} is not in the catalogue` };
          const med = m.recordset[0];
          medicineId = med.Medicine_ID;
          name = `${med.Name}${med.Strength ? ' ' + med.Strength : ''}`;
          price = Number(med.Unit_Price);
        }
        lines.push({ ...it, medicineId, name, price });
      }

      const head = await q(`
        INSERT INTO Prescriptions (Patient_ID, Doctor_ID, Appointment_ID, Admission_ID, Expiry_Date, Notes)
        OUTPUT INSERTED.Prescription_ID
        VALUES (@pid, @did, @apid, @adid, DATEADD(DAY, @days, CAST(GETDATE() AS DATE)), @notes)`,
        { pid: b.patient_id, did: req.user.id, apid: b.appointment_id || null, adid: b.admission_id || null,
          days: b.valid_days, notes: b.notes || null });
      const prescriptionId = head.recordset[0].Prescription_ID;

      let total = 0;
      for (const l of lines) {
        total += l.price * l.quantity;
        await q(`INSERT INTO Prescription_Items
                  (Prescription_ID, Medicine_ID, Medicine_Name, Dosage, Frequency, Duration, Instructions, Quantity, Unit_Price)
                 VALUES (@rid, @mid, @name, @dose, @freq, @dur, @ins, @qty, @price)`,
          { rid: prescriptionId, mid: l.medicineId, name: l.name, dose: l.dosage || null, freq: l.frequency || null,
            dur: l.duration || null, ins: l.instructions || null, qty: l.quantity, price: l.price });
      }

      let billId = null;
      if (total > 0) {
        const bill = await q(`
          INSERT INTO Billing (Patient_ID, Prescription_ID, Admission_ID, Appointment_ID, Billing_Type, Due_Date, Medicine_Charges, Notes)
          OUTPUT INSERTED.Bill_ID
          VALUES (@pid, @rid, @adid, @apid, 'Pharmacy', DATEADD(DAY, 7, GETDATE()), @total, @notes)`,
          { pid: b.patient_id, rid: prescriptionId, adid: b.admission_id || null, apid: b.appointment_id || null,
            total, notes: `Pharmacy bill for prescription #${prescriptionId}` });
        billId = bill.recordset[0].Bill_ID;
        for (const l of lines.filter(x => x.price > 0)) {
          await q(`INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price)
                   VALUES (@bid, 'Medicine', @d, @qty, @price)`,
            { bid: billId, d: l.name, qty: l.quantity, price: l.price });
        }
      }
      return { status: 201, prescription_id: prescriptionId, bill_id: billId, total };
    });
    if (out.status !== 201) return res.status(out.status).json({ error: out.error });
    res.status(201).json({ prescription_id: out.prescription_id, bill_id: out.bill_id, total: out.total });
  } catch (err) { handleError(res, err); }
});

// GET prescriptions with their medicines. Patients see only their own.
prescriptionsRouter.get('/', authMiddleware, async (req, res) => {
  let patientId = req.query.patient_id;
  if (req.user.role === 'Patient') patientId = req.user.id;
  else if (!canSeePatient(req, patientId || 0)) return res.status(403).json({ error: 'Access denied' });
  try {
    let sqlText = `
      SELECT p.Prescription_ID, p.Patient_ID, pt.Full_Name AS Patient_Name, p.Doctor_ID, d.Full_Name AS Doctor_Name,
             p.Issue_Date, p.Expiry_Date, p.Status, p.Notes
      FROM Prescriptions p
      JOIN Patients pt ON p.Patient_ID = pt.Patient_ID
      JOIN Doctors d ON p.Doctor_ID = d.Doctor_ID WHERE 1=1`;
    const params = {};
    if (patientId) { sqlText += ' AND p.Patient_ID = @pid'; params.pid = Number(patientId); }
    if (req.user.role === 'Doctor' && req.query.mine === '1') { sqlText += ' AND p.Doctor_ID = @did'; params.did = req.user.id; }
    sqlText += ' ORDER BY p.Issue_Date DESC';
    const heads = (await query(sqlText, params)).recordset.slice(0, 200);
    const items = await loadItems(heads.map(h => h.Prescription_ID));
    res.json(heads.map(h => ({ ...h, items: items.filter(i => i.Prescription_ID === h.Prescription_ID) })));
  } catch (err) { handleError(res, err); }
});

prescriptionsRouter.get('/:id', authMiddleware, async (req, res) => {
  try {
    const head = (await query(`
      SELECT p.*, pt.Full_Name AS Patient_Name, d.Full_Name AS Doctor_Name
      FROM Prescriptions p JOIN Patients pt ON p.Patient_ID = pt.Patient_ID JOIN Doctors d ON p.Doctor_ID = d.Doctor_ID
      WHERE p.Prescription_ID = @id`, { id: req.params.id })).recordset[0];
    if (!head) return res.status(404).json({ error: 'Prescription not found' });
    if (!canSeePatient(req, head.Patient_ID)) return res.status(403).json({ error: 'Access denied' });
    res.json({ ...head, items: await loadItems([head.Prescription_ID]) });
  } catch (err) { handleError(res, err); }
});

prescriptionsRouter.patch('/:id/status', authMiddleware, doctorOnly, validate(statusSchema), async (req, res) => {
  try {
    const result = await query(`UPDATE Prescriptions SET Status=@s WHERE Prescription_ID=@id AND Doctor_ID=@did`,
      { s: req.body.status, id: req.params.id, did: req.user.id });
    if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Prescription not found for this doctor' });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

prescriptionsRouter.get('/:id/pdf', authMiddleware, async (req, res) => {
  try {
    const head = (await query(`SELECT Patient_ID FROM Prescriptions WHERE Prescription_ID=@id`, { id: req.params.id })).recordset[0];
    if (!head) return res.status(404).json({ error: 'Prescription not found' });
    if (!canSeePatient(req, head.Patient_ID)) return res.status(403).json({ error: 'Access denied' });
    const pdf = await generatePrescriptionPDF(req.params.id);
    res.type('application/pdf').set('Content-Disposition', `inline; filename="prescription-${req.params.id}.pdf"`).send(pdf);
  } catch (err) { handleError(res, err); }
});

module.exports = { medicinesRouter, prescriptionsRouter };
