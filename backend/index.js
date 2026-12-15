// index.js — Express server entry point
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');

const authRoutes = require('./api/auth');
const patientRoutes = require('./api/patients');
const appointmentRoutes = require('./api/appointments');
const doctorRoutes = require('./api/doctors');
const resourcesRouter = require('./api/resources');
const billingRouter = require('./api/billing');
const contactRouter = require('./api/contact');
const { medicinesRouter, prescriptionsRouter } = require('./api/prescriptions');
const { ensureReady } = require('./db');

const app = express();
const PORT = process.env.PORT || 3001;
const allowedOrigins = new Set([process.env.FRONTEND_URL].filter(Boolean));

app.set('trust proxy', 1);

function isLocalDevOrigin(origin) {
  try {
    return ['localhost', '127.0.0.1', '::1'].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin) || isLocalDevOrigin(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
}));
app.use(cors(corsOptions));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Static frontend
app.use(express.static(path.join(__dirname, '../frontend')));

// API routes
app.use('/api/auth',         authRoutes);
app.use('/api/patients',     patientRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/doctors',      doctorRoutes);
app.use('/api/resources',    resourcesRouter);
app.use('/api/billing',      billingRouter);
app.use('/api/contact',      contactRouter);
app.use('/api/medicines',    medicinesRouter);
app.use('/api/prescriptions', prescriptionsRouter);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Unknown API routes return JSON, everything else falls back to the home page
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Error handler: log details, return a generic message
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.status && err.status < 500 ? err.message : 'Internal Server Error' });
});

// Listen only when run directly (`npm start`); serverless hosts import the app instead.
if (require.main === module) {
  ensureReady()
    .then(() => app.listen(PORT, () => console.log(`MediCore HMS running on http://localhost:${PORT}`)))
    .catch((err) => { console.error('Could not open the database:', err.message); process.exit(1); });
}

module.exports = app;
