-- ============================================================
-- HOSPITAL MANAGEMENT SYSTEM - SQL SERVER SCHEMA
-- "Smart Resource Edition"
-- ============================================================

USE master;
GO

IF EXISTS (SELECT name FROM sys.databases WHERE name = 'HospitalDB')
    DROP DATABASE HospitalDB;
GO

CREATE DATABASE HospitalDB;
GO

USE HospitalDB;
GO

-- ============================================================
-- TABLE: Departments
-- ============================================================
CREATE TABLE Departments (
    Department_ID   INT IDENTITY(1,1) PRIMARY KEY,
    Name            NVARCHAR(100) NOT NULL,
    Floor           INT,
    Head_Doctor_ID  INT NULL,  -- FK added after Doctors table
    Description     NVARCHAR(500),
    Created_At      DATETIME DEFAULT GETDATE()
);
GO

-- ============================================================
-- TABLE: Doctors
-- ============================================================
CREATE TABLE Doctors (
    Doctor_ID       INT IDENTITY(1,1) PRIMARY KEY,
    Full_Name       NVARCHAR(150) NOT NULL,
    Specialization  NVARCHAR(100) NOT NULL,
    Department_ID   INT NOT NULL,
    Phone           NVARCHAR(20),
    Email           NVARCHAR(150),
    License_Number  NVARCHAR(50) UNIQUE,
    Password_Hash   NVARCHAR(255),
    Is_Available    BIT DEFAULT 1,
    Is_Active       BIT DEFAULT 1,
    Joining_Date    DATE DEFAULT GETDATE(),
    Profile_Image   NVARCHAR(500),
    FOREIGN KEY (Department_ID) REFERENCES Departments(Department_ID)
);
GO

-- Add FK back to Departments for Head_Doctor_ID
ALTER TABLE Departments
ADD CONSTRAINT FK_Dept_HeadDoctor FOREIGN KEY (Head_Doctor_ID) REFERENCES Doctors(Doctor_ID);
GO

-- ============================================================
-- TABLE: Patients
-- ============================================================
CREATE TABLE Patients (
    Patient_ID      INT IDENTITY(1000,1) PRIMARY KEY,
    Full_Name       NVARCHAR(150) NOT NULL,
    Date_Of_Birth   DATE NOT NULL,
    Age             AS DATEDIFF(YEAR, Date_Of_Birth, GETDATE()),
    Gender          NVARCHAR(10) CHECK (Gender IN ('Male','Female','Other')),
    Blood_Group     NVARCHAR(5) CHECK (Blood_Group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
    Phone           NVARCHAR(20) NOT NULL,
    Email           NVARCHAR(150),
    Address         NVARCHAR(500),
    Emergency_Contact_Name  NVARCHAR(150),
    Emergency_Contact_Phone NVARCHAR(20),
    Registration_Date DATETIME DEFAULT GETDATE(),
    Portal_PIN      NVARCHAR(10) NULL,            -- legacy plaintext PIN (migrated to hash on first login)
    Portal_PIN_Hash NVARCHAR(100) NULL,           -- bcrypt hash of the portal PIN
    Is_Active       BIT DEFAULT 1
);
GO

-- ============================================================
-- TABLE: Rooms
-- ============================================================
CREATE TABLE Rooms (
    Room_ID         INT IDENTITY(1,1) PRIMARY KEY,
    Room_Number     NVARCHAR(10) NOT NULL UNIQUE,
    Room_Type       NVARCHAR(50) NOT NULL CHECK (Room_Type IN ('General','ICU','Emergency','Private','Semi-Private','Operation','Recovery')),
    Department_ID   INT NOT NULL,
    Floor           INT,
    Total_Beds      INT NOT NULL,
    Occupied_Beds   INT DEFAULT 0,
    Is_Operational  BIT DEFAULT 1,
    Daily_Rate      DECIMAL(10,2) DEFAULT 0.00,
    FOREIGN KEY (Department_ID) REFERENCES Departments(Department_ID),
    CONSTRAINT CHK_Beds CHECK (Occupied_Beds <= Total_Beds)
);
GO

-- ============================================================
-- TABLE: Beds
-- ============================================================
CREATE TABLE Beds (
    Bed_ID          INT IDENTITY(1,1) PRIMARY KEY,
    Bed_Number      NVARCHAR(20) NOT NULL,
    Room_ID         INT NOT NULL,
    Bed_Type        NVARCHAR(50) CHECK (Bed_Type IN ('Standard','ICU','Pediatric','Bariatric','Electric')),
    Status          NVARCHAR(20) DEFAULT 'Available' CHECK (Status IN ('Available','Occupied','Maintenance','Reserved')),
    Last_Sanitized  DATETIME DEFAULT GETDATE(),
    FOREIGN KEY (Room_ID) REFERENCES Rooms(Room_ID),
    UNIQUE (Bed_Number, Room_ID)
);
GO

-- ============================================================
-- TABLE: Equipment
-- ============================================================
CREATE TABLE Equipment (
    Equipment_ID    INT IDENTITY(1,1) PRIMARY KEY,
    Name            NVARCHAR(100) NOT NULL,
    Equipment_Type  NVARCHAR(100) NOT NULL,  -- e.g. 'Ventilator', 'O2 Concentrator', 'ECG Monitor'
    Serial_Number   NVARCHAR(100) UNIQUE,
    Department_ID   INT,
    Status          NVARCHAR(20) DEFAULT 'Available' CHECK (Status IN ('Available','In-Use','Maintenance','Retired')),
    Purchase_Date   DATE,
    Last_Serviced   DATE,
    Notes           NVARCHAR(500),
    FOREIGN KEY (Department_ID) REFERENCES Departments(Department_ID)
);
GO

-- ============================================================
-- TABLE: Resources (unified view-table linking rooms+beds+equipment)
-- ============================================================
CREATE TABLE Resources (
    Resource_ID     INT IDENTITY(1,1) PRIMARY KEY,
    Resource_Type   NVARCHAR(20) NOT NULL CHECK (Resource_Type IN ('Bed','Equipment','Room')),
    Reference_ID    INT NOT NULL,   -- FK to Beds, Equipment, or Rooms depending on type
    Department_ID   INT,
    Status          NVARCHAR(20) DEFAULT 'Available',
    Label           NVARCHAR(150),  -- Human-readable label e.g. "ICU Bed 10", "Ventilator A"
    FOREIGN KEY (Department_ID) REFERENCES Departments(Department_ID)
);
GO

-- ============================================================
-- TABLE: Patient_Admissions
-- ============================================================
CREATE TABLE Patient_Admissions (
    Admission_ID        INT IDENTITY(1,1) PRIMARY KEY,
    Patient_ID          INT NOT NULL,
    Admitting_Doctor_ID INT NOT NULL,
    Bed_ID              INT NOT NULL,
    Room_ID             INT NOT NULL,
    Department_ID       INT NOT NULL,
    Admission_Date      DATETIME DEFAULT GETDATE(),
    Discharge_Date      DATETIME NULL,
    Status              NVARCHAR(20) DEFAULT 'Admitted' CHECK (Status IN ('Admitted','Discharged','Transferred','Deceased')),
    Admission_Type      NVARCHAR(30) CHECK (Admission_Type IN ('Emergency','Elective','Transfer')),
    Diagnosis           NVARCHAR(1000),
    Notes               NVARCHAR(2000),
    FOREIGN KEY (Patient_ID) REFERENCES Patients(Patient_ID),
    FOREIGN KEY (Admitting_Doctor_ID) REFERENCES Doctors(Doctor_ID),
    FOREIGN KEY (Bed_ID) REFERENCES Beds(Bed_ID),
    FOREIGN KEY (Room_ID) REFERENCES Rooms(Room_ID),
    FOREIGN KEY (Department_ID) REFERENCES Departments(Department_ID)
);
GO

-- ============================================================
-- TABLE: Patient_Assignments (Equipment assigned to admissions)
-- ============================================================
CREATE TABLE Patient_Assignments (
    Assignment_ID   INT IDENTITY(1,1) PRIMARY KEY,
    Admission_ID    INT NOT NULL,
    Equipment_ID    INT NOT NULL,
    Assigned_At     DATETIME DEFAULT GETDATE(),
    Released_At     DATETIME NULL,
    Assigned_By     INT,  -- Doctor_ID
    Notes           NVARCHAR(500),
    FOREIGN KEY (Admission_ID) REFERENCES Patient_Admissions(Admission_ID),
    FOREIGN KEY (Equipment_ID) REFERENCES Equipment(Equipment_ID),
    FOREIGN KEY (Assigned_By) REFERENCES Doctors(Doctor_ID)
);
GO

-- ============================================================
-- TABLE: Doctor_Availability
-- ============================================================
CREATE TABLE Doctor_Availability (
    Availability_ID INT IDENTITY(1,1) PRIMARY KEY,
    Doctor_ID       INT NOT NULL,
    Day_Of_Week     NVARCHAR(10) CHECK (Day_Of_Week IN ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')),
    Start_Time      TIME NOT NULL,
    End_Time        TIME NOT NULL,
    Is_Active       BIT DEFAULT 1,
    FOREIGN KEY (Doctor_ID) REFERENCES Doctors(Doctor_ID)
);
GO

-- ============================================================
-- TABLE: Appointments
-- ============================================================
CREATE TABLE Appointments (
    Appointment_ID  INT IDENTITY(1,1) PRIMARY KEY,
    Patient_ID      INT NOT NULL,
    Doctor_ID       INT NOT NULL,
    Room_ID         INT NULL,  -- consulting room
    Appointment_Date DATE NOT NULL,
    Start_Time      TIME NOT NULL,
    End_Time        TIME NOT NULL,
    Status          NVARCHAR(20) DEFAULT 'Scheduled' CHECK (Status IN ('Scheduled','Confirmed','Completed','Cancelled','No-Show')),
    Type            NVARCHAR(50) CHECK (Type IN ('Consultation','Follow-Up','Emergency','Procedure')),
    Reason          NVARCHAR(500),
    Notes           NVARCHAR(1000),
    Created_At      DATETIME DEFAULT GETDATE(),
    FOREIGN KEY (Patient_ID) REFERENCES Patients(Patient_ID),
    FOREIGN KEY (Doctor_ID) REFERENCES Doctors(Doctor_ID),
    FOREIGN KEY (Room_ID) REFERENCES Rooms(Room_ID)
);
GO

-- ============================================================
-- TABLE: Medicines (catalogue used when writing prescriptions)
-- ============================================================
CREATE TABLE Medicines (
    Medicine_ID     INT IDENTITY(1,1) PRIMARY KEY,
    Name            NVARCHAR(150) NOT NULL,
    Generic_Name    NVARCHAR(150),
    Form            NVARCHAR(30) NOT NULL DEFAULT 'Tablet' CHECK (Form IN ('Tablet','Capsule','Syrup','Injection','Drops','Cream','Inhaler','Other')),
    Strength        NVARCHAR(50),
    Unit_Price      DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Is_Active       BIT NOT NULL DEFAULT 1,
    CONSTRAINT UQ_Medicine UNIQUE (Name, Strength, Form)
);
GO

-- ============================================================
-- TABLE: Prescriptions
-- ============================================================
CREATE TABLE Prescriptions (
    Prescription_ID INT IDENTITY(1,1) PRIMARY KEY,
    Patient_ID      INT NOT NULL,
    Doctor_ID       INT NOT NULL,
    Appointment_ID  INT NULL,
    Admission_ID    INT NULL,
    Issue_Date      DATETIME DEFAULT GETDATE(),
    Expiry_Date     DATE,
    Status          NVARCHAR(20) DEFAULT 'Active' CHECK (Status IN ('Active','Completed','Cancelled')),
    Notes           NVARCHAR(1000),
    FOREIGN KEY (Patient_ID) REFERENCES Patients(Patient_ID),
    FOREIGN KEY (Doctor_ID) REFERENCES Doctors(Doctor_ID),
    FOREIGN KEY (Appointment_ID) REFERENCES Appointments(Appointment_ID),
    FOREIGN KEY (Admission_ID) REFERENCES Patient_Admissions(Admission_ID)
);
GO

-- ============================================================
-- TABLE: Prescription_Items
-- ============================================================
CREATE TABLE Prescription_Items (
    Item_ID         INT IDENTITY(1,1) PRIMARY KEY,
    Prescription_ID INT NOT NULL,
    Medicine_ID     INT NULL,                       -- catalogue medicine; NULL for free-text entries
    Medicine_Name   NVARCHAR(200) NOT NULL,         -- name as written on the prescription
    Dosage          NVARCHAR(100),
    Frequency       NVARCHAR(100),
    Duration        NVARCHAR(100),
    Instructions    NVARCHAR(500),
    Quantity        INT NOT NULL DEFAULT 1 CHECK (Quantity > 0),
    Unit_Price      DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Line_Total      AS (Quantity * Unit_Price) PERSISTED,
    FOREIGN KEY (Prescription_ID) REFERENCES Prescriptions(Prescription_ID) ON DELETE CASCADE,
    FOREIGN KEY (Medicine_ID) REFERENCES Medicines(Medicine_ID)
);
GO

-- ============================================================
-- TABLE: Medical_History
-- ============================================================
CREATE TABLE Medical_History (
    History_ID      INT IDENTITY(1,1) PRIMARY KEY,
    Patient_ID      INT NOT NULL,
    Doctor_ID       INT NOT NULL,
    Visit_Date      DATETIME DEFAULT GETDATE(),
    Diagnosis       NVARCHAR(1000),
    Treatment       NVARCHAR(2000),
    Allergies       NVARCHAR(500),
    Chronic_Conditions NVARCHAR(500),
    Surgeries       NVARCHAR(1000),
    Notes           NVARCHAR(2000),
    FOREIGN KEY (Patient_ID) REFERENCES Patients(Patient_ID),
    FOREIGN KEY (Doctor_ID) REFERENCES Doctors(Doctor_ID)
);
GO

-- ============================================================
-- TABLE: Billing
-- ============================================================
CREATE TABLE Billing (
    Bill_ID             INT IDENTITY(1,1) PRIMARY KEY,
    Patient_ID          INT NOT NULL,
    Admission_ID        INT NULL,
    Appointment_ID      INT NULL,
    Billing_Type        NVARCHAR(30) NOT NULL DEFAULT 'Admission'
                        CHECK (Billing_Type IN ('Consultation','Admission','Pharmacy','Lab','Procedure','Emergency')),
    Prescription_ID     INT NULL,
    Bill_Date           DATETIME DEFAULT GETDATE(),
    Due_Date            DATE,
    Room_Charges        DECIMAL(10,2) DEFAULT 0,
    Doctor_Charges      DECIMAL(10,2) DEFAULT 0,
    Equipment_Charges   DECIMAL(10,2) DEFAULT 0,
    Medicine_Charges    DECIMAL(10,2) DEFAULT 0,
    Lab_Charges         DECIMAL(10,2) DEFAULT 0,
    Other_Charges       DECIMAL(10,2) DEFAULT 0,
    Discount            DECIMAL(10,2) DEFAULT 0,
    Tax                 DECIMAL(10,2) DEFAULT 0,
    Total_Amount        AS (Room_Charges + Doctor_Charges + Equipment_Charges + Medicine_Charges + Lab_Charges + Other_Charges - Discount + Tax) PERSISTED,
    Amount_Paid         DECIMAL(10,2) DEFAULT 0,
    Balance             AS (Room_Charges + Doctor_Charges + Equipment_Charges + Medicine_Charges + Lab_Charges + Other_Charges - Discount + Tax - Amount_Paid) PERSISTED,
    Payment_Method      NVARCHAR(20) CHECK (Payment_Method IN ('Cash','Card','Insurance','Online',NULL)),
    Payment_Status      NVARCHAR(20) DEFAULT 'Pending' CHECK (Payment_Status IN ('Pending','Partial','Paid','Overdue','Waived')),
    Notes               NVARCHAR(500),
    FOREIGN KEY (Patient_ID) REFERENCES Patients(Patient_ID),
    FOREIGN KEY (Admission_ID) REFERENCES Patient_Admissions(Admission_ID),
    FOREIGN KEY (Appointment_ID) REFERENCES Appointments(Appointment_ID),
    FOREIGN KEY (Prescription_ID) REFERENCES Prescriptions(Prescription_ID)
);
GO

-- ============================================================
-- TABLE: Bill_Items (line items shown on the bill and its PDF)
-- ============================================================
CREATE TABLE Bill_Items (
    Item_ID         INT IDENTITY(1,1) PRIMARY KEY,
    Bill_ID         INT NOT NULL,
    Category        NVARCHAR(30) NOT NULL CHECK (Category IN ('Room','Doctor','Equipment','Medicine','Lab','Procedure','Other')),
    Description     NVARCHAR(200) NOT NULL,
    Quantity        INT NOT NULL DEFAULT 1 CHECK (Quantity > 0),
    Unit_Price      DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Line_Total      AS (Quantity * Unit_Price) PERSISTED,
    FOREIGN KEY (Bill_ID) REFERENCES Billing(Bill_ID) ON DELETE CASCADE
);
GO

-- ============================================================
-- TABLE: Payments (history of every payment made against a bill)
-- ============================================================
CREATE TABLE Payments (
    Payment_ID      INT IDENTITY(1,1) PRIMARY KEY,
    Bill_ID         INT NOT NULL,
    Amount          DECIMAL(10,2) NOT NULL CHECK (Amount > 0),
    Method          NVARCHAR(20) NOT NULL CHECK (Method IN ('Cash','Card','Insurance','Online')),
    Paid_At         DATETIME NOT NULL DEFAULT GETDATE(),
    Received_By     NVARCHAR(100),
    FOREIGN KEY (Bill_ID) REFERENCES Billing(Bill_ID)
);
GO

-- ============================================================
-- TABLE: Admin_Users
-- ============================================================
CREATE TABLE Admin_Users (
    Admin_ID        INT IDENTITY(1,1) PRIMARY KEY,
    Username        NVARCHAR(100) NOT NULL UNIQUE,
    Password_Hash   NVARCHAR(255) NOT NULL,
    Full_Name       NVARCHAR(150),
    Role            NVARCHAR(50) CHECK (Role IN ('Super Admin','Admin','Receptionist','Finance')),
    Email           NVARCHAR(150),
    Is_Active       BIT DEFAULT 1,
    Last_Login      DATETIME,
    Created_At      DATETIME DEFAULT GETDATE()
);
GO

-- ============================================================
-- TABLE: Audit_Log
-- ============================================================
CREATE TABLE Audit_Log (
    Log_ID          INT IDENTITY(1,1) PRIMARY KEY,
    Table_Name      NVARCHAR(100),
    Action          NVARCHAR(20),  -- INSERT/UPDATE/DELETE
    Record_ID       INT,
    Changed_By      NVARCHAR(100),
    Changed_At      DATETIME DEFAULT GETDATE(),
    Details         NVARCHAR(2000)
);
GO


-- ============================================================
-- ===================== TRIGGERS ============================
-- ============================================================

-- TRIGGER 1: Update room occupancy when bed status changes
CREATE OR ALTER TRIGGER trg_UpdateRoomOccupancy
ON Beds
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    -- When a bed becomes Occupied, increment room count
    UPDATE R
    SET R.Occupied_Beds = (
        SELECT COUNT(*) FROM Beds B 
        WHERE B.Room_ID = R.Room_ID AND B.Status = 'Occupied'
    )
    FROM Rooms R
    WHERE R.Room_ID IN (SELECT DISTINCT Room_ID FROM inserted);
END;
GO

-- TRIGGER 2: Auto-assign oxygen concentrator when ICU bed admitted
CREATE OR ALTER TRIGGER trg_AutoAssignICUEquipment
ON Patient_Admissions
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @AdmissionID INT, @DeptID INT, @BedID INT, @EquipID INT;
    DECLARE @RoomType NVARCHAR(50);

    SELECT @AdmissionID = Admission_ID, @DeptID = Department_ID, @BedID = Bed_ID
    FROM inserted;

    -- Check if the room is ICU
    SELECT @RoomType = rm.Room_Type
    FROM Beds b
    JOIN Rooms rm ON b.Room_ID = rm.Room_ID
    WHERE b.Bed_ID = @BedID;

    IF @RoomType = 'ICU'
    BEGIN
        -- Find first available O2 Concentrator in the same department
        SELECT TOP 1 @EquipID = Equipment_ID
        FROM Equipment
        WHERE Equipment_Type = 'O2 Concentrator'
          AND Department_ID = @DeptID
          AND Status = 'Available'
        ORDER BY Equipment_ID;

        IF @EquipID IS NOT NULL
        BEGIN
            -- Assign equipment
            INSERT INTO Patient_Assignments (Admission_ID, Equipment_ID, Notes)
            VALUES (@AdmissionID, @EquipID, 'Auto-assigned ICU O2 Concentrator');

            -- Mark equipment as In-Use
            UPDATE Equipment SET Status = 'In-Use' WHERE Equipment_ID = @EquipID;
        END;
    END;
END;
GO

-- TRIGGER 3: Prevent appointment double-booking for doctor
CREATE OR ALTER TRIGGER trg_PreventDoubleBooking
ON Appointments
INSTEAD OF INSERT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @DoctorID INT, @Date DATE, @Start TIME, @End TIME;

    SELECT @DoctorID = Doctor_ID, @Date = Appointment_Date, 
           @Start = Start_Time, @End = End_Time
    FROM inserted;

    -- Check for conflict
    IF EXISTS (
        SELECT 1 FROM Appointments
        WHERE Doctor_ID = @DoctorID
          AND Appointment_Date = @Date
          AND Status NOT IN ('Cancelled','No-Show')
          AND (
            (Start_Time < @End AND End_Time > @Start)
          )
    )
    BEGIN
        RAISERROR('BOOKING_CONFLICT: Doctor already has an appointment in this time slot.', 16, 1);
        RETURN;
    END;

    -- Also check room availability if room assigned
    IF EXISTS (SELECT Room_ID FROM inserted WHERE Room_ID IS NOT NULL)
    BEGIN
        DECLARE @RoomID INT;
        SELECT @RoomID = Room_ID FROM inserted;
        IF EXISTS (
            SELECT 1 FROM Appointments
            WHERE Room_ID = @RoomID
              AND Appointment_Date = @Date
              AND Status NOT IN ('Cancelled','No-Show')
              AND (Start_Time < @End AND End_Time > @Start)
        )
        BEGIN
            RAISERROR('ROOM_CONFLICT: Room is already booked for this time slot.', 16, 1);
            RETURN;
        END;
    END;

    -- If no conflict, insert
    INSERT INTO Appointments (Patient_ID, Doctor_ID, Room_ID, Appointment_Date, Start_Time, End_Time, Status, Type, Reason, Notes)
    SELECT Patient_ID, Doctor_ID, Room_ID, Appointment_Date, Start_Time, End_Time, Status, Type, Reason, Notes
    FROM inserted;
END;
GO

-- TRIGGER 4: Log all patient admissions to Audit_Log
CREATE OR ALTER TRIGGER trg_AuditAdmissions
ON Patient_Admissions
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO Audit_Log (Table_Name, Action, Record_ID, Details)
    SELECT 
        'Patient_Admissions',
        CASE WHEN EXISTS(SELECT 1 FROM deleted) THEN 'UPDATE' ELSE 'INSERT' END,
        i.Admission_ID,
        CONCAT('Patient_ID:', i.Patient_ID, ' | Status:', i.Status, ' | Bed_ID:', i.Bed_ID)
    FROM inserted i;
END;
GO

-- TRIGGER 5: Free equipment when patient discharged
CREATE OR ALTER TRIGGER trg_ReleaseEquipmentOnDischarge
ON Patient_Admissions
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    -- If status changed to Discharged
    IF UPDATE(Status)
    BEGIN
        -- Release assigned equipment
        UPDATE Equipment
        SET Status = 'Available'
        WHERE Equipment_ID IN (
            SELECT pa.Equipment_ID 
            FROM Patient_Assignments pa
            JOIN inserted i ON pa.Admission_ID = i.Admission_ID
            WHERE i.Status = 'Discharged'
              AND pa.Released_At IS NULL
        );

        -- Mark assignments as released
        UPDATE Patient_Assignments
        SET Released_At = GETDATE()
        WHERE Admission_ID IN (SELECT Admission_ID FROM inserted WHERE Status = 'Discharged')
          AND Released_At IS NULL;

        -- Free the bed
        UPDATE Beds
        SET Status = 'Available'
        WHERE Bed_ID IN (SELECT Bed_ID FROM inserted WHERE Status = 'Discharged');
    END;
END;
GO


-- ============================================================
-- ================== STORED PROCEDURES ======================
-- ============================================================

-- PROCEDURE 1: Admit Patient (auto bed + equipment assignment)
CREATE OR ALTER PROCEDURE sp_AdmitPatient
    @PatientID      INT,
    @DoctorID       INT,
    @DepartmentID   INT,
    @RoomType       NVARCHAR(50),
    @AdmissionType  NVARCHAR(30),
    @Diagnosis      NVARCHAR(1000),
    @Notes          NVARCHAR(2000) = NULL,
    @NewAdmissionID INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @BedID INT, @RoomID INT;

        -- Find nearest available bed in correct department + room type
        SELECT TOP 1 
            @BedID = b.Bed_ID,
            @RoomID = b.Room_ID
        FROM Beds b
        JOIN Rooms r ON b.Room_ID = r.Room_ID
        WHERE r.Department_ID = @DepartmentID
          AND r.Room_Type = @RoomType
          AND r.Is_Operational = 1
          AND b.Status = 'Available'
        ORDER BY r.Floor ASC, b.Bed_ID ASC;

        IF @BedID IS NULL
        BEGIN
            RAISERROR('NO_BED_AVAILABLE: No available bed found in the requested department/room type.', 16, 1);
            ROLLBACK;
            RETURN;
        END;

        -- Mark bed as Occupied
        UPDATE Beds SET Status = 'Occupied' WHERE Bed_ID = @BedID;

        -- Create admission record
        INSERT INTO Patient_Admissions 
            (Patient_ID, Admitting_Doctor_ID, Bed_ID, Room_ID, Department_ID, 
             Admission_Type, Diagnosis, Notes)
        VALUES 
            (@PatientID, @DoctorID, @BedID, @RoomID, @DepartmentID, 
             @AdmissionType, @Diagnosis, @Notes);

        SET @NewAdmissionID = SCOPE_IDENTITY();

        COMMIT;
    END TRY
    BEGIN CATCH
        ROLLBACK;
        THROW;
    END CATCH;
END;
GO

-- PROCEDURE 2: Book Appointment (with conflict check)
CREATE OR ALTER PROCEDURE sp_BookAppointment
    @PatientID      INT,
    @DoctorID       INT,
    @AppDate        DATE,
    @StartTime      TIME,
    @EndTime        TIME,
    @Type           NVARCHAR(50),
    @Reason         NVARCHAR(500),
    @NewApptID      INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        DECLARE @Inserted TABLE (Appointment_ID INT);
        INSERT INTO Appointments (Patient_ID, Doctor_ID, Appointment_Date, Start_Time, End_Time, Type, Reason)
        OUTPUT INSERTED.Appointment_ID INTO @Inserted(Appointment_ID)
        VALUES (@PatientID, @DoctorID, @AppDate, @StartTime, @EndTime, @Type, @Reason);
        SELECT TOP 1 @NewApptID = Appointment_ID FROM @Inserted ORDER BY Appointment_ID DESC;
    END TRY
    BEGIN CATCH
        SET @NewApptID = -1;
        THROW;
    END CATCH;
END;
GO

-- PROCEDURE 3: Discharge Patient
CREATE OR ALTER PROCEDURE sp_DischargePatient
    @AdmissionID    INT,
    @DischargeNotes NVARCHAR(1000) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE Patient_Admissions
    SET Status = 'Discharged',
        Discharge_Date = GETDATE(),
        Notes = ISNULL(Notes, '') + ISNULL(' | Discharge: ' + @DischargeNotes, '')
    WHERE Admission_ID = @AdmissionID
      AND Status = 'Admitted';
END;
GO

-- PROCEDURE 4: Generate Bill for Admission
CREATE OR ALTER PROCEDURE sp_GenerateBill
    @AdmissionID    INT,
    @PaymentMethod  NVARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @PatientID INT, @AdmitDate DATETIME, @DischargeDate DATETIME;
    DECLARE @RoomRate DECIMAL(10,2), @Days INT;

    SELECT 
        @PatientID = pa.Patient_ID,
        @AdmitDate = pa.Admission_Date,
        @DischargeDate = ISNULL(pa.Discharge_Date, GETDATE()),
        @RoomRate = r.Daily_Rate
    FROM Patient_Admissions pa
    JOIN Rooms r ON pa.Room_ID = r.Room_ID
    WHERE pa.Admission_ID = @AdmissionID;

    SET @Days = DATEDIFF(DAY, @AdmitDate, @DischargeDate);
    IF @Days < 1 SET @Days = 1;

    DECLARE @EquipCount INT = (SELECT COUNT(*) FROM Patient_Assignments WHERE Admission_ID = @AdmissionID);
    DECLARE @BillID INT;

    INSERT INTO Billing (Patient_ID, Admission_ID, Billing_Type, Due_Date, Room_Charges, Doctor_Charges, Equipment_Charges, Payment_Method)
    VALUES (
        @PatientID,
        @AdmissionID,
        'Admission',
        DATEADD(DAY, 14, GETDATE()),
        @RoomRate * @Days,
        500.00,   -- flat doctor fee (extend as needed)
        @EquipCount * 200,
        @PaymentMethod
    );
    SET @BillID = SCOPE_IDENTITY();

    INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price)
    VALUES (@BillID, 'Room', 'Room charges per day', @Days, @RoomRate),
           (@BillID, 'Doctor', 'Admitting doctor fee', 1, 500.00);
    IF @EquipCount > 0
        INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price)
        VALUES (@BillID, 'Equipment', 'Equipment usage', @EquipCount, 200.00);
END;
GO

-- PROCEDURE 5: Get Hospital Occupancy Dashboard Data
CREATE OR ALTER PROCEDURE sp_GetOccupancyDashboard
AS
BEGIN
    SET NOCOUNT ON;

    -- Department-wise occupancy
    SELECT 
        d.Name AS Department,
        COUNT(b.Bed_ID) AS Total_Beds,
        SUM(CASE WHEN b.Status = 'Occupied' THEN 1 ELSE 0 END) AS Occupied_Beds,
        SUM(CASE WHEN b.Status = 'Available' THEN 1 ELSE 0 END) AS Available_Beds,
        CAST(
            (SUM(CASE WHEN b.Status = 'Occupied' THEN 1.0 ELSE 0 END) / NULLIF(COUNT(b.Bed_ID),0)) * 100
        AS DECIMAL(5,2)) AS Occupancy_Rate
    FROM Departments d
    JOIN Rooms r ON d.Department_ID = r.Department_ID
    JOIN Beds b ON r.Room_ID = b.Room_ID
    GROUP BY d.Department_ID, d.Name;

    -- Equipment status summary
    SELECT 
        Equipment_Type,
        COUNT(*) AS Total,
        SUM(CASE WHEN Status = 'Available' THEN 1 ELSE 0 END) AS Available,
        SUM(CASE WHEN Status = 'In-Use' THEN 1 ELSE 0 END) AS In_Use,
        SUM(CASE WHEN Status = 'Maintenance' THEN 1 ELSE 0 END) AS Maintenance
    FROM Equipment
    GROUP BY Equipment_Type;

    -- Today's appointments
    SELECT COUNT(*) AS Todays_Appointments FROM Appointments 
    WHERE Appointment_Date = CAST(GETDATE() AS DATE) AND Status = 'Scheduled';

    -- Active admissions
    SELECT COUNT(*) AS Active_Admissions FROM Patient_Admissions WHERE Status = 'Admitted';
END;
GO

-- PROCEDURE 6: Get Patient Portal Data
CREATE OR ALTER PROCEDURE sp_GetPatientPortal
    @PatientID INT
AS
BEGIN
    SET NOCOUNT ON;
    
    -- Patient basic info
    SELECT Patient_ID, Full_Name, Age, Gender, Blood_Group, Phone, Email, Registration_Date
    FROM Patients WHERE Patient_ID = @PatientID;

    -- Current admission
    SELECT pa.Admission_ID, pa.Admission_Date, pa.Diagnosis,
           d.Name AS Department, r.Room_Number, b.Bed_Number,
           doc.Full_Name AS Doctor_Name
    FROM Patient_Admissions pa
    JOIN Departments d ON pa.Department_ID = d.Department_ID
    JOIN Rooms r ON pa.Room_ID = r.Room_ID
    JOIN Beds b ON pa.Bed_ID = b.Bed_ID
    JOIN Doctors doc ON pa.Admitting_Doctor_ID = doc.Doctor_ID
    WHERE pa.Patient_ID = @PatientID AND pa.Status = 'Admitted';

    -- Active prescriptions with items
    SELECT p.Prescription_ID, p.Issue_Date, p.Expiry_Date,
           doc.Full_Name AS Doctor_Name, pi.Medicine_Name, pi.Dosage, pi.Frequency, pi.Duration, pi.Instructions, pi.Quantity
    FROM Prescriptions p
    JOIN Doctors doc ON p.Doctor_ID = doc.Doctor_ID
    JOIN Prescription_Items pi ON p.Prescription_ID = pi.Prescription_ID
    WHERE p.Patient_ID = @PatientID AND p.Status = 'Active'
    ORDER BY p.Issue_Date DESC;

    -- Medical history
    SELECT mh.Visit_Date, mh.Diagnosis, mh.Treatment, mh.Allergies, mh.Chronic_Conditions,
           doc.Full_Name AS Doctor_Name
    FROM Medical_History mh
    JOIN Doctors doc ON mh.Doctor_ID = doc.Doctor_ID
    WHERE mh.Patient_ID = @PatientID
    ORDER BY mh.Visit_Date DESC;

    -- Billing summary
    SELECT Bill_ID, Billing_Type, Bill_Date, Total_Amount, Amount_Paid, Balance, Payment_Status
    FROM Billing WHERE Patient_ID = @PatientID
    ORDER BY Bill_Date DESC;
END;
GO

-- PROCEDURE 7: Check Doctor Availability
CREATE OR ALTER PROCEDURE sp_CheckDoctorAvailability
    @DoctorID   INT,
    @Date       DATE
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @DayName NVARCHAR(10) = DATENAME(WEEKDAY, @Date);

    SELECT 
        da.Start_Time,
        da.End_Time,
        CASE WHEN a.Appointment_ID IS NOT NULL THEN 'Booked' ELSE 'Available' END AS Slot_Status,
        a.Patient_ID
    FROM Doctor_Availability da
    LEFT JOIN Appointments a ON 
        a.Doctor_ID = da.Doctor_ID 
        AND a.Appointment_Date = @Date
        AND a.Start_Time >= da.Start_Time 
        AND a.End_Time <= da.End_Time
        AND a.Status NOT IN ('Cancelled','No-Show')
    WHERE da.Doctor_ID = @DoctorID
      AND da.Day_Of_Week = @DayName
      AND da.Is_Active = 1;
END;
GO

-- ============================================================
-- PROCEDURE: Get Complete Patient Profile
-- Returns multiple result sets: basic patient info, active prescriptions + items,
-- recent medical history (top 5), and lab reports if available.
-- ============================================================
CREATE OR ALTER PROCEDURE sp_GetCompletePatientProfile
    @PatientID INT
AS
BEGIN
    SET NOCOUNT ON;

    -- 1) Basic patient info
    SELECT Patient_ID, Full_Name, Date_Of_Birth, Age, Gender, Blood_Group, Phone, Email, Address, Registration_Date
    FROM Patients
    WHERE Patient_ID = @PatientID;

    -- 2) Current admission / ongoing treatment
    SELECT TOP 1
        a.Admission_ID,
        a.Admission_Date,
        a.Discharge_Date,
        a.Status,
        a.Diagnosis,
        a.Notes,
        d.Full_Name AS Doctor_Name,
        dept.Name AS Department,
        r.Room_Number,
        b.Bed_Number,
        b.Bed_Type
    FROM Patient_Admissions a
    LEFT JOIN Doctors d ON a.Admitting_Doctor_ID = d.Doctor_ID
    LEFT JOIN Departments dept ON a.Department_ID = dept.Department_ID
    LEFT JOIN Beds b ON a.Bed_ID = b.Bed_ID
    LEFT JOIN Rooms r ON b.Room_ID = r.Room_ID
    WHERE a.Patient_ID = @PatientID AND a.Status = 'Admitted'
    ORDER BY a.Admission_Date DESC;

    -- 3) Active prescriptions with items
    SELECT p.Prescription_ID, p.Issue_Date, p.Expiry_Date, p.Status, d.Full_Name AS Doctor_Name
    FROM Prescriptions p
    JOIN Doctors d ON p.Doctor_ID = d.Doctor_ID
    WHERE p.Patient_ID = @PatientID AND p.Status = 'Active'
    ORDER BY p.Issue_Date DESC;

    -- 4) Prescription items for active prescriptions
    SELECT pi.Prescription_ID, pi.Medicine_Name, m.Strength, m.Form, pi.Dosage, pi.Frequency, pi.Duration, pi.Instructions, pi.Quantity, pi.Unit_Price, pi.Line_Total
    FROM Prescription_Items pi
    LEFT JOIN Medicines m ON pi.Medicine_ID = m.Medicine_ID
    WHERE pi.Prescription_ID IN (
        SELECT Prescription_ID FROM Prescriptions WHERE Patient_ID = @PatientID AND Status = 'Active'
    )
    ORDER BY pi.Prescription_ID;

    -- 5) Most recent medical history (top 5)
    SELECT TOP 5 mh.Visit_Date, mh.Diagnosis, mh.Treatment, mh.Allergies, mh.Chronic_Conditions, doc.Full_Name AS Doctor_Name
    FROM Medical_History mh
    JOIN Doctors doc ON mh.Doctor_ID = doc.Doctor_ID
    WHERE mh.Patient_ID = @PatientID
    ORDER BY mh.Visit_Date DESC;

    -- 6) Lab reports if table exists; otherwise return empty resultset with same columns
    IF OBJECT_ID('dbo.Lab_Reports', 'U') IS NOT NULL
    BEGIN
        SELECT Report_ID, ReportName, ResultDate, FilePath
        FROM Lab_Reports
        WHERE PatientID = @PatientID
        ORDER BY ResultDate DESC;
    END
    ELSE
    BEGIN
        SELECT CAST(NULL AS INT) AS Report_ID, CAST(NULL AS NVARCHAR(200)) AS ReportName, CAST(NULL AS DATETIME) AS ResultDate, CAST(NULL AS NVARCHAR(500)) AS FilePath
        WHERE 1 = 0; -- empty result set
    END

    -- 7) Billing summary
    SELECT Bill_ID, Billing_Type, Bill_Date, Total_Amount, Amount_Paid, Balance, Payment_Status, Payment_Method
    FROM Billing
    WHERE Patient_ID = @PatientID
    ORDER BY Bill_Date DESC;

END;
GO

-- ============================================================
-- =================== USEFUL VIEWS ==========================
-- ============================================================

CREATE OR ALTER VIEW vw_CurrentAdmissions AS
SELECT 
    pa.Admission_ID,
    p.Patient_ID,
    p.Full_Name AS Patient_Name,
    p.Blood_Group,
    d.Name AS Department,
    r.Room_Number,
    r.Room_Type,
    b.Bed_Number,
    doc.Full_Name AS Doctor_Name,
    pa.Admission_Date,
    pa.Admission_Type,
    pa.Diagnosis,
    pa.Status
FROM Patient_Admissions pa
JOIN Patients p ON pa.Patient_ID = p.Patient_ID
JOIN Departments d ON pa.Department_ID = d.Department_ID
JOIN Rooms r ON pa.Room_ID = r.Room_ID
JOIN Beds b ON pa.Bed_ID = b.Bed_ID
JOIN Doctors doc ON pa.Admitting_Doctor_ID = doc.Doctor_ID
WHERE pa.Status = 'Admitted';
GO

CREATE OR ALTER VIEW vw_AvailableBeds AS
SELECT 
    b.Bed_ID,
    b.Bed_Number,
    r.Room_Number,
    r.Room_Type,
    d.Name AS Department,
    r.Floor
FROM Beds b
JOIN Rooms r ON b.Room_ID = r.Room_ID
JOIN Departments d ON r.Department_ID = d.Department_ID
WHERE b.Status = 'Available' AND r.Is_Operational = 1;
GO

CREATE OR ALTER VIEW vw_TodayAppointments AS
SELECT 
    a.Appointment_ID,
    p.Full_Name AS Patient_Name,
    d.Full_Name AS Doctor_Name,
    d.Specialization,
    a.Start_Time,
    a.End_Time,
    a.Type,
    a.Status,
    a.Reason
FROM Appointments a
JOIN Patients p ON a.Patient_ID = p.Patient_ID
JOIN Doctors d ON a.Doctor_ID = d.Doctor_ID
WHERE a.Appointment_Date = CAST(GETDATE() AS DATE)
ORDER BY a.Start_Time
OFFSET 0 ROWS;
GO

-- ============================================================
-- =================== SEED DATA =============================
-- ============================================================

-- Departments
INSERT INTO Departments (Name, Floor, Description) VALUES
('Emergency', 1, 'Emergency and trauma care'),
('ICU', 2, 'Intensive Care Unit'),
('Cardiology', 3, 'Heart and cardiovascular care'),
('Neurology', 3, 'Brain and nervous system'),
('General Medicine', 4, 'General inpatient care'),
('Pediatrics', 5, 'Children healthcare'),
('Orthopedics', 2, 'Bone and joint care'),
('Oncology', 4, 'Cancer treatment');
GO

-- Doctors
INSERT INTO Doctors (Full_Name, Specialization, Department_ID, Phone, Email, License_Number) VALUES
('Dr. Ahmed Raza',       'Emergency Medicine',    1, '0300-1111001', 'ahmed.raza@hospital.com',    'LIC-001'),
('Dr. Sara Khan',        'Intensive Care',         2, '0300-1111002', 'sara.khan@hospital.com',     'LIC-002'),
('Dr. Bilal Hussain',    'Cardiologist',           3, '0300-1111003', 'bilal.h@hospital.com',       'LIC-003'),
('Dr. Fatima Malik',     'Neurologist',            4, '0300-1111004', 'fatima.m@hospital.com',      'LIC-004'),
('Dr. Usman Tariq',      'General Medicine',       5, '0300-1111005', 'usman.t@hospital.com',       'LIC-005'),
('Dr. Aisha Siddiqui',   'Pediatrician',           6, '0300-1111006', 'aisha.s@hospital.com',       'LIC-006'),
('Dr. Kamran Iqbal',     'Orthopedic Surgeon',     7, '0300-1111007', 'kamran.i@hospital.com',      'LIC-007'),
('Dr. Nadia Rehman',     'Oncologist',             8, '0300-1111008', 'nadia.r@hospital.com',       'LIC-008');
GO

-- Rooms
INSERT INTO Rooms (Room_Number, Room_Type, Department_ID, Floor, Total_Beds, Daily_Rate) VALUES
('E-101', 'Emergency',      1, 1, 10, 3000),
('ICU-201','ICU',           2, 2, 6,  8000),
('ICU-202','ICU',           2, 2, 6,  8000),
('C-301',  'General',       3, 3, 4,  4000),
('C-302',  'Private',       3, 3, 2,  6000),
('N-303',  'General',       4, 3, 4,  4000),
('G-401',  'General',       5, 4, 6,  2500),
('G-402',  'Semi-Private',  5, 4, 4,  3500),
('P-501',  'General',       6, 5, 6,  2500),
('O-201',  'Operation',     7, 2, 1,  15000),
('R-202',  'Recovery',      7, 2, 4,  5000);
GO

-- Beds
DECLARE @r INT;

-- Emergency beds (10)
SET @r = (SELECT Room_ID FROM Rooms WHERE Room_Number = 'E-101');
INSERT INTO Beds (Bed_Number, Room_ID, Bed_Type) VALUES
('E-101-A',@r,'Standard'),('E-101-B',@r,'Standard'),('E-101-C',@r,'Standard'),
('E-101-D',@r,'Standard'),('E-101-E',@r,'Standard'),('E-101-F',@r,'Standard'),
('E-101-G',@r,'Standard'),('E-101-H',@r,'Standard'),('E-101-I',@r,'Standard'),('E-101-J',@r,'Standard');

-- ICU-201 (6)
SET @r = (SELECT Room_ID FROM Rooms WHERE Room_Number = 'ICU-201');
INSERT INTO Beds (Bed_Number, Room_ID, Bed_Type) VALUES
('ICU-201-1',@r,'ICU'),('ICU-201-2',@r,'ICU'),('ICU-201-3',@r,'ICU'),
('ICU-201-4',@r,'ICU'),('ICU-201-5',@r,'ICU'),('ICU-201-6',@r,'ICU');

-- ICU-202 (6)
SET @r = (SELECT Room_ID FROM Rooms WHERE Room_Number = 'ICU-202');
INSERT INTO Beds (Bed_Number, Room_ID, Bed_Type) VALUES
('ICU-202-1',@r,'ICU'),('ICU-202-2',@r,'ICU'),('ICU-202-3',@r,'ICU'),
('ICU-202-4',@r,'ICU'),('ICU-202-5',@r,'ICU'),('ICU-202-6',@r,'ICU');

-- General beds
SET @r = (SELECT Room_ID FROM Rooms WHERE Room_Number = 'G-401');
INSERT INTO Beds (Bed_Number, Room_ID, Bed_Type) VALUES
('G-401-1',@r,'Standard'),('G-401-2',@r,'Standard'),('G-401-3',@r,'Standard'),
('G-401-4',@r,'Standard'),('G-401-5',@r,'Standard'),('G-401-6',@r,'Standard');
GO

-- Equipment
INSERT INTO Equipment (Name, Equipment_Type, Serial_Number, Department_ID, Status) VALUES
('Ventilator A',      'Ventilator',        'VNT-001', 2, 'Available'),
('Ventilator B',      'Ventilator',        'VNT-002', 2, 'Available'),
('Ventilator C',      'Ventilator',        'VNT-003', 2, 'Available'),
('O2 Concentrator 1', 'O2 Concentrator',   'O2C-001', 2, 'Available'),
('O2 Concentrator 2', 'O2 Concentrator',   'O2C-002', 2, 'Available'),
('O2 Concentrator 3', 'O2 Concentrator',   'O2C-003', 1, 'Available'),
('ECG Monitor A',     'ECG Monitor',       'ECG-001', 3, 'Available'),
('ECG Monitor B',     'ECG Monitor',       'ECG-002', 3, 'Available'),
('Defibrillator A',   'Defibrillator',     'DEF-001', 1, 'Available'),
('Defibrillator B',   'Defibrillator',     'DEF-002', 2, 'Available'),
('Infusion Pump A',   'Infusion Pump',     'INF-001', 5, 'Available'),
('Infusion Pump B',   'Infusion Pump',     'INF-002', 5, 'Available'),
('X-Ray Machine',     'X-Ray',             'XRY-001', 7, 'Available'),
('MRI Scanner',       'MRI',               'MRI-001', 4, 'Available'),
('Ultrasound Unit A', 'Ultrasound',        'ULT-001', 3, 'Available');
GO

-- Patients (sample)
INSERT INTO Patients (Full_Name, Date_Of_Birth, Gender, Blood_Group, Phone, Email, Address, Emergency_Contact_Name, Emergency_Contact_Phone) VALUES
('Muhammad Ali Raza',   '1985-03-15', 'Male',   'B+',  '0321-5550001', 'ali.raza@email.com',   'House 5, Model Town, Lahore',     'Fatima Raza',   '0321-5550002'),
('Ayesha Nadeem',       '1992-07-22', 'Female', 'O+',  '0322-5550003', 'ayesha.n@email.com',   'Street 3, Gulberg, Lahore',       'Ahmed Nadeem',  '0322-5550004'),
('Tariq Mehmood',       '1965-11-08', 'Male',   'A-',  '0333-5550005', 'tariq.m@email.com',    'Flat 12, DHA Phase 4, Lahore',    'Sadia Mehmood', '0333-5550006'),
('Sana Iqbal',          '2001-04-30', 'Female', 'AB+', '0311-5550007', 'sana.i@email.com',     'Block C, Johar Town, Lahore',     'Wasim Iqbal',   '0311-5550008'),
('Hamid Ullah Khan',    '1978-09-12', 'Male',   'O-',  '0345-5550009', 'hamid.k@email.com',    'Village Road, Faisalabad',        'Rabia Khan',    '0345-5550010'),
('Zainab Hussain',      '2010-02-17', 'Female', 'B-',  '0300-5550011', 'zainab.h@email.com',   'Near Masjid, Multan',             'Ali Hussain',   '0300-5550012'),
('Adeel Chaudhry',      '1990-06-25', 'Male',   'A+',  '0312-5550013', 'adeel.c@email.com',    'Allama Iqbal Town, Lahore',       'Amna Chaudhry', '0312-5550014'),
('Noor Fatima',         '1955-12-01', 'Female', 'AB-', '0302-5550015', 'noor.f@email.com',     'Rawalpindi, Punjab',              'Usman Fatima',  '0302-5550016');
GO

-- Doctor Availability
INSERT INTO Doctor_Availability (Doctor_ID, Day_Of_Week, Start_Time, End_Time) VALUES
(1,'Monday','08:00','16:00'),(1,'Tuesday','08:00','16:00'),(1,'Wednesday','08:00','16:00'),
(1,'Thursday','08:00','16:00'),(1,'Friday','08:00','12:00'),
(2,'Monday','09:00','17:00'),(2,'Wednesday','09:00','17:00'),(2,'Friday','09:00','17:00'),
(3,'Tuesday','10:00','18:00'),(3,'Thursday','10:00','18:00'),(3,'Saturday','10:00','14:00'),
(4,'Monday','08:00','14:00'),(4,'Wednesday','08:00','14:00'),(4,'Friday','08:00','14:00'),
(5,'Tuesday','08:00','16:00'),(5,'Thursday','08:00','16:00'),(5,'Saturday','09:00','13:00'),
(6,'Monday','09:00','15:00'),(6,'Tuesday','09:00','15:00'),(6,'Wednesday','09:00','15:00'),
(7,'Thursday','08:00','16:00'),(7,'Friday','08:00','16:00'),(7,'Saturday','08:00','12:00'),
(8,'Monday','10:00','18:00'),(8,'Wednesday','10:00','18:00'),(8,'Friday','10:00','16:00');
GO

-- Admin Users (password: Admin@123 — store hash in real deployment)
INSERT INTO Admin_Users (Username, Password_Hash, Full_Name, Role, Email) VALUES
('admin',        '$2b$10$placeholder_hash_admin',       'System Administrator', 'Super Admin', 'admin@hospital.com'),
('reception',    '$2b$10$placeholder_hash_reception',   'Front Desk Staff',     'Receptionist','reception@hospital.com'),
('finance',      '$2b$10$placeholder_hash_finance',     'Finance Manager',      'Finance',     'finance@hospital.com');
GO

-- Medicine catalogue (sample data; prices in PKR)
INSERT INTO Medicines (Name, Generic_Name, Form, Strength, Unit_Price) VALUES
(N'Panadol',N'Paracetamol','Tablet',N'500 mg',4),
(N'Calpol',N'Paracetamol','Syrup',N'120 mg/5 ml',180),
(N'Brufen',N'Ibuprofen','Tablet',N'400 mg',8),
(N'Voltaren',N'Diclofenac','Tablet',N'50 mg',12),
(N'Ponstan',N'Mefenamic acid','Capsule',N'500 mg',9),
(N'Disprin',N'Aspirin','Tablet',N'300 mg',3),
(N'Ascard',N'Aspirin','Tablet',N'75 mg',4),
(N'Augmentin',N'Amoxicillin + Clavulanate','Tablet',N'625 mg',95),
(N'Amoxil',N'Amoxicillin','Capsule',N'500 mg',22),
(N'Zithromax',N'Azithromycin','Tablet',N'500 mg',160),
(N'Ciproxin',N'Ciprofloxacin','Tablet',N'500 mg',45),
(N'Flagyl',N'Metronidazole','Tablet',N'400 mg',8),
(N'Klaricid',N'Clarithromycin','Tablet',N'500 mg',120),
(N'Rocephin',N'Ceftriaxone','Injection',N'1 g',210),
(N'Cefspan',N'Cefixime','Capsule',N'400 mg',110),
(N'Bactrim',N'Cotrimoxazole','Tablet',N'480 mg',9),
(N'Glucophage',N'Metformin','Tablet',N'500 mg',7),
(N'Diamicron',N'Gliclazide','Tablet',N'80 mg',18),
(N'Januvia',N'Sitagliptin','Tablet',N'100 mg',190),
(N'Lantus',N'Insulin glargine','Injection',N'100 IU/ml',1650),
(N'Lipitor',N'Atorvastatin','Tablet',N'20 mg',55),
(N'Crestor',N'Rosuvastatin','Tablet',N'10 mg',65),
(N'Norvasc',N'Amlodipine','Tablet',N'5 mg',14),
(N'Concor',N'Bisoprolol','Tablet',N'5 mg',20),
(N'Tenormin',N'Atenolol','Tablet',N'50 mg',11),
(N'Zestril',N'Lisinopril','Tablet',N'10 mg',16),
(N'Cozaar',N'Losartan','Tablet',N'50 mg',30),
(N'Lasix',N'Furosemide','Tablet',N'40 mg',6),
(N'Aldactone',N'Spironolactone','Tablet',N'25 mg',15),
(N'Plavix',N'Clopidogrel','Tablet',N'75 mg',48),
(N'Xarelto',N'Rivaroxaban','Tablet',N'20 mg',380),
(N'Nexium',N'Esomeprazole','Capsule',N'40 mg',52),
(N'Risek',N'Omeprazole','Capsule',N'20 mg',18),
(N'Motilium',N'Domperidone','Tablet',N'10 mg',9),
(N'Zantac',N'Ranitidine','Tablet',N'150 mg',7),
(N'Gaviscon',N'Alginate + Antacid','Syrup',N'150 ml',320),
(N'Imodium',N'Loperamide','Capsule',N'2 mg',14),
(N'ORS',N'Oral rehydration salts','Other',N'1 sachet',25),
(N'Ventolin',N'Salbutamol','Inhaler',N'100 mcg',420),
(N'Seretide',N'Fluticasone + Salmeterol','Inhaler',N'250 mcg',2900),
(N'Singulair',N'Montelukast','Tablet',N'10 mg',42),
(N'Zyrtec',N'Cetirizine','Tablet',N'10 mg',10),
(N'Clarityn',N'Loratadine','Tablet',N'10 mg',13),
(N'Benadryl',N'Diphenhydramine','Syrup',N'100 ml',190),
(N'Mucosolvan',N'Ambroxol','Syrup',N'100 ml',210),
(N'Prednisolone',N'Prednisolone','Tablet',N'5 mg',5),
(N'Decadron',N'Dexamethasone','Injection',N'4 mg/ml',60),
(N'Solu-Medrol',N'Methylprednisolone','Injection',N'125 mg',540),
(N'Neurobion',N'Vitamin B complex','Tablet',N'B1 B6 B12',18),
(N'Calcium-D',N'Calcium + Vitamin D3','Tablet',N'500 mg',12),
(N'Ferrous Fumarate',N'Iron','Capsule',N'150 mg',6),
(N'Folic Acid',N'Folic acid','Tablet',N'5 mg',2),
(N'Tegretol',N'Carbamazepine','Tablet',N'200 mg',14),
(N'Epival',N'Sodium valproate','Tablet',N'500 mg',30),
(N'Keppra',N'Levetiracetam','Tablet',N'500 mg',65),
(N'Xanax',N'Alprazolam','Tablet',N'0.5 mg',10),
(N'Lexotanil',N'Bromazepam','Tablet',N'3 mg',9),
(N'Tramal',N'Tramadol','Capsule',N'50 mg',25),
(N'Morphine',N'Morphine sulfate','Injection',N'10 mg/ml',150),
(N'Heparin',N'Heparin sodium','Injection',N'5000 IU',260),
(N'Normal Saline',N'Sodium chloride 0.9%','Injection',N'500 ml',150),
(N'Ringer''s Lactate',N'Lactated Ringer''s','Injection',N'500 ml',170),
(N'Tobradex',N'Tobramycin + Dexamethasone','Drops',N'5 ml',350),
(N'Fucidin',N'Fusidic acid','Cream',N'2%',240),
(N'Betnovate',N'Betamethasone','Cream',N'0.1%',120),
(N'Dettol Antiseptic',N'Chloroxylenol','Other',N'100 ml',150);
GO

PRINT 'HospitalDB schema created and seeded successfully!';
GO
