// Test helpers: every test file gets its own in-memory SQLite database filled with the demo data.
process.env.JWT_SECRET = 'test_secret_for_unit_tests_only';
process.env.DB_FILE = ':memory:';
process.env.NODE_ENV = 'test';
const jwt = require('jsonwebtoken');
const request = require('supertest');

const db = require('../backend/db');
const app = require('../backend/index.js');

const ready = db.ensureReady();

const token = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });
// Ids match the seeded demo data: admin_users 1-3, doctors 1-5, patients 1000+
const tokens = {
  admin: token({ id: 1, role: 'Admin', name: 'Admin' }),
  receptionist: token({ id: 2, role: 'Receptionist', name: 'Desk' }),
  finance: token({ id: 3, role: 'Finance', name: 'Finance' }),
  doctor: token({ id: 3, role: 'Doctor', name: 'Dr Bilal' }),
  patient: token({ id: 1000, role: 'Patient', type: 'patient', name: 'Pat' }),
};
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const api = (method, url, who, body) => {
  const r = request(app)[method](url);
  if (who) r.set(auth(tokens[who]));
  return body === undefined ? r : r.send(body);
};

module.exports = { app, db, ready, tokens, auth, api };
