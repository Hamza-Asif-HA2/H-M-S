const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { app, db, ready, tokens, auth, api } = require('./helpers');

test.before(() => ready);

test('requests without a token are rejected', async () => {
  const res = await request(app).get('/api/patients');
  assert.strictEqual(res.status, 401);
});

test('a patient cannot call staff endpoints', async () => {
  const checks = [
    ['get', '/api/patients'], ['get', '/api/patients/1000'], ['delete', '/api/patients/1000'],
    ['post', '/api/billing/generate/1'], ['patch', '/api/billing/1/pay'], ['get', '/api/resources/equipment'],
    ['post', '/api/resources/rooms'], ['delete', '/api/resources/beds/1'], ['get', '/api/appointments'],
    ['delete', '/api/appointments/1'], ['post', '/api/doctors'], ['post', '/api/patients/1000/admit'],
    ['get', '/api/contact'],
  ];
  for (const [method, url] of checks) {
    const res = await api(method, url, 'patient', {});
    assert.strictEqual(res.status, 403, `${method.toUpperCase()} ${url} returned ${res.status}`);
  }
});

test("a patient cannot read another patient's data", async () => {
  assert.strictEqual((await api('get', '/api/patients/1001/portal', 'patient')).status, 403);
});

test('a patient can read their own portal, profile and appointments', async () => {
  for (const url of ['/api/patients/1000/appointments', '/api/patients/1000/portal', '/api/patients/1000/profile']) {
    assert.strictEqual((await api('get', url, 'patient')).status, 200, url);
  }
  const profile = await api('get', '/api/patients/1000/profile', 'patient');
  assert.strictEqual(profile.body.patient.Full_Name, 'Muhammad Ali Raza');
  assert.ok(profile.body.patient.Age >= 30);
});

test('a receptionist cannot delete patients (admin only)', async () => {
  assert.strictEqual((await api('delete', '/api/patients/1000', 'receptionist')).status, 403);
});

test('a doctor cannot reach billing', async () => {
  assert.strictEqual((await api('get', '/api/billing', 'doctor')).status, 403);
});

test('non-numeric ids are rejected with 400', async () => {
  assert.strictEqual((await api('get', '/api/patients/abc', 'admin')).status, 400);
});

test('doctor details never expose the password hash', async () => {
  const res = await request(app).get('/api/doctors/1');
  assert.strictEqual(res.status, 200);
  assert.ok(!('Password_Hash' in res.body));
});

test('login works for the three account types and rejects bad credentials', async () => {
  const ok = await request(app).post('/api/auth/admin/login').send({ username: 'admin', password: 'Admin@12345' });
  assert.strictEqual(ok.status, 200);
  assert.ok(ok.body.token);
  const doc = await request(app).post('/api/auth/doctor/login').send({ email: 'sara.khan@hospital.com', password: 'Sara@123' });
  assert.strictEqual(doc.status, 200);
  const pat = await request(app).post('/api/auth/patient/login').send({ patient_id: 1001, pin: '100002' });
  assert.strictEqual(pat.status, 200);
  const bad = await request(app).post('/api/auth/admin/login').send({ username: 'nobody', password: 'wrong' });
  assert.strictEqual(bad.status, 401);
  assert.deepStrictEqual(bad.body, { error: 'Invalid credentials' });
});

test('validation errors name the offending field', async () => {
  const res = await request(app).post('/api/patients/register').send({
    name: 'Test User', phone: '0300123456', date_of_birth: '2000-01-01', gender: 'Male', pin: '0000',
  });
  assert.strictEqual(res.status, 400);
  assert.ok(res.body.fields && res.body.fields.pin, 'expected a message for the pin field');
});

test('static pages are served and unknown API routes return JSON 404', async () => {
  for (const page of ['/index.html', '/admin/login.html', '/doctor/doctor-login.html', '/patient/patient-portal.html', '/appointment-booking.html', '/contact.html', '/js/app.js', '/main.css']) {
    assert.strictEqual((await request(app).get(page)).status, 200, page);
  }
  const res = await request(app).get('/api/nope');
  assert.strictEqual(res.status, 404);
  assert.deepStrictEqual(res.body, { error: 'Not found' });
});

test('security headers are set without forcing https on local development', async () => {
  const res = await request(app).get('/index.html');
  assert.ok(res.headers['content-security-policy']);
  assert.ok(!/upgrade-insecure-requests/.test(res.headers['content-security-policy']));
  assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
});

// Keep this test last: it closes the database to simulate an outage.
test('database errors do not leak internals', async () => {
  db.close();
  const res = await request(app).get('/api/patients').set(auth(tokens.admin));
  assert.strictEqual(res.status, 500);
  assert.ok(!/Patients|table/i.test(JSON.stringify(res.body)));
});
