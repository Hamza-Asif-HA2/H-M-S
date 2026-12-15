const test = require('node:test');
const assert = require('node:assert');
const { setHandler, reset } = require('./helpers');
const { generateBillPDF, generatePrescriptionPDF, generatePatientReportPDF } = require('../backend/services/pdf-service');

test.beforeEach(() => reset());

test('bill, prescription and report PDFs render', async () => {
  setHandler(async (text) => {
    if (/FROM Billing b/.test(text)) return { recordset: [{ Bill_ID: 3, Billing_Type: 'Pharmacy', Patient_ID: 1000, Patient_Name: 'Ayesha', Bill_Date: new Date(), Due_Date: new Date(), Total_Amount: 160, Discount: 0, Tax: 0, Amount_Paid: 60, Balance: 100, Payment_Status: 'Partial' }] };
    if (/FROM Bill_Items/.test(text)) return { recordset: [{ Category: 'Medicine', Description: 'Panadol 500 mg', Quantity: 40, Unit_Price: 4, Line_Total: 160 }] };
    if (/FROM Payments/.test(text)) return { recordset: [{ Paid_At: new Date(), Method: 'Cash', Received_By: 'Desk', Amount: 60 }] };
    if (/FROM Prescriptions p/.test(text)) return { recordset: [{ Prescription_ID: 1, Patient_ID: 1000, Patient_Name: 'Ayesha', Age: 30, Gender: 'Female', Blood_Group: 'O+', Doctor_Name: 'Dr X', Specialization: 'ICU', License_Number: 'L1', Issue_Date: new Date(), Expiry_Date: new Date(), Status: 'Active', Notes: 'Rest' }] };
    if (/FROM Prescription_Items pi\s+LEFT/.test(text)) return { recordset: [{ Medicine_Name: 'Panadol 500 mg', Form: 'Tablet', Dosage: '1 tablet', Frequency: 'Twice daily', Duration: '5 days', Quantity: 10, Instructions: 'After meals' }] };
    if (/FROM Patients/.test(text)) return { recordset: [{ Patient_ID: 1000, Full_Name: 'Ayesha', Date_Of_Birth: new Date(), Gender: 'Female', Blood_Group: 'O+', Phone: '0300' }] };
    return { recordset: [] };
  });
  for (const pdf of [await generateBillPDF(3), await generatePrescriptionPDF(1), await generatePatientReportPDF(1000)]) {
    assert.ok(pdf.slice(0, 5).toString() === '%PDF-');
  }
});
