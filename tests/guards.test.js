const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { app, tokens, reset } = require('./helpers');

test.beforeEach(() => reset());

const auth = (t) => ({ Authorization: `Bearer ${t}` });

test('requests without a token are rejected', async () => {
  const res = await request(app).get('/api/patients');
  assert.strictEqual(res.status, 401);
});

test('a patient cannot call staff endpoints', async () => {
  const p = auth(tokens.patient);
  const checks = [
    ['get', '/api/patients'],
    ['get', '/api/patients/1000'],
    ['delete', '/api/patients/1000'],
    ['post', '/api/billing/generate/1'],
    ['patch', '/api/billing/1/pay'],
    ['get', '/api/resources/equipment'],
    ['post', '/api/resources/rooms'],
    ['delete', '/api/resources/beds/1'],
    ['get', '/api/appointments'],
    ['delete', '/api/appointments/1'],
    ['post', '/api/doctors'],
    ['post', '/api/patients/1000/admit'],
  ];
  for (const [method, url] of checks) {
    const res = await request(app)[method](url).set(p).send({});
    assert.strictEqual(res.status, 403, `${method.toUpperCase()} ${url} returned ${res.status}`);
  }
});

test("a patient cannot read another patient's data", async () => {
  const res = await request(app).get('/api/patients/1001/portal').set(auth(tokens.patient));
  assert.strictEqual(res.status, 403);
});

test('a patient can read their own appointments', async () => {
  const res = await request(app).get('/api/patients/1000/appointments').set(auth(tokens.patient));
  assert.strictEqual(res.status, 200);
});

test('a receptionist cannot delete patients (admin only)', async () => {
  const res = await request(app).delete('/api/patients/1000').set(auth(tokens.receptionist));
  assert.strictEqual(res.status, 403);
});

test('a doctor cannot reach billing', async () => {
  const res = await request(app).get('/api/billing').set(auth(tokens.doctor));
  assert.strictEqual(res.status, 403);
});

test('non-numeric ids are rejected with 400', async () => {
  const res = await request(app).get('/api/patients/abc').set(auth(tokens.admin));
  assert.strictEqual(res.status, 400);
});

test('patient registration validates input and requires a 6 digit PIN', async () => {
  const res = await request(app).post('/api/patients/register').send({
    name: 'Test User', phone: '0300123456', date_of_birth: '2000-01-01', gender: 'Male', pin: '0000',
  });
  assert.strictEqual(res.status, 400);
});

test('login rejects unknown accounts without leaking details', async () => {
  const res = await request(app).post('/api/auth/admin/login').send({ username: 'nobody', password: 'wrong' });
  assert.strictEqual(res.status, 401);
  assert.deepStrictEqual(res.body, { error: 'Invalid credentials' });
});

test('database errors do not leak internals', async () => {
  const { setHandler } = require('./helpers');
  setHandler(async () => { throw new Error('Invalid object name dbo.Secret'); });
  const res = await request(app).get('/api/patients').set(auth(tokens.admin));
  assert.strictEqual(res.status, 500);
  assert.ok(!/Secret/.test(JSON.stringify(res.body)));
});
