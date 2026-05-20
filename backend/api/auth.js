// api/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { SECRET } = require('../middleware/auth');
const router = express.Router();

// Admin Login
router.post('/admin/login', async (req, res) => {
	const { username, password } = req.body;
	try {
		const result = await query(
			`SELECT * FROM Admin_Users WHERE Username = @u AND Is_Active = 1`,
			{ u: username }
		);
		const user = result.recordset[0];
		if (!user) return res.status(401).json({ error: 'Invalid credentials' });

		const valid = await bcrypt.compare(password, user.Password_Hash);
		if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

		// Update last login
		await query(`UPDATE Admin_Users SET Last_Login = GETDATE() WHERE Admin_ID = @id`, { id: user.Admin_ID });

		const token = jwt.sign(
			{ id: user.Admin_ID, username: user.Username, role: user.Role, name: user.Full_Name },
			SECRET,
			{ expiresIn: '8h' }
		);
		res.json({ token, user: { id: user.Admin_ID, name: user.Full_Name, role: user.Role } });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

// Patient Portal Login (by Patient_ID + PIN)
router.post('/patient/login', async (req, res) => {
	const { patient_id, pin } = req.body;
	try {
		const result = await query(
			`SELECT Patient_ID, Full_Name, Portal_PIN FROM Patients WHERE Patient_ID = @id AND Is_Active = 1`,
			{ id: patient_id }
		);
		const patient = result.recordset[0];
		if (!patient || patient.Portal_PIN !== pin) {
			return res.status(401).json({ error: 'Invalid Patient ID or PIN' });
		}
		const token = jwt.sign(
			{ id: patient.Patient_ID, name: patient.Full_Name, type: 'patient' },
			SECRET,
			{ expiresIn: '4h' }
		);
		res.json({ token, user: { id: patient.Patient_ID, name: patient.Full_Name, role: 'Patient' } });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

// Doctor Login
router.post('/doctor/login', async (req, res) => {
	const { email, password } = req.body;
	try {
		const result = await query(
			`SELECT Doctor_ID, Full_Name, Email, Specialization, Password_Hash, Is_Active FROM Doctors WHERE Email = @email AND Is_Active = 1`,
			{ email }
		);
		const doctor = result.recordset[0];
		if (!doctor) return res.status(401).json({ error: 'Doctor not found' });
		if (!doctor.Password_Hash) return res.status(401).json({ error: 'Doctor account is not initialized with a password' });
		const valid = await bcrypt.compare(password, doctor.Password_Hash);
		if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

		const token = jwt.sign(
			{ id: doctor.Doctor_ID, name: doctor.Full_Name, email: doctor.Email, role: 'Doctor', specialization: doctor.Specialization },
			SECRET,
			{ expiresIn: '12h' }
		);
		res.json({ token, user: { id: doctor.Doctor_ID, name: doctor.Full_Name, role: 'Doctor', specialization: doctor.Specialization } });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

module.exports = router;
