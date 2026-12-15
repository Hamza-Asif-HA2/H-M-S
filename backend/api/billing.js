// api/billing.js — bills, payments and bill PDFs
const express = require('express');
const { query, getPool, sql } = require('../db');
const { authMiddleware, staffOnly } = require('../middleware/auth');
const { handleError, numericParams, validate, z } = require('../utils/http');
const { generateBillPDF } = require('../services/pdf-service');
const router = express.Router();

numericParams(router, 'id', 'admissionId');

const paySchema = z.object({
  amount: z.coerce.number().positive().max(10000000).optional(),
  payment_method: z.enum(['Cash', 'Card', 'Insurance', 'Online']),
});
const generateSchema = z.object({ payment_method: z.enum(['Cash', 'Card', 'Insurance', 'Online']).optional().nullable() });

// GET bills. Staff see all (filterable); a patient sees only their own.
router.get('/', authMiddleware, async (req, res) => {
  const { status } = req.query;
  let patientId = req.query.patient_id;
  if (req.user.role === 'Patient') patientId = req.user.id;
  else if (!['Super Admin', 'Admin', 'Receptionist', 'Finance'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Access denied' });
  }
  try {
    let q = `
      SELECT b.*, p.Full_Name AS Patient_Name
      FROM Billing b JOIN Patients p ON b.Patient_ID = p.Patient_ID
      WHERE 1=1`;
    const params = {};
    if (patientId) { q += ' AND b.Patient_ID = @pid'; params.pid = Number(patientId); }
    if (status)    { q += ' AND b.Payment_Status = @s'; params.s = status; }
    q += ' ORDER BY b.Bill_Date DESC';
    const result = await query(q, params);
    res.json(result.recordset);
  } catch (err) { handleError(res, err); }
});

// POST generate bill for an admission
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

// PATCH record a payment. Amount defaults to the remaining balance and may not exceed it.
router.patch('/:id/pay', authMiddleware, staffOnly, validate(paySchema), async (req, res) => {
  const { amount, payment_method } = req.body;
  try {
    const cur = await query(
      `SELECT Total_Amount, Amount_Paid, Payment_Status FROM Billing WHERE Bill_ID = @id`, { id: req.params.id });
    const row = cur.recordset[0];
    if (!row) return res.status(404).json({ error: 'Bill not found' });
    if (['Paid', 'Waived'].includes(row.Payment_Status)) {
      return res.status(409).json({ error: `Bill is already ${row.Payment_Status.toLowerCase()}.` });
    }
    const due = Number(row.Total_Amount || 0) - Number(row.Amount_Paid || 0);
    const payAmount = amount == null ? due : amount;
    if (payAmount <= 0) return res.status(400).json({ error: 'Nothing is due on this bill.' });
    if (payAmount > due + 0.001) {
      return res.status(400).json({ error: `Payment exceeds the balance of ${due.toFixed(2)}.` });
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
    `, { amount: payAmount, method: payment_method, id: req.params.id });
    res.json({ success: true, paid: payAmount });
  } catch (err) { handleError(res, err); }
});

// GET bill as PDF (staff, or the patient who owns the bill)
router.get('/:id/pdf', authMiddleware, async (req, res) => {
  try {
    if (req.user.role === 'Patient') {
      const own = await query(`SELECT 1 AS ok FROM Billing WHERE Bill_ID=@id AND Patient_ID=@pid`, { id: req.params.id, pid: req.user.id });
      if (!own.recordset.length) return res.status(403).json({ error: 'Access denied' });
    } else if (!['Super Admin', 'Admin', 'Receptionist', 'Finance'].includes(req.user.role)) {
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
