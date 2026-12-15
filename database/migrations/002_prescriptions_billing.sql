-- Upgrade an existing HospitalDB (created before medicines, billing types and hashed PINs).
-- Safe to run more than once. A fresh install does not need this: database/schema.sql already includes it.
USE HospitalDB;
GO

-- Hashed patient PINs (the old plaintext column is kept until each patient logs in once)
IF COL_LENGTH('Patients', 'Portal_PIN_Hash') IS NULL ALTER TABLE Patients ADD Portal_PIN_Hash NVARCHAR(100) NULL;
GO
IF EXISTS (SELECT 1 FROM sys.default_constraints dc
           JOIN sys.columns c ON c.default_object_id = dc.object_id
           WHERE dc.parent_object_id = OBJECT_ID('Patients') AND c.name = 'Portal_PIN')
BEGIN
    DECLARE @dc NVARCHAR(200) = (SELECT dc.name FROM sys.default_constraints dc
        JOIN sys.columns c ON c.default_object_id = dc.object_id
        WHERE dc.parent_object_id = OBJECT_ID('Patients') AND c.name = 'Portal_PIN');
    EXEC('ALTER TABLE Patients DROP CONSTRAINT ' + @dc);
END
GO

-- Medicine catalogue
IF OBJECT_ID('Medicines', 'U') IS NULL
CREATE TABLE Medicines (
    Medicine_ID INT IDENTITY(1,1) PRIMARY KEY,
    Name NVARCHAR(150) NOT NULL,
    Generic_Name NVARCHAR(150),
    Form NVARCHAR(30) NOT NULL DEFAULT 'Tablet' CHECK (Form IN ('Tablet','Capsule','Syrup','Injection','Drops','Cream','Inhaler','Other')),
    Strength NVARCHAR(50),
    Unit_Price DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Is_Active BIT NOT NULL DEFAULT 1,
    CONSTRAINT UQ_Medicine UNIQUE (Name, Strength, Form)
);
GO

IF COL_LENGTH('Prescription_Items', 'Medicine_ID') IS NULL
BEGIN
    ALTER TABLE Prescription_Items ADD Medicine_ID INT NULL;
    ALTER TABLE Prescription_Items ADD CONSTRAINT FK_PItems_Medicine FOREIGN KEY (Medicine_ID) REFERENCES Medicines(Medicine_ID);
END
GO
IF COL_LENGTH('Prescription_Items', 'Quantity') IS NULL
    ALTER TABLE Prescription_Items ADD Quantity INT NOT NULL CONSTRAINT DF_PItems_Qty DEFAULT 1;
GO
IF COL_LENGTH('Prescription_Items', 'Unit_Price') IS NULL
    ALTER TABLE Prescription_Items ADD Unit_Price DECIMAL(10,2) NOT NULL CONSTRAINT DF_PItems_Price DEFAULT 0;
GO
IF COL_LENGTH('Prescription_Items', 'Line_Total') IS NULL
    ALTER TABLE Prescription_Items ADD Line_Total AS (Quantity * Unit_Price) PERSISTED;
GO

-- Billing types
IF COL_LENGTH('Billing', 'Billing_Type') IS NULL
BEGIN
    ALTER TABLE Billing ADD Billing_Type NVARCHAR(30) NOT NULL CONSTRAINT DF_Billing_Type DEFAULT 'Admission';
    ALTER TABLE Billing ADD CONSTRAINT CK_Billing_Type CHECK (Billing_Type IN ('Consultation','Admission','Pharmacy','Lab','Procedure','Emergency'));
END
GO
IF COL_LENGTH('Billing', 'Prescription_ID') IS NULL
BEGIN
    ALTER TABLE Billing ADD Prescription_ID INT NULL;
    ALTER TABLE Billing ADD CONSTRAINT FK_Billing_Prescription FOREIGN KEY (Prescription_ID) REFERENCES Prescriptions(Prescription_ID);
END
GO
-- Existing bills created from an appointment are consultations
UPDATE Billing SET Billing_Type = 'Consultation' WHERE Appointment_ID IS NOT NULL AND Admission_ID IS NULL AND Billing_Type = 'Admission';
GO

IF OBJECT_ID('Bill_Items', 'U') IS NULL
CREATE TABLE Bill_Items (
    Item_ID INT IDENTITY(1,1) PRIMARY KEY,
    Bill_ID INT NOT NULL,
    Category NVARCHAR(30) NOT NULL CHECK (Category IN ('Room','Doctor','Equipment','Medicine','Lab','Procedure','Other')),
    Description NVARCHAR(200) NOT NULL,
    Quantity INT NOT NULL DEFAULT 1 CHECK (Quantity > 0),
    Unit_Price DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (Unit_Price >= 0),
    Line_Total AS (Quantity * Unit_Price) PERSISTED,
    FOREIGN KEY (Bill_ID) REFERENCES Billing(Bill_ID) ON DELETE CASCADE
);
GO

IF OBJECT_ID('Payments', 'U') IS NULL
CREATE TABLE Payments (
    Payment_ID INT IDENTITY(1,1) PRIMARY KEY,
    Bill_ID INT NOT NULL,
    Amount DECIMAL(10,2) NOT NULL CHECK (Amount > 0),
    Method NVARCHAR(20) NOT NULL CHECK (Method IN ('Cash','Card','Insurance','Online')),
    Paid_At DATETIME NOT NULL DEFAULT GETDATE(),
    Received_By NVARCHAR(100),
    FOREIGN KEY (Bill_ID) REFERENCES Billing(Bill_ID)
);
GO

-- Backfill line items for old bills from their charge columns
INSERT INTO Bill_Items (Bill_ID, Category, Description, Quantity, Unit_Price)
SELECT b.Bill_ID, v.Category, v.Description, 1, v.Amount
FROM Billing b
CROSS APPLY (VALUES
    ('Room', 'Room charges', b.Room_Charges),
    ('Doctor', 'Doctor charges', b.Doctor_Charges),
    ('Equipment', 'Equipment charges', b.Equipment_Charges),
    ('Medicine', 'Medicine charges', b.Medicine_Charges),
    ('Lab', 'Lab charges', b.Lab_Charges),
    ('Other', 'Other charges', b.Other_Charges)) v(Category, Description, Amount)
WHERE v.Amount > 0 AND NOT EXISTS (SELECT 1 FROM Bill_Items i WHERE i.Bill_ID = b.Bill_ID);
GO

PRINT 'Migration 002 applied. Re-run the CREATE OR ALTER PROCEDURE blocks from schema.sql (sp_GenerateBill, sp_GetPatientPortal, sp_GetCompletePatientProfile) and insert the Medicines seed rows.';
GO
