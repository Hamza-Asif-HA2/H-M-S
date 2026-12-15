// api/billing.js — typed bills, line items, payments and bill PDFs
const express = require('express');
const { query, getPool, sql, withTransaction } = require('../db');
const { authMiddleware, staffOnly, STAFF_ROLES } = require('../middleware/auth');
const { handleError, numericParams, validate, z } = require('../utils/http');
const { generateBillPDF } = require('../services/pdf-service');
const router = express.Router();

numericParams(router, 'id', 'admissionId');

const BILLING_TYPES = ['Consultation', 'Admission', 'Pharmacy', 'Lab', 'Procedure', 'Emergency'];
const CATEGORIES = ['Room', 'Doctor', 'Equipment', 'Medicine', 'Lab', 'Procedure', 'Other'];
const METHODS = ['Cash', 'Card', 'Insurance', 'Online'];
const STATUSES = ['Pending', 'Partial', 'Paid', 'Overdue', 'Waived'];

// Which Billing column each line item category adds to
const CHARGE_COLUMN = {
  Room: 'Room_Charges', Doctor: 'Doctor_Charges', Equipment: 'Equipment_Charges',
  Medicine: 'Medicine_Charges', Lab: 'Lab_Charges', Procedure: 'Other_Charges', Other: 'Other_Charges',
};

const paySchema = z.object({
  amount: z.coerce.number().positive().max(10000000).optional(),
  payment_method: z.enum(METHODS),
});
const generateSchema = z.object({ payment_method: z.enum(METHODS).optional().nullable() });
const createSchema = z.object({
  patient_id: z.coerce.number().int().positive(),
  billing_type: z.enum(BILLING_TYPES),
  appointment_id: z.coerce.number().int().positive().optional().nullable(),
  admission_id: z.coerce.number().int().positive().optional().nullable(),
  due_days: z.coerce.number().int().min(0).max(365).default(7),
  discount: z.coerce.number().min(0).default(0),
  tax: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z.array(z.object({
    category: z.enum(CATEGORIES),
    description: z.string().trim().min(1).max(200),
    quantity: z.coerce.number().int().min(1).max(10000).default(1),
    unit_price: z.coerce.number().min(0).max(10000000),
  })).min(1).max(100),
});
const statusSchema = z.object({ status: z.enum(['Waived', 'Overdue', 'Pending']) });

const isStaff = (req) => STAFF_ROLES.includes(req.user.role);

// GET bills. Staff see all (filterable by type/status/patient); a patient sees only their own.
router.get('/', authMiddleware, async (req, res) => {
  const { status, type } = req.query;
  let patientId = req.query.patient_id;
  if (req.user.role === 'Patient') patientId = req.user.id;
  else if (!isStaff(req)) return res.status(403).json({ error: 'Access denied' });
  try {
    let q = `
      SELECT b.*, p.Full_Name AS Patient_Name
      FROM Billing b JOIN Patients p ON b.Patient_ID = p.Patient_ID
      WHERE 1=1`;
    const params = {};
    if (patientId) { q += ' AND b.Patient_ID = @pid'; params.pid = Number(patientId); }
    if (status && STATUSES.includes(status)) { q += ' AND b.Payment_Status = @s'; params.s = status; }
    if (type && BILLING_TYPES.includes(type)) { q += ' AND b.Billing_Type = @t'; params.t = type; }
    q += ' ORDER BY b.Bill_Date DESC';
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// GET revenue summary by billing type and by payment status
router.get('/summary', authMiddleware, staffOnly, async (req, res) => {
  try {
    const byType = await query(`
      SELECT Billing_Type, COUNT(*) AS Bills, SUM(Total_Amount) AS Billed,
             SUM(Amount_Paid) AS Collected, SUM(Balance) AS Outstanding
      FROM Billing WHERE Payment_Status <> 'Waived' GROUP BY Billing_Type`);
    const byStatus = await query(`
      SELECT Payment_Status, COUNT(*) AS Bills, SUM(Total_Amount) AS Billed FROM Billing GROUP BY Payment_Status`);
    const rows = BILLING_TYPES.map(t => {
      const r = byType.recordset.find(x => x.Billing_Type === t) || {};
      return { Billing_Type: t, Bills: r.Bills || 0, Billed: Number(r.Billed || 0),
               Collected: Number(r.Collected || 0), Outstanding: Number(r.Outstanding || 0) };
    });
    res.json({ by_type: rows, by_status: byStatus.recordset });
  } catch (err) { handleError(res, err); }
});

// GET one bill with line items and payment history
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const bill = await query(`
      SELECT b.*, p.Full_Name AS Patient_Name FROM Billing b
      JOIN Patients p ON b.Patient_ID = p.Patient_ID WHERE b.Bill_ID = @id`, { id: req.params.id });
    const row = bill.recordset[0];
    if (!row) return res.status(404).json({ error: 'Bill not found' });
    if (req.user.role === 'Patient' ? row.Patient_ID !== req.user.id : !isStaff(req)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const items = await query(`SELECT * FROM Bill_Items WHERE Bill_ID = @id ORDER BY Item_ID`, { id: req.params.id });
    const payments = await query(`SELECT * FROM Payments WHERE Bill_ID = @id ORDER BY Paid_At`, { id: req.params.id });
    res.json({ ...row, items: items.recordset, payments: payments.recordset });
  } catch (err) { handleError(res, err); }
});

// POST create a typed bill from line items
router.post('/', authMiddleware, staffOnly, validate(createSchema), async (req, res) => {
  const b = req.body;
  try {
    const totals = {
      Room_Charges: 0, Doctor_Charges: 0, Equipment_Charges: 0,
      Medicine_Charges: 0, Lab_Charges: 0, Other_Charges: 0,
    };
    for (const it of b.items) totals[CHARGE_COLUMN[it.category]] += it.quantity * it.unit_price;
    const subtotal = Object.values(totals).reduce((a, c) => a + c, 0);
    if (b.discount > subtotal) return res.status(400).json({ error: 'Discount cannot exceed the bill subtotal.' });

    const billId = await withTransaction(async ({ q }) => {
      const head = await q(`
        INSERT INTO Billing (Patient_ID, Admission_ID, Appointment_ID, Billing_Type, Due_Date,
          Room_Charges, Doctor_Charges, Equipment_Charges, Medicine_Charges, Lab_Charges, Other_Charges,
          Discount, Tax, Notes)
        OUTPUT INSERTED.Bill_ID
        VALUES (@pid, @aid, @apid, @type, DATEADD(DAY, @due, GETDATE()),
          @room, @doc, @eq, @med, @lab, @other, @disc, @tax, @notes)`, {
        pid: b.patient_id, aid: b.admission_id || null, apid: b.appointment_id || null, type: b.billing_type,
        due: b.due_days, room: totals.Room_Charges, doc: totals.Doctor_Charges, eq: totals.Equipment_Charges,
        med: totals.Medicine_Charges, lab: totals.Lab_Charges, other: totals.Other_Charges,
        disc: b.discount, tax: b.tax, notes: b.notes || null,
      });
      const id = head.recordset[0].Bill_ID;
      for (const it of b.items) {
        await q(`INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price)
                 VALUES (@bid, @c, @d, @qty, @price)`,
          { bid: id, c: it.category, d: it.description, qty: it.quantity, price: it.unit_price });
      }
      return id;
    });
    res.status(201).json({ bill_id: billId, subtotal, total: subtotal - b.discount + b.tax });
  } catch (err) { handleError(res, err); }
});

// POST generate the admission bill for an admission
router.post('/generate/:admissionId', authMiddleware, staffOnly, validate(generateSchema), async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('AdmissionID', sql.Int, req.params.admissionId);
    request.input('PaymentMethod', sql.NVarChar, req.body.payment_method || null);
    await request.execute('sp_GenerateBill');
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// PATCH mark a bill waived / overdue / pending (staff)
router.patch('/:id/status', authMiddleware, staffOnly, validate(statusSchema), async (req, res) => {
  try {
    const result = await query(
      `UPDATE Billing SET Payment_Status=@s WHERE Bill_ID=@id AND Payment_Status <> 'Paid'`,
      { s: req.body.status, id: req.params.id });
    if (!result.rowsAffected[0]) return res.status(409).json({ error: 'Bill not found or already paid.' });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

// PATCH record a payment. Amount defaults to the balance and may not exceed it. Each payment is logged.
router.patch('/:id/pay', authMiddleware, staffOnly, validate(paySchema), async (req, res) => {
  const { amount, payment_method } = req.body;
  try {
    const out = await withTransaction(async ({ q }) => {
      const cur = await q(
        `SELECT Total_Amount, Amount_Paid, Payment_Status FROM Billing WITH (UPDLOCK, ROWLOCK) WHERE Bill_ID = @id`,
        { id: req.params.id });
      const row = cur.recordset[0];
      if (!row) return { status: 404, error: 'Bill not found' };
      if (['Paid', 'Waived'].includes(row.Payment_Status)) {
        return { status: 409, error: `Bill is already ${row.Payment_Status.toLowerCase()}.` };
      }
      const due = Number(row.Total_Amount || 0) - Number(row.Amount_Paid || 0);
      const payAmount = amount == null ? due : amount;
      if (payAmount <= 0) return { status: 400, error: 'Nothing is due on this bill.' };
      if (payAmount > due + 0.001) return { status: 400, error: `Payment exceeds the balance of ${due.toFixed(2)}.` };

      await q(`
        UPDATE Billing
        SET Amount_Paid = ISNULL(Amount_Paid,0) + @amount,
            Payment_Method = @method,
            Payment_Status = CASE
              WHEN (ISNULL(Amount_Paid,0) + @amount) >= Total_Amount THEN 'Paid'
              ELSE 'Partial' END
        WHERE Bill_ID = @id`, { amount: payAmount, method: payment_method, id: req.params.id });
      await q(`INSERT INTO Payments (Bill_ID, Amount, Method, Received_By) VALUES (@id, @amount, @method, @by)`,
        { id: req.params.id, amount: payAmount, method: payment_method, by: req.user.name || null });
      return { status: 200, paid: payAmount };
    });
    if (out.status !== 200) return res.status(out.status).json({ error: out.error });
    res.json({ success: true, paid: out.paid });
  } catch (err) { handleError(res, err); }
});

// GET bill as PDF (staff, or the patient who owns the bill)
router.get('/:id/pdf', authMiddleware, async (req, res) => {
  try {
    if (req.user.role === 'Patient') {
      const own = await query(`SELECT 1 AS ok FROM Billing WHERE Bill_ID=@id AND Patient_ID=@pid`, { id: req.params.id, pid: req.user.id });
      if (!own.recordset.length) return res.status(403).json({ error: 'Access denied' });
    } else if (!isStaff(req)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const pdf = await generateBillPDF(req.params.id);
    res.type('application/pdf').set('Content-Disposition', `attachment; filename="bill-${req.params.id}.pdf"`).send(pdf);
  } catch (err) {
    if (/not found/i.test(err.message)) return res.status(404).json({ error: err.message });
    handleError(res, err);
  }
});

module.exports = router;
