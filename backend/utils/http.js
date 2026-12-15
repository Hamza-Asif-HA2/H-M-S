// utils/http.js — shared error handling, id validation and request validation
const { z } = require('zod');

// Log full details server-side, return a generic message to the client.
function handleError(res, err, status = 500) {
  console.error('[api error]', err && err.stack ? err.stack : err);
  const isConstraint = err && /FOREIGN KEY|UNIQUE|CHECK constraint|duplicate key/i.test(err.message || '');
  if (isConstraint) {
    return res.status(409).json({ error: 'This change conflicts with existing data.' });
  }
  return res.status(status).json({ error: status === 500 ? 'Something went wrong. Please try again.' : err.message });
}

// Register numeric validation for route params on a router.
function numericParams(router, ...names) {
  names.forEach(name => router.param(name, (req, res, next, val) => {
    if (!/^\d+$/.test(String(val))) return res.status(400).json({ error: `Invalid ${name}` });
    req.params[name] = parseInt(val, 10);
    next();
  }));
}

// Express middleware: validate req.body with a zod schema and replace it with the parsed value.
function validate(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      const msg = parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
      return res.status(400).json({ error: msg });
    }
    req.body = parsed.data;
    next();
  };
}

module.exports = { handleError, numericParams, validate, z };
