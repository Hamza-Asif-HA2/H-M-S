const test = require('node:test');
const assert = require('node:assert');
const { ready } = require('./helpers');
const { generateBillPDF, generatePrescriptionPDF, generatePatientReportPDF } = require('../backend/services/pdf-service');

test.before(() => ready);

test('bill, prescription and report PDFs render from the demo data', async () => {
  // bill 3 and prescription 1 are the seeded pharmacy bill/prescription; patient 1001 is admitted
  for (const pdf of [await generateBillPDF(3), await generatePrescriptionPDF(1), await generatePatientReportPDF(1001)]) {
    assert.strictEqual(pdf.slice(0, 5).toString(), '%PDF-');
  }
});
