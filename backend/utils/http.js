// utils/http.js — shared error handling, id validation and request validation
const { z } = require('zod');

// Friendly default messages so form fields show readable errors
z.config({
  customError(iss) {
    switch (iss.code) {
      case 'invalid_type':
        return iss.input === undefined || iss.input === null ? 'This field is required' : `Enter a valid ${iss.expected === 'number' ? 'number' : 'value'}`;
      case 'too_small':
        if (iss.origin === 'string') return iss.minimum === 1 ? 'This field is required' : `Must be at least ${iss.minimum} characters`;
        if (iss.origin === 'array') return 'Add at least one item';
        return `Must be ${iss.inclusive ? 'at least' : 'more than'} ${iss.minimum}`;
      case 'too_big':
        if (iss.origin === 'string') return `Must be at most ${iss.maximum} characters`;
        return `Must be ${iss.inclusive ? 'at most' : 'less than'} ${iss.maximum}`;
      case 'invalid_format':
        return iss.format === 'email' ? 'Enter a valid email address' : 'Invalid format';
      case 'invalid_value':
        return 'Choose a valid option';
      default:
        return undefined;
    }
  },
});

// Log full details server-side, return a generic message to the client.
function handleError(res, err, status = 500) {
  console.error('[api error]', err && err.stack ? err.stack : err);
  // Business-rule errors raised by services/triggers carry a readable message
  if (err && err.status && err.status < 500) return res.status(err.status).json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
  const dup = err && /UNIQUE constraint failed: \w+\.(\w+)/i.exec(err.message || '');
  if (dup) {
    const field = dup[1].toLowerCase();
    return res.status(409).json({ error: `That ${field.replace(/_/g, ' ')} is already in use.`, fields: { [field]: 'Already in use' } });
  }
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
// On failure the response carries `error` (summary) and `fields` ({ fieldName: message }) so forms can
// show each message next to the input it belongs to.
function validate(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      const fields = {};
      for (const i of parsed.error.issues) {
        const key = i.path.join('.') || 'body';
        if (!fields[key]) fields[key] = i.message;
      }
      const msg = Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('; ');
      return res.status(400).json({ error: msg, fields });
    }
    req.body = parsed.data;
    next();
  };
}

// A business-rule error with an HTTP status, e.g. httpError(409, 'Doctor is already booked.')
function httpError(status, message, fields) {
  const err = new Error(message);
  err.status = status;
  if (fields) err.fields = fields;
  return err;
}

module.exports = { httpError, handleError, numericParams, validate, z };
