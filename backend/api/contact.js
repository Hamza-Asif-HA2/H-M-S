// api/contact.js — public contact form and the staff inbox
const express = require('express');
const { query } = require('../db');
const { authMiddleware, staffOnly, adminOnly } = require('../middleware/auth');
const { publicWriteLimiter } = require('../middleware/rateLimit');
const { handleError, numericParams, validate, z } = require('../utils/http');
const router = express.Router();

numericParams(router, 'id');

const STATUSES = ['New', 'Read', 'Replied', 'Archived'];
const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  phone: z.string().trim().regex(/^[0-9+()\-\s]{7,20}$/, 'Enter a valid phone number').optional().nullable().or(z.literal('')),
  subject: z.string().trim().min(3).max(150),
  message: z.string().trim().min(10).max(2000),
});

// POST a message from the public contact form
router.post('/', publicWriteLimiter, validate(contactSchema), async (req, res) => {
  const b = req.body;
  try {
    const r = await query(
      `INSERT INTO Contact_Messages (Name, Email, Phone, Subject, Message) VALUES (@n, @e, @p, @s, @m)`,
      { n: b.name, e: b.email, p: b.phone || null, s: b.subject, m: b.message });
    res.status(201).json({ message_id: r.insertId, message: 'Thank you. Your message has been sent.' });
  } catch (err) { handleError(res, err); }
});

// GET inbox (staff). Optional ?status= filter.
router.get('/', authMiddleware, staffOnly, async (req, res) => {
  try {
    const params = {};
    let sql = 'SELECT * FROM Contact_Messages WHERE 1=1';
    if (STATUSES.includes(req.query.status)) { sql += ' AND Status = @s'; params.s = req.query.status; }
    sql += ' ORDER BY Created_At DESC, Message_ID DESC';
    res.json((await query(sql, params)).recordset);
  } catch (err) { handleError(res, err); }
});

router.patch('/:id/status', authMiddleware, staffOnly, validate(z.object({ status: z.enum(STATUSES) })), async (req, res) => {
  try {
    const r = await query('UPDATE Contact_Messages SET Status=@s WHERE Message_ID=@id', { s: req.body.status, id: req.params.id });
    if (!r.rowsAffected[0]) return res.status(404).json({ error: 'Message not found' });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    await query('DELETE FROM Contact_Messages WHERE Message_ID=@id', { id: req.params.id });
    res.json({ success: true });
  } catch (err) { handleError(res, err); }
});

module.exports = router;
