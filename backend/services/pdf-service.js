// services/pdf-service.js — bill, prescription and patient report PDFs
const PDFDocument = require('pdfkit');
const { query } = require('../db');

const INK = '#17212b';
const MUTED = '#5b6b7b';
const ACCENT = '#0f766e';
const RULE = '#d5dde5';

function buildPdfBuffer(draw) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });
}

const money = (n) => `PKR ${Number(n || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A');

function header(doc, title, subtitle) {
  doc.rect(0, 0, doc.page.width, 78).fill(ACCENT);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('MediCore Hospital', 48, 22);
  doc.font('Helvetica').fontSize(10).text(subtitle || '', 48, 48);
  doc.font('Helvetica-Bold').fontSize(14).text(title, 48, 28, { align: 'right', width: doc.page.width - 96 });
  doc.fillColor(INK).font('Helvetica');
  doc.y = 100;
}

function pairs(doc, rows) {
  rows.forEach(([k, v]) => {
    const y = doc.y;
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(k, 48, y, { width: 110 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(String(v ?? 'N/A'), 160, y, { width: 380 });
    doc.moveDown(0.3);
  });
}

function table(doc, columns, rows) {
  const left = 48;
  const widths = columns.map(c => c.width);
  let y = doc.y + 6;
  doc.rect(left, y - 4, widths.reduce((a, b) => a + b, 0), 20).fill('#eef3f6');
  doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8);
  let x = left;
  columns.forEach((c, i) => { doc.text(c.label.toUpperCase(), x + 4, y, { width: widths[i] - 8, align: c.align || 'left' }); x += widths[i]; });
  y += 20;
  doc.font('Helvetica').fontSize(9.5).fillColor(INK);
  rows.forEach(row => {
    if (y > doc.page.height - 110) { doc.addPage(); y = 60; }
    x = left;
    let rowH = 16;
    columns.forEach((c, i) => {
      const h = doc.heightOfString(String(row[c.key] ?? ''), { width: widths[i] - 8 });
      rowH = Math.max(rowH, h + 8);
    });
    columns.forEach((c, i) => {
      doc.text(String(row[c.key] ?? ''), x + 4, y, { width: widths[i] - 8, align: c.align || 'left' });
      x += widths[i];
    });
    y += rowH;
    doc.moveTo(left, y - 2).lineTo(left + widths.reduce((a, b) => a + b, 0), y - 2).strokeColor(RULE).lineWidth(0.5).stroke();
  });
  doc.y = y + 4;
  doc.x = left;
}

function footer(doc, text) {
  doc.fontSize(8).fillColor(MUTED).text(text, 48, doc.page.height - 56, { align: 'center', width: doc.page.width - 96 });
}

async function generateBillPDF(billId) {
  const bill = await query(`
    SELECT b.*, p.Full_Name AS Patient_Name, p.Phone AS Patient_Phone, d.Full_Name AS Doctor_Name
    FROM Billing b
    JOIN Patients p ON b.Patient_ID = p.Patient_ID
    LEFT JOIN Patient_Admissions pa ON b.Admission_ID = pa.Admission_ID
    LEFT JOIN Doctors d ON pa.Admitting_Doctor_ID = d.Doctor_ID
    WHERE b.Bill_ID = @bid
  `, { bid: billId });
  const data = bill.recordset[0];
  if (!data) throw new Error('Bill not found');
  const items = (await query(`SELECT * FROM Bill_Items WHERE Bill_ID = @bid ORDER BY Item_ID`, { bid: billId })).recordset;
  const payments = (await query(`SELECT * FROM Payments WHERE Bill_ID = @bid ORDER BY Paid_At`, { bid: billId })).recordset;

  return buildPdfBuffer(doc => {
    header(doc, `${data.Billing_Type} bill`, 'Official invoice');
    pairs(doc, [
      ['Bill number', `#${data.Bill_ID}`],
      ['Billing type', data.Billing_Type],
      ['Patient', `${data.Patient_Name} (ID ${data.Patient_ID})`],
      ['Bill date', day(data.Bill_Date)],
      ['Due date', day(data.Due_Date)],
      ['Doctor', data.Doctor_Name || 'N/A'],
      ['Status', data.Payment_Status],
    ]);
    doc.moveDown(0.6);
    table(doc, [
      { key: 'Category', label: 'Category', width: 80 },
      { key: 'Description', label: 'Description', width: 215 },
      { key: 'Quantity', label: 'Qty', width: 40, align: 'right' },
      { key: 'Unit', label: 'Unit price', width: 80, align: 'right' },
      { key: 'Total', label: 'Amount', width: 80, align: 'right' },
    ], items.map(i => ({ ...i, Unit: money(i.Unit_Price), Total: money(i.Line_Total) })));

    doc.moveDown(0.5);
    const subtotal = Number(data.Total_Amount) + Number(data.Discount || 0) - Number(data.Tax || 0);
    const line = (k, v, bold) => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 10).fillColor(INK)
        .text(k, 330, y, { width: 100 }).text(v, 430, y, { width: 115, align: 'right' });
      doc.moveDown(0.3);
    };
    line('Subtotal', money(subtotal));
    if (Number(data.Discount)) line('Discount', `- ${money(data.Discount)}`);
    if (Number(data.Tax)) line('Tax', money(data.Tax));
    line('Total', money(data.Total_Amount), true);
    line('Paid', money(data.Amount_Paid));
    line('Balance due', money(data.Balance), true);

    if (payments.length) {
      doc.moveDown(1).font('Helvetica-Bold').fontSize(10).fillColor(INK).text('Payments received', 48);
      table(doc, [
        { key: 'When', label: 'Date', width: 120 },
        { key: 'Method', label: 'Method', width: 100 },
        { key: 'By', label: 'Received by', width: 150 },
        { key: 'Amt', label: 'Amount', width: 125, align: 'right' },
      ], payments.map(p => ({ When: day(p.Paid_At), Method: p.Method, By: p.Received_By || '', Amt: money(p.Amount) })));
    }
    footer(doc, `Generated ${new Date().toLocaleString('en-GB')}. This is a computer generated document.`);
  });
}

async function generatePrescriptionPDF(prescriptionId) {
  const rx = await query(`
    SELECT p.*, pt.Full_Name AS Patient_Name, CAST((julianday('now','localtime') - julianday(pt.Date_Of_Birth)) / 365.2425 AS INTEGER) AS Age, pt.Gender, pt.Blood_Group,
           d.Full_Name AS Doctor_Name, d.Specialization, d.License_Number
    FROM Prescriptions p
    JOIN Patients pt ON p.Patient_ID = pt.Patient_ID
    JOIN Doctors d ON p.Doctor_ID = d.Doctor_ID
    WHERE p.Prescription_ID = @id`, { id: prescriptionId });
  const data = rx.recordset[0];
  if (!data) throw new Error('Prescription not found');
  const items = (await query(`
    SELECT pi.*, m.Strength, m.Form FROM Prescription_Items pi
    LEFT JOIN Medicines m ON pi.Medicine_ID = m.Medicine_ID
    WHERE pi.Prescription_ID = @id ORDER BY pi.Item_ID`, { id: prescriptionId })).recordset;

  return buildPdfBuffer(doc => {
    header(doc, `Prescription #${data.Prescription_ID}`, `${data.Doctor_Name}, ${data.Specialization}`);
    pairs(doc, [
      ['Patient', `${data.Patient_Name} (ID ${data.Patient_ID})`],
      ['Age / gender', `${data.Age ?? 'N/A'} / ${data.Gender || 'N/A'}`],
      ['Blood group', data.Blood_Group || 'N/A'],
      ['Issued', day(data.Issue_Date)],
      ['Valid until', day(data.Expiry_Date)],
      ['Status', data.Status],
    ]);
    doc.moveDown(0.6).font('Helvetica-Bold').fontSize(12).fillColor(ACCENT).text('Medicines', 48);
    table(doc, [
      { key: 'Medicine_Name', label: 'Medicine', width: 150 },
      { key: 'Form', label: 'Form', width: 60 },
      { key: 'Dose', label: 'Dose and frequency', width: 130 },
      { key: 'Duration', label: 'Duration', width: 70 },
      { key: 'Quantity', label: 'Qty', width: 35, align: 'right' },
      { key: 'Instructions', label: 'Notes', width: 50 },
    ], items.map(i => ({ ...i, Form: i.Form || '', Dose: [i.Dosage, i.Frequency].filter(Boolean).join(', '), Duration: i.Duration || '', Instructions: i.Instructions || '' })));
    if (data.Notes) doc.moveDown(0.8).font('Helvetica').fontSize(10).fillColor(INK).text(`Doctor's notes: ${data.Notes}`, 48);
    doc.moveDown(2).font('Helvetica').fontSize(9).fillColor(MUTED).text(`${data.Doctor_Name}${data.License_Number ? `  |  Licence ${data.License_Number}` : ''}`, 48);
    footer(doc, 'Valid only with the prescribing doctor\'s licence number. Keep out of reach of children.');
  });
}

async function generatePatientReportPDF(patientId) {
  const patient = await query(`SELECT * FROM Patients WHERE Patient_ID = @pid`, { pid: patientId });
  const admission = await query(`
    SELECT pa.*, d.Name AS Department, r.Room_Number, b.Bed_Number, doc.Full_Name AS Doctor_Name
    FROM Patient_Admissions pa
    JOIN Departments d ON pa.Department_ID = d.Department_ID
    JOIN Rooms r ON pa.Room_ID = r.Room_ID
    JOIN Beds b ON pa.Bed_ID = b.Bed_ID
    JOIN Doctors doc ON pa.Admitting_Doctor_ID = doc.Doctor_ID
    WHERE pa.Patient_ID = @pid
    ORDER BY pa.Admission_Date DESC LIMIT 1
  `, { pid: patientId });
  const meds = await query(`
    SELECT pi.Medicine_Name, pi.Dosage, pi.Frequency, pi.Duration
    FROM Prescription_Items pi JOIN Prescriptions p ON pi.Prescription_ID = p.Prescription_ID
    WHERE p.Patient_ID = @pid AND p.Status = 'Active' ORDER BY p.Issue_Date DESC`, { pid: patientId });

  const p = patient.recordset[0];
  const a = admission.recordset[0];
  if (!p) throw new Error('Patient not found');

  return buildPdfBuffer(doc => {
    header(doc, 'Patient report', 'Confidential medical record');
    pairs(doc, [
      ['Patient', p.Full_Name],
      ['Patient ID', `#${p.Patient_ID}`],
      ['Date of birth', day(p.Date_Of_Birth)],
      ['Gender', p.Gender || 'N/A'],
      ['Blood group', p.Blood_Group || 'N/A'],
      ['Phone', p.Phone || 'N/A'],
    ]);
    doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor(ACCENT).text('Latest admission', 48);
    doc.moveDown(0.3);
    if (a) {
      pairs(doc, [
        ['Admitted', day(a.Admission_Date)],
        ['Department', a.Department],
        ['Room and bed', `Room ${a.Room_Number}, Bed ${a.Bed_Number}`],
        ['Doctor', a.Doctor_Name],
        ['Diagnosis', a.Diagnosis || 'N/A'],
        ['Status', a.Status],
      ]);
    } else {
      doc.font('Helvetica').fontSize(10).fillColor(INK).text('No admissions on record.', 48);
    }
    doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor(ACCENT).text('Active medicines', 48);
    if (meds.recordset.length) {
      table(doc, [
        { key: 'Medicine_Name', label: 'Medicine', width: 190 },
        { key: 'Dosage', label: 'Dose', width: 100 },
        { key: 'Frequency', label: 'Frequency', width: 110 },
        { key: 'Duration', label: 'Duration', width: 95 },
      ], meds.recordset.map(m => ({ ...m, Dosage: m.Dosage || '', Frequency: m.Frequency || '', Duration: m.Duration || '' })));
    } else {
      doc.moveDown(0.3).font('Helvetica').fontSize(10).fillColor(INK).text('No active prescriptions.', 48);
    }
    footer(doc, `Generated ${new Date().toLocaleString('en-GB')}`);
  });
}

module.exports = { generateBillPDF, generatePrescriptionPDF, generatePatientReportPDF };
