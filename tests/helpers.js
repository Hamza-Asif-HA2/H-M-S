// Test helpers: stub the database module before the app loads, and mint tokens.
process.env.JWT_SECRET = 'test_secret_for_unit_tests_only';
const path = require('path');
const jwt = require('jsonwebtoken');

const dbPath = require.resolve(path.join('..', 'backend', 'db.js'));
const calls = [];
let handler = async () => ({ recordset: [], recordsets: [[]], output: {} });

const stub = {
  sql: require('mssql'),
  getPool: async () => ({
    request: () => {
      const r = {
        input() { return r; },
        output() { return r; },
        query: async (...a) => handler(...a),
        execute: async (...a) => handler(...a),
      };
      return r;
    },
  }),
  query: async (text, params) => { calls.push({ text, params }); return handler(text, params); },
  execProc: async () => handler(),
  withTransaction: async (fn) => fn({
    q: async (text, params) => { calls.push({ text, params }); return handler(text, params); },
    proc: async () => handler(),
  }),
  buildConfig: () => ({}),
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub };

const app = require('../backend/index.js');

const token = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });
const tokens = {
  admin: token({ id: 1, role: 'Admin', name: 'Admin' }),
  receptionist: token({ id: 2, role: 'Receptionist', name: 'Desk' }),
  doctor: token({ id: 3, role: 'Doctor', name: 'Dr X' }),
  patient: token({ id: 1000, role: 'Patient', type: 'patient', name: 'Pat' }),
};

module.exports = {
  app, tokens, calls,
  setHandler: (fn) => { handler = fn; },
  reset: () => { calls.length = 0; handler = async () => ({ recordset: [], recordsets: [[]], output: {} }); },
};
