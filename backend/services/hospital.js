// services/hospital.js — hospital business logic (the former SQL Server stored procedures).
// Every function takes `q`, a query function: pass `query` for a one-off call or the `q` handed to
// withTransaction() to make several steps succeed or fail together.
const { NOW } = require('../db');
const { httpError } = require('../utils/http');

// Age in whole years, computed from the date of birth (SQLite has no computed "now" columns)
const AGE_SQL = (col = 'Date_Of_Birth') =>
  `CAST((julianday('now','localtime') - julianday(${col})) / 365.2425 AS INTEGER)`;

const DOCTOR_FEE = 500;
const EQUIPMENT_FEE = 200;

// sp_AdmitPatient: pick the nearest free bed in the department/room type and create the admission.
// Triggers then mark equipment (ICU), write the audit row and update room occupancy.
async function admitPatient(q, { patientId, doctorId, departmentId, roomType, admissionType, diagnosis, notes }) {
  const patient = await q('SELECT Is_Active FROM Patients WHERE Patient_ID=@id', { id: patientId });
  if (!patient.recordset.length || !patient.recordset[0].Is_Active) throw httpError(404, 'Patient not found');
  const doctor = await q('SELECT 1 AS ok FROM Doctors WHERE Doctor_ID=@id AND Is_Active=1', { id: doctorId });
  if (!doctor.recordset.length) throw httpError(400, 'Doctor not found', { doctor_id: 'Choose a valid doctor' });
  const already = await q(`SELECT 1 AS ok FROM Patient_Admissions WHERE Patient_ID=@id AND Status='Admitted'`, { id: patientId });
  if (already.recordset.length) throw httpError(409, 'This patient is already admitted.');

  const bed = await q(`
    SELECT b.Bed_ID, b.Room_ID
    FROM Beds b JOIN Rooms r ON b.Room_ID = r.Room_ID
    WHERE r.Department_ID = @dept AND r.Room_Type = @rtype AND r.Is_Operational = 1 AND b.Status = 'Available'
    ORDER BY r.Floor ASC, b.Bed_ID ASC LIMIT 1`, { dept: departmentId, rtype: roomType });
  if (!bed.recordset.length) {
    throw httpError(400, 'NO_BED_AVAILABLE: No available bed found in the requested department/room type.',
      { room_type: 'No free bed of this type in the chosen department' });
  }
  const { Bed_ID, Room_ID } = bed.recordset[0];
  await q(`UPDATE Beds SET Status='Occupied' WHERE Bed_ID=@id`, { id: Bed_ID });
  const ins = await q(`
    INSERT INTO Patient_Admissions (Patient_ID, Admitting_Doctor_ID, Bed_ID, Room_ID, Department_ID, Admission_Type, Diagnosis, Notes)
    VALUES (@pid, @did, @bed, @room, @dept, @atype, @diag, @notes)`,
  { pid: patientId, did: doctorId, bed: Bed_ID, room: Room_ID, dept: departmentId, atype: admissionType, diag: diagnosis, notes: notes || null });
  return ins.insertId;
}

// sp_DischargePatient: the discharge trigger releases equipment and frees the bed.
async function dischargePatient(q, admissionId, notes) {
  const r = await q(`
    UPDATE Patient_Admissions
    SET Status='Discharged', Discharge_Date=${NOW},
        Notes = COALESCE(Notes,'') || COALESCE(' | Discharge: ' || @notes, '')
    WHERE Admission_ID=@id AND Status='Admitted'`, { id: admissionId, notes: notes || null });
  return r.rowsAffected[0] > 0;
}

// sp_GenerateBill: room (rate x days, min 1 day) + flat doctor fee + equipment, with line items.
async function generateBill(q, admissionId, paymentMethod = null) {
  const info = await q(`
    SELECT pa.Patient_ID, r.Daily_Rate,
           MAX(1, CAST(julianday(date(COALESCE(pa.Discharge_Date, ${NOW}))) - julianday(date(pa.Admission_Date)) AS INTEGER)) AS Days
    FROM Patient_Admissions pa JOIN Rooms r ON pa.Room_ID = r.Room_ID
    WHERE pa.Admission_ID=@id`, { id: admissionId });
  const a = info.recordset[0];
  if (!a) throw httpError(404, 'Admission not found');
  const equip = await q('SELECT COUNT(*) AS n FROM Patient_Assignments WHERE Admission_ID=@id', { id: admissionId });
  const equipCount = equip.recordset[0].n;
  const rate = Number(a.Daily_Rate) || 0;

  const bill = await q(`
    INSERT INTO Billing (Patient_ID, Admission_ID, Billing_Type, Due_Date, Room_Charges, Doctor_Charges, Equipment_Charges, Payment_Method)
    VALUES (@pid, @aid, 'Admission', date('now','localtime','+14 day'), @room, @doc, @eq, @method)`,
  { pid: a.Patient_ID, aid: admissionId, room: rate * a.Days, doc: DOCTOR_FEE, eq: equipCount * EQUIPMENT_FEE, method: paymentMethod });
  const billId = bill.insertId;
  const item = (cat, desc, qty, price) => q(
    `INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price) VALUES (@b, @c, @d, @q, @p)`,
    { b: billId, c: cat, d: desc, q: qty, p: price });
  await item('Room', 'Room charges per day', a.Days, rate);
  await item('Doctor', 'Admitting doctor fee', 1, DOCTOR_FEE);
  if (equipCount > 0) await item('Equipment', 'Equipment usage', equipCount, EQUIPMENT_FEE);
  return billId;
}

// sp_GetPatientPortal
async function patientPortal(q, patientId) {
  const patient = await q(`
    SELECT Patient_ID, Full_Name, ${AGE_SQL()} AS Age, Gender, Blood_Group, Phone, Email, Registration_Date
    FROM Patients WHERE Patient_ID=@id`, { id: patientId });
  const admission = await q(`
    SELECT pa.Admission_ID, pa.Admission_Date, pa.Diagnosis, d.Name AS Department, r.Room_Number, b.Bed_Number,
           doc.Full_Name AS Doctor_Name
    FROM Patient_Admissions pa
    JOIN Departments d ON pa.Department_ID = d.Department_ID
    JOIN Rooms r ON pa.Room_ID = r.Room_ID
    JOIN Beds b ON pa.Bed_ID = b.Bed_ID
    JOIN Doctors doc ON pa.Admitting_Doctor_ID = doc.Doctor_ID
    WHERE pa.Patient_ID=@id AND pa.Status='Admitted'`, { id: patientId });
  const prescriptions = await q(`
    SELECT p.Prescription_ID, p.Issue_Date, p.Expiry_Date, doc.Full_Name AS Doctor_Name,
           pi.Medicine_Name, pi.Dosage, pi.Frequency, pi.Duration, pi.Instructions, pi.Quantity
    FROM Prescriptions p
    JOIN Doctors doc ON p.Doctor_ID = doc.Doctor_ID
    JOIN Prescription_Items pi ON p.Prescription_ID = pi.Prescription_ID
    WHERE p.Patient_ID=@id AND p.Status='Active'
    ORDER BY p.Issue_Date DESC`, { id: patientId });
  const history = await q(`
    SELECT mh.History_ID, mh.Visit_Date, mh.Diagnosis, mh.Treatment, mh.Allergies, mh.Chronic_Conditions, mh.Notes,
           doc.Full_Name AS Doctor_Name
    FROM Medical_History mh JOIN Doctors doc ON mh.Doctor_ID = doc.Doctor_ID
    WHERE mh.Patient_ID=@id ORDER BY mh.Visit_Date DESC`, { id: patientId });
  const billing = await q(`
    SELECT Bill_ID, Billing_Type, Bill_Date, Total_Amount, Amount_Paid, Balance, Payment_Status
    FROM Billing WHERE Patient_ID=@id ORDER BY Bill_Date DESC`, { id: patientId });
  return {
    patient: patient.recordset[0],
    current_admission: admission.recordset[0],
    prescriptions: prescriptions.recordset,
    medical_history: history.recordset,
    billing: billing.recordset,
  };
}

// sp_GetCompletePatientProfile
async function patientProfile(q, patientId) {
  const patient = await q(`
    SELECT Patient_ID, Full_Name, Date_Of_Birth, ${AGE_SQL()} AS Age, Gender, Blood_Group, Phone, Email, Address,
           Emergency_Contact_Name, Emergency_Contact_Phone, Registration_Date
    FROM Patients WHERE Patient_ID=@id`, { id: patientId });
  const admission = await q(`
    SELECT a.Admission_ID, a.Admission_Date, a.Discharge_Date, a.Status, a.Diagnosis, a.Notes,
           d.Full_Name AS Doctor_Name, dept.Name AS Department, r.Room_Number, b.Bed_Number, b.Bed_Type
    FROM Patient_Admissions a
    LEFT JOIN Doctors d ON a.Admitting_Doctor_ID = d.Doctor_ID
    LEFT JOIN Departments dept ON a.Department_ID = dept.Department_ID
    LEFT JOIN Beds b ON a.Bed_ID = b.Bed_ID
    LEFT JOIN Rooms r ON b.Room_ID = r.Room_ID
    WHERE a.Patient_ID=@id AND a.Status='Admitted'
    ORDER BY a.Admission_Date DESC LIMIT 1`, { id: patientId });
  const prescriptions = await q(`
    SELECT p.Prescription_ID, p.Issue_Date, p.Expiry_Date, p.Status, d.Full_Name AS Doctor_Name
    FROM Prescriptions p JOIN Doctors d ON p.Doctor_ID = d.Doctor_ID
    WHERE p.Patient_ID=@id AND p.Status='Active' ORDER BY p.Issue_Date DESC`, { id: patientId });
  const items = await q(`
    SELECT pi.Prescription_ID, pi.Medicine_Name, m.Strength, m.Form, pi.Dosage, pi.Frequency, pi.Duration,
           pi.Instructions, pi.Quantity, pi.Unit_Price, pi.Line_Total
    FROM Prescription_Items pi LEFT JOIN Medicines m ON pi.Medicine_ID = m.Medicine_ID
    WHERE pi.Prescription_ID IN (SELECT Prescription_ID FROM Prescriptions WHERE Patient_ID=@id AND Status='Active')
    ORDER BY pi.Prescription_ID`, { id: patientId });
  const history = await q(`
    SELECT mh.History_ID, mh.Visit_Date, mh.Diagnosis, mh.Treatment, mh.Allergies, mh.Chronic_Conditions, mh.Notes,
           doc.Full_Name AS Doctor_Name
    FROM Medical_History mh JOIN Doctors doc ON mh.Doctor_ID = doc.Doctor_ID
    WHERE mh.Patient_ID=@id ORDER BY mh.Visit_Date DESC LIMIT 5`, { id: patientId });
  const billing = await q(`
    SELECT Bill_ID, Billing_Type, Bill_Date, Total_Amount, Amount_Paid, Balance, Payment_Status, Payment_Method
    FROM Billing WHERE Patient_ID=@id ORDER BY Bill_Date DESC`, { id: patientId });
  return {
    patient: patient.recordset[0] || null,
    current_admission: admission.recordset[0] || null,
    active_prescriptions: prescriptions.recordset,
    prescription_items: items.recordset,
    recent_medical_history: history.recordset,
    lab_reports: [],
    billing: billing.recordset,
  };
}

module.exports = { AGE_SQL, admitPatient, dischargePatient, generateBill, patientPortal, patientProfile };
