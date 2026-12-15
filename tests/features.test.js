const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { app, tokens, calls, setHandler, reset } = require('./helpers');

test.beforeEach(() => reset());
const auth = (t) => ({ Authorization: `Bearer ${t}` });

test('prescription: needs at least one medicine', async () => {
  const res = await request(app).post('/api/prescriptions').set(auth(tokens.doctor)).send({ patient_id: 1000, items: [] });
  assert.strictEqual(res.status, 400);
});

test('prescription: only doctors can write one', async () => {
  const res = await request(app).post('/api/prescriptions').set(auth(tokens.admin))
    .send({ patient_id: 1000, items: [{ medicine_name: 'Panadol', quantity: 1 }] });
  assert.strictEqual(res.status, 403);
});

test('prescription: prices come from the catalogue and a Pharmacy bill is created', async () => {
  setHandler(async (text) => {
    if (/FROM Patients/.test(text)) return { recordset: [{ ok: 1 }] };
    if (/FROM Medicines/.test(text)) return { recordset: [{ Medicine_ID: 7, Name: 'Panadol', Strength: '500 mg', Unit_Price: 4 }] };
    if (/INSERT INTO Prescriptions/.test(text)) return { recordset: [{ Prescription_ID: 55 }] };
    if (/INSERT INTO Billing/.test(text)) return { recordset: [{ Bill_ID: 90 }] };
    return { recordset: [] };
  });
  const res = await request(app).post('/api/prescriptions').set(auth(tokens.doctor)).send({
    patient_id: 1000, items: [{ medicine_id: 7, quantity: 10, dosage: '1 tablet', frequency: 'Twice daily', unit_price: 9999 }],
  });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.total, 40);
  assert.strictEqual(res.body.bill_id, 90);
  const billInsert = calls.find(c => /INSERT INTO Billing/.test(c.text));
  assert.strictEqual(billInsert.params.total, 40);
  const item = calls.find(c => /INSERT INTO Prescription_Items/.test(c.text));
  assert.strictEqual(item.params.name, 'Panadol 500 mg');
  assert.strictEqual(item.params.price, 4);
});

test('billing: patients cannot create bills', async () => {
  const res = await request(app).post('/api/billing').set(auth(tokens.patient))
    .send({ patient_id: 1000, billing_type: 'Lab', items: [{ category: 'Lab', description: 'CBC', unit_price: 800 }] });
  assert.strictEqual(res.status, 403);
});

test('billing: rejects an unknown billing type', async () => {
  const res = await request(app).post('/api/billing').set(auth(tokens.admin))
    .send({ patient_id: 1000, billing_type: 'Gift', items: [{ category: 'Lab', description: 'CBC', unit_price: 800 }] });
  assert.strictEqual(res.status, 400);
});

test('billing: creates a typed bill and maps categories to charge columns', async () => {
  setHandler(async (text) => (/INSERT INTO Billing/.test(text) ? { recordset: [{ Bill_ID: 12 }] } : { recordset: [] }));
  const res = await request(app).post('/api/billing').set(auth(tokens.receptionist)).send({
    patient_id: 1000, billing_type: 'Lab', discount: 100,
    items: [{ category: 'Lab', description: 'CBC', quantity: 1, unit_price: 800 }, { category: 'Doctor', description: 'Review', quantity: 2, unit_price: 500 }],
  });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.total, 1700);
  const insert = calls.find(c => /INSERT INTO Billing/.test(c.text));
  assert.strictEqual(insert.params.lab, 800);
  assert.strictEqual(insert.params.doc, 1000);
  assert.strictEqual(insert.params.type, 'Lab');
});

test('billing: discount cannot exceed the subtotal', async () => {
  const res = await request(app).post('/api/billing').set(auth(tokens.admin)).send({
    patient_id: 1000, billing_type: 'Lab', discount: 5000, items: [{ category: 'Lab', description: 'CBC', unit_price: 800 }],
  });
  assert.strictEqual(res.status, 400);
});

test('billing: payment may not exceed the balance', async () => {
  setHandler(async (text) => (/SELECT Total_Amount/.test(text)
    ? { recordset: [{ Total_Amount: 1000, Amount_Paid: 400, Payment_Status: 'Partial' }] } : { recordset: [] }));
  const res = await request(app).patch('/api/billing/5/pay').set(auth(tokens.admin)).send({ amount: 700, payment_method: 'Cash' });
  assert.strictEqual(res.status, 400);
  assert.match(res.body.error, /exceeds/);
});

test('billing: a valid partial payment is recorded in the payments ledger', async () => {
  setHandler(async (text) => (/SELECT Total_Amount/.test(text)
    ? { recordset: [{ Total_Amount: 1000, Amount_Paid: 0, Payment_Status: 'Pending' }] } : { recordset: [] }));
  const res = await request(app).patch('/api/billing/5/pay').set(auth(tokens.admin)).send({ amount: 300, payment_method: 'Card' });
  assert.strictEqual(res.status, 200);
  assert.ok(calls.some(c => /INSERT INTO Payments/.test(c.text) && c.params.amount === 300));
});

test('billing: a paid bill rejects further payments', async () => {
  setHandler(async (text) => (/SELECT Total_Amount/.test(text)
    ? { recordset: [{ Total_Amount: 1000, Amount_Paid: 1000, Payment_Status: 'Paid' }] } : { recordset: [] }));
  const res = await request(app).patch('/api/billing/5/pay').set(auth(tokens.admin)).send({ payment_method: 'Cash' });
  assert.strictEqual(res.status, 409);
});

test('patients only see their own bills regardless of the query string', async () => {
  const res = await request(app).get('/api/billing?patient_id=1').set(auth(tokens.patient));
  assert.strictEqual(res.status, 200);
  assert.strictEqual(calls[0].params.pid, 1000);
});
