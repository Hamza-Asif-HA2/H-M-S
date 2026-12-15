// middleware/auth.js — JWT authentication and role-based authorization
const jwt = require('jsonwebtoken');

let SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 16) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is missing or too short (min 16 chars). Set it as an environment variable.');
  }
  // Local development: use a random secret so `npm start` works with no setup.
  // Everyone is logged out when the server restarts; set JWT_SECRET in .env to keep sessions.
  SECRET = require('crypto').randomBytes(32).toString('hex');
  console.warn('JWT_SECRET is not set: using a temporary secret (logins reset on restart).');
}

const ADMIN_ROLES = ['Super Admin', 'Admin'];
const STAFF_ROLES = ['Super Admin', 'Admin', 'Receptionist', 'Finance'];

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Allow only the given roles. Patients carry role "Patient".
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do this' });
    }
    next();
  };
}

const adminOnly = requireRole(...ADMIN_ROLES);
const staffOnly = requireRole(...STAFF_ROLES);
const doctorOnly = requireRole('Doctor');
const staffOrDoctor = requireRole(...STAFF_ROLES, 'Doctor');

// Staff and doctors may access any patient; a patient may only access their own record.
function patientSelfOrStaff(param = 'id') {
  return (req, res, next) => {
    const role = req.user && req.user.role;
    if (role === 'Patient') {
      if (Number(req.params[param]) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Access denied' });
      }
      return next();
    }
    if (STAFF_ROLES.includes(role) || role === 'Doctor') return next();
    return res.status(403).json({ error: 'Access denied' });
  };
}

module.exports = {
  authMiddleware, requireRole, adminOnly, staffOnly, doctorOnly, staffOrDoctor,
  patientSelfOrStaff, SECRET, ADMIN_ROLES, STAFF_ROLES,
};
