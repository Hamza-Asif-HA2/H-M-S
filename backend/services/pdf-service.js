// backend/services/pdf-service.js
const PDFDocument = require('pdfkit');
const { query } = require('../db');

function buildPdfBuffer(draw) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];

    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    draw(doc);
    doc.end();
  });
}

// Generate Bill PDF
async function generateBillPDF(billId) {
  const bill = await query(`
    SELECT b.*, p.Full_Name AS Patient_Name, pa.Admission_Date, d.Full_Name AS Doctor_Name
    FROM Billing b
    JOIN Patients p ON b.Patient_ID = p.Patient_ID
    LEFT JOIN Patient_Admissions pa ON b.Admission_ID = pa.Admission_ID
    LEFT JOIN Doctors d ON pa.Admitting_Doctor_ID = d.Doctor_ID
    WHERE b.Bill_ID = @bid
  `, { bid: billId });

  const billData = bill.recordset[0];
  if (!billData) throw new Error('Bill not found');

  return buildPdfBuffer(doc => {
    doc.fontSize(18).text('MediCore Hospital - Bill', { align: 'center' });
    doc.moveDown();
    doc.fontSize(11);
    doc.text(`Bill ID: #${billData.Bill_ID}`);
    doc.text(`Patient: ${billData.Patient_Name}`);
    doc.text(`Date: ${new Date(billData.Bill_Date).toLocaleDateString()}`);
    doc.text(`Doctor: ${billData.Doctor_Name || 'N/A'}`);
    doc.moveDown();

    const total = Number(billData.Total_Amount || 0);
    const paid = Number(billData.Amount_Paid || 0);
    const outstanding = total - paid;

    doc.fontSize(12).text('Charges', { underline: true });
    doc.moveDown(0.5);
    doc.text(`Hospital Charges: PKR ${(total * 0.6).toFixed(2)}`);
    doc.text(`Medical Services: PKR ${(total * 0.3).toFixed(2)}`);
    doc.text(`Miscellaneous: PKR ${(total * 0.1).toFixed(2)}`);
    doc.text(`Total: PKR ${total.toFixed(2)}`);
    doc.text(`Paid: PKR ${paid.toFixed(2)}`);
    doc.text(`Outstanding: PKR ${outstanding.toFixed(2)}`);
    doc.moveDown();
    doc.text(`Status: ${billData.Payment_Status}`, { align: 'center' });
  });
}

// Generate Patient Report PDF
async function generatePatientReportPDF(patientId) {
  const patient = await query(`SELECT * FROM Patients WHERE Patient_ID = @pid`, { pid: patientId });
  const admission = await query(`
    SELECT TOP 1 pa.*, d.Name AS Department, r.Room_Number, b.Bed_Number, doc.Full_Name AS Doctor_Name
    FROM Patient_Admissions pa
    JOIN Departments d ON pa.Department_ID = d.Department_ID
    JOIN Rooms r ON pa.Room_ID = r.Room_ID
    JOIN Beds b ON pa.Bed_ID = b.Bed_ID
    JOIN Doctors doc ON pa.Admitting_Doctor_ID = doc.Doctor_ID
    WHERE pa.Patient_ID = @pid
    ORDER BY pa.Admission_Date DESC
  `, { pid: patientId });

  const patientData = patient.recordset[0];
  const admissionData = admission.recordset[0];
  if (!patientData) throw new Error('Patient not found');

  return buildPdfBuffer(doc => {
    doc.fontSize(18).text('MediCore Hospital - Patient Report', { align: 'center' });
    doc.moveDown();
    doc.fontSize(12).text(`Patient: ${patientData.Full_Name}`);
    doc.text(`Patient ID: #${patientData.Patient_ID}`);
    doc.text(`DOB: ${patientData.Date_Of_Birth ? new Date(patientData.Date_Of_Birth).toLocaleDateString() : 'N/A'}`);
    doc.text(`Blood Group: ${patientData.Blood_Group || 'N/A'}`);
    doc.text(`Phone: ${patientData.Phone || 'N/A'}`);
    doc.moveDown();

    if (admissionData) {
      doc.fontSize(13).text('Current Admission', { underline: true });
      doc.moveDown(0.5);
      doc.fontSize(11);
      doc.text(`Admission Date: ${new Date(admissionData.Admission_Date).toLocaleDateString()}`);
      doc.text(`Department: ${admissionData.Department}`);
      doc.text(`Room: Room ${admissionData.Room_Number}, Bed ${admissionData.Bed_Number}`);
      doc.text(`Diagnosis: ${admissionData.Diagnosis || 'N/A'}`);
      doc.text(`Status: ${admissionData.Status}`);
    } else {
      doc.text('No active admissions');
    }

    doc.moveDown();
    doc.text(`Generated on: ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}`, { align: 'center' });
  });
}

module.exports = {
  generateBillPDF,
  generatePatientReportPDF
};
