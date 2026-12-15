-- ============================================================
-- MEDICORE HMS - SQLITE SCHEMA
-- Runs on the SQLite engine built into Node.js (node:sqlite).
-- Dates are stored as TEXT: dates 'YYYY-MM-DD', times 'HH:MM:SS',
-- date-times 'YYYY-MM-DDTHH:MM:SS' (local time). Booleans are 0/1.
-- ============================================================
PRAGMA foreign_keys = ON;

CREATE TABLE Departments (
    Department_ID   INTEGER PRIMARY KEY AUTOINCREMENT,
    Name            TEXT NOT NULL,
    Floor           INTEGER,
    Head_Doctor_ID  INTEGER NULL REFERENCES Doctors(Doctor_ID),
    Description     TEXT,
    Created_At      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE Doctors (
    Doctor_ID       INTEGER PRIMARY KEY AUTOINCREMENT,
    Full_Name       TEXT NOT NULL,
    Specialization  TEXT NOT NULL,
    Department_ID   INTEGER NOT NULL REFERENCES Departments(Department_ID),
    Phone           TEXT,
    Email           TEXT,
    License_Number  TEXT UNIQUE,
    Password_Hash   TEXT,
    Is_Available    INTEGER DEFAULT 1,
    Is_Active       INTEGER DEFAULT 1,
    Joining_Date    TEXT DEFAULT (date('now','localtime')),
    Profile_Image   TEXT
);

-- Patient IDs start at 1000 (see the sqlite_sequence seed below)
CREATE TABLE Patients (
    Patient_ID      INTEGER PRIMARY KEY AUTOINCREMENT,
    Full_Name       TEXT NOT NULL,
    Date_Of_Birth   TEXT NOT NULL,
    Gender          TEXT CHECK (Gender IN ('Male','Female','Other')),
    Blood_Group     TEXT CHECK (Blood_Group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
    Phone           TEXT NOT NULL,
    Email           TEXT,
    Address         TEXT,
    Emergency_Contact_Name  TEXT,
    Emergency_Contact_Phone TEXT,
    Registration_Date TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Portal_PIN      TEXT NULL,
    Portal_PIN_Hash TEXT NULL,
    Is_Active       INTEGER DEFAULT 1
);
INSERT INTO sqlite_sequence (name, seq) VALUES ('Patients', 999);

CREATE TABLE Rooms (
    Room_ID         INTEGER PRIMARY KEY AUTOINCREMENT,
    Room_Number     TEXT NOT NULL UNIQUE,
    Room_Type       TEXT NOT NULL CHECK (Room_Type IN ('General','ICU','Emergency','Private','Semi-Private','Operation','Recovery')),
    Department_ID   INTEGER NOT NULL REFERENCES Departments(Department_ID),
    Floor           INTEGER,
    Total_Beds      INTEGER NOT NULL,
    Occupied_Beds   INTEGER DEFAULT 0,
    Is_Operational  INTEGER DEFAULT 1,
    Daily_Rate      REAL DEFAULT 0,
    CHECK (Occupied_Beds <= Total_Beds)
);

CREATE TABLE Beds (
    Bed_ID          INTEGER PRIMARY KEY AUTOINCREMENT,
    Bed_Number      TEXT NOT NULL,
    Room_ID         INTEGER NOT NULL REFERENCES Rooms(Room_ID),
    Bed_Type        TEXT CHECK (Bed_Type IN ('Standard','ICU','Pediatric','Bariatric','Electric')),
    Status          TEXT DEFAULT 'Available' CHECK (Status IN ('Available','Occupied','Maintenance','Reserved')),
    Last_Sanitized  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    UNIQUE (Bed_Number, Room_ID)
);

CREATE TABLE Equipment (
    Equipment_ID    INTEGER PRIMARY KEY AUTOINCREMENT,
    Name            TEXT NOT NULL,
    Equipment_Type  TEXT NOT NULL,
    Serial_Number   TEXT UNIQUE,
    Department_ID   INTEGER REFERENCES Departments(Department_ID),
    Status          TEXT DEFAULT 'Available' CHECK (Status IN ('Available','In-Use','Maintenance','Retired')),
    Purchase_Date   TEXT,
    Last_Serviced   TEXT,
    Notes           TEXT
);

CREATE TABLE Resources (
    Resource_ID     INTEGER PRIMARY KEY AUTOINCREMENT,
    Resource_Type   TEXT NOT NULL CHECK (Resource_Type IN ('Bed','Equipment','Room')),
    Reference_ID    INTEGER NOT NULL,
    Department_ID   INTEGER REFERENCES Departments(Department_ID),
    Status          TEXT DEFAULT 'Available',
    Label           TEXT
);

CREATE TABLE Patient_Admissions (
    Admission_ID        INTEGER PRIMARY KEY AUTOINCREMENT,
    Patient_ID          INTEGER NOT NULL REFERENCES Patients(Patient_ID),
    Admitting_Doctor_ID INTEGER NOT NULL REFERENCES Doctors(Doctor_ID),
    Bed_ID              INTEGER NOT NULL REFERENCES Beds(Bed_ID),
    Room_ID             INTEGER NOT NULL REFERENCES Rooms(Room_ID),
    Department_ID       INTEGER NOT NULL REFERENCES Departments(Department_ID),
    Admission_Date      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Discharge_Date      TEXT NULL,
    Status              TEXT DEFAULT 'Admitted' CHECK (Status IN ('Admitted','Discharged','Transferred','Deceased')),
    Admission_Type      TEXT CHECK (Admission_Type IN ('Emergency','Elective','Transfer')),
    Diagnosis           TEXT,
    Notes               TEXT
);

CREATE TABLE Patient_Assignments (
    Assignment_ID   INTEGER PRIMARY KEY AUTOINCREMENT,
    Admission_ID    INTEGER NOT NULL REFERENCES Patient_Admissions(Admission_ID),
    Equipment_ID    INTEGER NOT NULL REFERENCES Equipment(Equipment_ID),
    Assigned_At     TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Released_At     TEXT NULL,
    Assigned_By     INTEGER REFERENCES Doctors(Doctor_ID),
    Notes           TEXT
);

CREATE TABLE Doctor_Availability (
    Availability_ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Doctor_ID       INTEGER NOT NULL REFERENCES Doctors(Doctor_ID),
    Day_Of_Week     TEXT CHECK (Day_Of_Week IN ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')),
    Start_Time      TEXT NOT NULL,
    End_Time        TEXT NOT NULL,
    Is_Active       INTEGER DEFAULT 1
);

CREATE TABLE Appointments (
    Appointment_ID  INTEGER PRIMARY KEY AUTOINCREMENT,
    Patient_ID      INTEGER NOT NULL REFERENCES Patients(Patient_ID),
    Doctor_ID       INTEGER NOT NULL REFERENCES Doctors(Doctor_ID),
    Room_ID         INTEGER NULL REFERENCES Rooms(Room_ID),
    Appointment_Date TEXT NOT NULL,
    Start_Time      TEXT NOT NULL,
    End_Time        TEXT NOT NULL,
    Status          TEXT DEFAULT 'Scheduled' CHECK (Status IN ('Scheduled','Confirmed','Completed','Cancelled','No-Show')),
    Type            TEXT CHECK (Type IN ('Consultation','Follow-Up','Emergency','Procedure')),
    Reason          TEXT,
    Notes           TEXT,
    Created_At      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE Medicines (
    Medicine_ID     INTEGER PRIMARY KEY AUTOINCREMENT,
    Name            TEXT NOT NULL,
    Generic_Name    TEXT,
    Form            TEXT NOT NULL DEFAULT 'Tablet' CHECK (Form IN ('Tablet','Capsule','Syrup','Injection','Drops','Cream','Inhaler','Other')),
    Strength        TEXT,
    Unit_Price      REAL NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Is_Active       INTEGER NOT NULL DEFAULT 1,
    UNIQUE (Name, Strength, Form)
);

CREATE TABLE Prescriptions (
    Prescription_ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Patient_ID      INTEGER NOT NULL REFERENCES Patients(Patient_ID),
    Doctor_ID       INTEGER NOT NULL REFERENCES Doctors(Doctor_ID),
    Appointment_ID  INTEGER NULL REFERENCES Appointments(Appointment_ID),
    Admission_ID    INTEGER NULL REFERENCES Patient_Admissions(Admission_ID),
    Issue_Date      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Expiry_Date     TEXT,
    Status          TEXT DEFAULT 'Active' CHECK (Status IN ('Active','Completed','Cancelled')),
    Notes           TEXT
);

CREATE TABLE Prescription_Items (
    Item_ID         INTEGER PRIMARY KEY AUTOINCREMENT,
    Prescription_ID INTEGER NOT NULL REFERENCES Prescriptions(Prescription_ID) ON DELETE CASCADE,
    Medicine_ID     INTEGER NULL REFERENCES Medicines(Medicine_ID),
    Medicine_Name   TEXT NOT NULL,
    Dosage          TEXT,
    Frequency       TEXT,
    Duration        TEXT,
    Instructions    TEXT,
    Quantity        INTEGER NOT NULL DEFAULT 1 CHECK (Quantity > 0),
    Unit_Price      REAL NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Line_Total      REAL GENERATED ALWAYS AS (Quantity * Unit_Price) STORED
);

CREATE TABLE Medical_History (
    History_ID      INTEGER PRIMARY KEY AUTOINCREMENT,
    Patient_ID      INTEGER NOT NULL REFERENCES Patients(Patient_ID),
    Doctor_ID       INTEGER NOT NULL REFERENCES Doctors(Doctor_ID),
    Visit_Date      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Diagnosis       TEXT,
    Treatment       TEXT,
    Allergies       TEXT,
    Chronic_Conditions TEXT,
    Surgeries       TEXT,
    Notes           TEXT
);

CREATE TABLE Billing (
    Bill_ID             INTEGER PRIMARY KEY AUTOINCREMENT,
    Patient_ID          INTEGER NOT NULL REFERENCES Patients(Patient_ID),
    Admission_ID        INTEGER NULL REFERENCES Patient_Admissions(Admission_ID),
    Appointment_ID      INTEGER NULL REFERENCES Appointments(Appointment_ID),
    Billing_Type        TEXT NOT NULL DEFAULT 'Admission'
                        CHECK (Billing_Type IN ('Consultation','Admission','Pharmacy','Lab','Procedure','Emergency')),
    Prescription_ID     INTEGER NULL REFERENCES Prescriptions(Prescription_ID),
    Bill_Date           TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Due_Date            TEXT,
    Room_Charges        REAL DEFAULT 0,
    Doctor_Charges      REAL DEFAULT 0,
    Equipment_Charges   REAL DEFAULT 0,
    Medicine_Charges    REAL DEFAULT 0,
    Lab_Charges         REAL DEFAULT 0,
    Other_Charges       REAL DEFAULT 0,
    Discount            REAL DEFAULT 0,
    Tax                 REAL DEFAULT 0,
    Total_Amount        REAL GENERATED ALWAYS AS (Room_Charges + Doctor_Charges + Equipment_Charges + Medicine_Charges + Lab_Charges + Other_Charges - Discount + Tax) STORED,
    Amount_Paid         REAL DEFAULT 0,
    Balance             REAL GENERATED ALWAYS AS (Room_Charges + Doctor_Charges + Equipment_Charges + Medicine_Charges + Lab_Charges + Other_Charges - Discount + Tax - Amount_Paid) STORED,
    Payment_Method      TEXT CHECK (Payment_Method IS NULL OR Payment_Method IN ('Cash','Card','Insurance','Online')),
    Payment_Status      TEXT DEFAULT 'Pending' CHECK (Payment_Status IN ('Pending','Partial','Paid','Overdue','Waived')),
    Notes               TEXT
);

CREATE TABLE Bill_Items (
    Item_ID         INTEGER PRIMARY KEY AUTOINCREMENT,
    Bill_ID         INTEGER NOT NULL REFERENCES Billing(Bill_ID) ON DELETE CASCADE,
    Category        TEXT NOT NULL CHECK (Category IN ('Room','Doctor','Equipment','Medicine','Lab','Procedure','Other')),
    Description     TEXT NOT NULL,
    Quantity        INTEGER NOT NULL DEFAULT 1 CHECK (Quantity > 0),
    Unit_Price      REAL NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Line_Total      REAL GENERATED ALWAYS AS (Quantity * Unit_Price) STORED
);

CREATE TABLE Payments (
    Payment_ID      INTEGER PRIMARY KEY AUTOINCREMENT,
    Bill_ID         INTEGER NOT NULL REFERENCES Billing(Bill_ID),
    Amount          REAL NOT NULL CHECK (Amount > 0),
    Method          TEXT NOT NULL CHECK (Method IN ('Cash','Card','Insurance','Online')),
    Paid_At         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Received_By     TEXT
);

CREATE TABLE Admin_Users (
    Admin_ID        INTEGER PRIMARY KEY AUTOINCREMENT,
    Username        TEXT NOT NULL UNIQUE,
    Password_Hash   TEXT NOT NULL,
    Full_Name       TEXT,
    Role            TEXT CHECK (Role IN ('Super Admin','Admin','Receptionist','Finance')),
    Email           TEXT,
    Is_Active       INTEGER DEFAULT 1,
    Last_Login      TEXT,
    Created_At      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE Audit_Log (
    Log_ID          INTEGER PRIMARY KEY AUTOINCREMENT,
    Table_Name      TEXT,
    Action          TEXT,
    Record_ID       INTEGER,
    Changed_By      TEXT,
    Changed_At      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime')),
    Details         TEXT
);

-- Messages sent through the public contact form
CREATE TABLE Contact_Messages (
    Message_ID      INTEGER PRIMARY KEY AUTOINCREMENT,
    Name            TEXT NOT NULL,
    Email           TEXT NOT NULL,
    Phone           TEXT,
    Subject         TEXT NOT NULL,
    Message         TEXT NOT NULL,
    Status          TEXT NOT NULL DEFAULT 'New' CHECK (Status IN ('New','Read','Replied','Archived')),
    Created_At      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

-- ============================================================
-- TRIGGERS
-- ============================================================

-- 1) Keep Rooms.Occupied_Beds in step with Beds.Status
CREATE TRIGGER trg_UpdateRoomOccupancy
AFTER UPDATE OF Status ON Beds
BEGIN
    UPDATE Rooms
    SET Occupied_Beds = (SELECT COUNT(*) FROM Beds WHERE Room_ID = NEW.Room_ID AND Status = 'Occupied')
    WHERE Room_ID = NEW.Room_ID;
END;

-- 2) ICU admission: auto-assign an available O2 concentrator from the same department
CREATE TRIGGER trg_AutoAssignICUEquipment
AFTER INSERT ON Patient_Admissions
WHEN (SELECT Room_Type FROM Rooms WHERE Room_ID = NEW.Room_ID) = 'ICU'
 AND EXISTS (SELECT 1 FROM Equipment WHERE Equipment_Type = 'O2 Concentrator'
             AND Department_ID = NEW.Department_ID AND Status = 'Available')
BEGIN
    INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Notes)
    SELECT NEW.Admission_ID, Equipment_ID, 'Auto-assigned ICU O2 Concentrator'
    FROM Equipment
    WHERE Equipment_Type = 'O2 Concentrator' AND Department_ID = NEW.Department_ID AND Status = 'Available'
    ORDER BY Equipment_ID LIMIT 1;

    UPDATE Equipment SET Status = 'In-Use'
    WHERE Equipment_ID = (SELECT Equipment_ID FROM Patient_Assignments
                          WHERE Admission_ID = NEW.Admission_ID ORDER BY Assignment_ID DESC LIMIT 1);
END;

-- 3) Prevent a doctor (or consulting room) being double-booked
CREATE TRIGGER trg_PreventDoubleBooking
BEFORE INSERT ON Appointments
BEGIN
    SELECT RAISE(ABORT, 'BOOKING_CONFLICT: Doctor already has an appointment in this time slot.')
    WHERE EXISTS (
        SELECT 1 FROM Appointments
        WHERE Doctor_ID = NEW.Doctor_ID AND Appointment_Date = NEW.Appointment_Date
          AND Status NOT IN ('Cancelled','No-Show')
          AND Start_Time < NEW.End_Time AND End_Time > NEW.Start_Time);

    SELECT RAISE(ABORT, 'ROOM_CONFLICT: Room is already booked for this time slot.')
    WHERE NEW.Room_ID IS NOT NULL AND EXISTS (
        SELECT 1 FROM Appointments
        WHERE Room_ID = NEW.Room_ID AND Appointment_Date = NEW.Appointment_Date
          AND Status NOT IN ('Cancelled','No-Show')
          AND Start_Time < NEW.End_Time AND End_Time > NEW.Start_Time);
END;

-- 4) Audit trail for admissions
CREATE TRIGGER trg_AuditAdmissionsInsert
AFTER INSERT ON Patient_Admissions
BEGIN
    INSERT INTO Audit_Log (Table_Name, Action, Record_ID, Details)
    VALUES ('Patient_Admissions', 'INSERT', NEW.Admission_ID,
            'Patient_ID:' || NEW.Patient_ID || ' | Status:' || NEW.Status || ' | Bed_ID:' || NEW.Bed_ID);
END;

CREATE TRIGGER trg_AuditAdmissionsUpdate
AFTER UPDATE ON Patient_Admissions
BEGIN
    INSERT INTO Audit_Log (Table_Name, Action, Record_ID, Details)
    VALUES ('Patient_Admissions', 'UPDATE', NEW.Admission_ID,
            'Patient_ID:' || NEW.Patient_ID || ' | Status:' || NEW.Status || ' | Bed_ID:' || NEW.Bed_ID);
END;

-- 5) Discharge: release equipment, close assignments, free the bed
CREATE TRIGGER trg_ReleaseEquipmentOnDischarge
AFTER UPDATE OF Status ON Patient_Admissions
WHEN NEW.Status = 'Discharged'
BEGIN
    UPDATE Equipment SET Status = 'Available'
    WHERE Equipment_ID IN (SELECT Equipment_ID FROM Patient_Assignments
                           WHERE Admission_ID = NEW.Admission_ID AND Released_At IS NULL);
    UPDATE Patient_Assignments SET Released_At = strftime('%Y-%m-%dT%H:%M:%S','now','localtime')
    WHERE Admission_ID = NEW.Admission_ID AND Released_At IS NULL;
    UPDATE Beds SET Status = 'Available' WHERE Bed_ID = NEW.Bed_ID;
END;

-- ============================================================
-- VIEWS
-- ============================================================
CREATE VIEW vw_CurrentAdmissions AS
SELECT pa.Admission_ID, p.Patient_ID, p.Full_Name AS Patient_Name, p.Blood_Group,
       d.Name AS Department, r.Room_Number, r.Room_Type, b.Bed_Number,
       doc.Full_Name AS Doctor_Name, pa.Admission_Date, pa.Admission_Type, pa.Diagnosis, pa.Status
FROM Patient_Admissions pa
JOIN Patients p ON pa.Patient_ID = p.Patient_ID
JOIN Departments d ON pa.Department_ID = d.Department_ID
JOIN Rooms r ON pa.Room_ID = r.Room_ID
JOIN Beds b ON pa.Bed_ID = b.Bed_ID
JOIN Doctors doc ON pa.Admitting_Doctor_ID = doc.Doctor_ID
WHERE pa.Status = 'Admitted';

CREATE VIEW vw_AvailableBeds AS
SELECT b.Bed_ID, b.Bed_Number, r.Room_Number, r.Room_Type, d.Name AS Department, r.Floor
FROM Beds b
JOIN Rooms r ON b.Room_ID = r.Room_ID
JOIN Departments d ON r.Department_ID = d.Department_ID
WHERE b.Status = 'Available' AND r.Is_Operational = 1;

CREATE VIEW vw_TodayAppointments AS
SELECT a.Appointment_ID, p.Full_Name AS Patient_Name, d.Full_Name AS Doctor_Name, d.Specialization,
       a.Start_Time, a.End_Time, a.Type, a.Status, a.Reason
FROM Appointments a
JOIN Patients p ON a.Patient_ID = p.Patient_ID
JOIN Doctors d ON a.Doctor_ID = d.Doctor_ID
WHERE a.Appointment_Date = date('now','localtime');

-- ============================================================
-- REFERENCE DATA (demo accounts, patients, rooms... come from `npm run seed`)
-- ============================================================

-- Medicine catalogue (sample data; prices in PKR)
INSERT INTO Medicines (Name, Generic_Name, Form, Strength, Unit_Price) VALUES
('Panadol','Paracetamol','Tablet','500 mg',4),
('Calpol','Paracetamol','Syrup','120 mg/5 ml',180),
('Brufen','Ibuprofen','Tablet','400 mg',8),
('Voltaren','Diclofenac','Tablet','50 mg',12),
('Ponstan','Mefenamic acid','Capsule','500 mg',9),
('Disprin','Aspirin','Tablet','300 mg',3),
('Ascard','Aspirin','Tablet','75 mg',4),
('Augmentin','Amoxicillin + Clavulanate','Tablet','625 mg',95),
('Amoxil','Amoxicillin','Capsule','500 mg',22),
('Zithromax','Azithromycin','Tablet','500 mg',160),
('Ciproxin','Ciprofloxacin','Tablet','500 mg',45),
('Flagyl','Metronidazole','Tablet','400 mg',8),
('Klaricid','Clarithromycin','Tablet','500 mg',120),
('Rocephin','Ceftriaxone','Injection','1 g',210),
('Cefspan','Cefixime','Capsule','400 mg',110),
('Bactrim','Cotrimoxazole','Tablet','480 mg',9),
('Glucophage','Metformin','Tablet','500 mg',7),
('Diamicron','Gliclazide','Tablet','80 mg',18),
('Januvia','Sitagliptin','Tablet','100 mg',190),
('Lantus','Insulin glargine','Injection','100 IU/ml',1650),
('Lipitor','Atorvastatin','Tablet','20 mg',55),
('Crestor','Rosuvastatin','Tablet','10 mg',65),
('Norvasc','Amlodipine','Tablet','5 mg',14),
('Concor','Bisoprolol','Tablet','5 mg',20),
('Tenormin','Atenolol','Tablet','50 mg',11),
('Zestril','Lisinopril','Tablet','10 mg',16),
('Cozaar','Losartan','Tablet','50 mg',30),
('Lasix','Furosemide','Tablet','40 mg',6),
('Aldactone','Spironolactone','Tablet','25 mg',15),
('Plavix','Clopidogrel','Tablet','75 mg',48),
('Xarelto','Rivaroxaban','Tablet','20 mg',380),
('Nexium','Esomeprazole','Capsule','40 mg',52),
('Risek','Omeprazole','Capsule','20 mg',18),
('Motilium','Domperidone','Tablet','10 mg',9),
('Zantac','Ranitidine','Tablet','150 mg',7),
('Gaviscon','Alginate + Antacid','Syrup','150 ml',320),
('Imodium','Loperamide','Capsule','2 mg',14),
('ORS','Oral rehydration salts','Other','1 sachet',25),
('Ventolin','Salbutamol','Inhaler','100 mcg',420),
('Seretide','Fluticasone + Salmeterol','Inhaler','250 mcg',2900),
('Singulair','Montelukast','Tablet','10 mg',42),
('Zyrtec','Cetirizine','Tablet','10 mg',10),
('Clarityn','Loratadine','Tablet','10 mg',13),
('Benadryl','Diphenhydramine','Syrup','100 ml',190),
('Mucosolvan','Ambroxol','Syrup','100 ml',210),
('Prednisolone','Prednisolone','Tablet','5 mg',5),
('Decadron','Dexamethasone','Injection','4 mg/ml',60),
('Solu-Medrol','Methylprednisolone','Injection','125 mg',540),
('Neurobion','Vitamin B complex','Tablet','B1 B6 B12',18),
('Calcium-D','Calcium + Vitamin D3','Tablet','500 mg',12),
('Ferrous Fumarate','Iron','Capsule','150 mg',6),
('Folic Acid','Folic acid','Tablet','5 mg',2),
('Tegretol','Carbamazepine','Tablet','200 mg',14),
('Epival','Sodium valproate','Tablet','500 mg',30),
('Keppra','Levetiracetam','Tablet','500 mg',65),
('Xanax','Alprazolam','Tablet','0.5 mg',10),
('Lexotanil','Bromazepam','Tablet','3 mg',9),
('Tramal','Tramadol','Capsule','50 mg',25),
('Morphine','Morphine sulfate','Injection','10 mg/ml',150),
('Heparin','Heparin sodium','Injection','5000 IU',260),
('Normal Saline','Sodium chloride 0.9%','Injection','500 ml',150),
('Ringer''s Lactate','Lactated Ringer''s','Injection','500 ml',170),
('Tobradex','Tobramycin + Dexamethasone','Drops','5 ml',350),
('Fucidin','Fusidic acid','Cream','2%',240),
('Betnovate','Betamethasone','Cream','0.1%',120),
('Dettol Antiseptic','Chloroxylenol','Other','100 ml',150);
