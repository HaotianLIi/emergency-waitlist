-- Hospital Triage database (CST3106 Lab 11 design, PostgreSQL version for Lab 12 and Assignment 3)
-- PostgreSQL 14+
-- Run this while connected to the emergency_waitlist database
-- (pgAdmin: right-click emergency_waitlist > Query Tool, paste, run;
--  or: psql -U postgres -d emergency_waitlist -f docs/database/schema.sql).
-- It can be run again at any time: it drops the tables first and reloads the sample data.

DROP TABLE IF EXISTS level_changes, visit_injuries, injury_types, visits, patients, staff, priorities CASCADE;

-- CTAS levels (Canadian Triage and Acuity Scale)
CREATE TABLE priorities (
    ctas_level SMALLINT PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE,
    target_minutes INT NOT NULL,
    CHECK (ctas_level BETWEEN 1 AND 5),
    CHECK (target_minutes >= 0)
);

-- Triage staff who sign in to the staff pages
CREATE TABLE staff (
    staff_id SERIAL PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'triage_nurse',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (role IN ('triage_nurse', 'charge_nurse'))
);

-- A person, stored once and reused on every visit
CREATE TABLE patients (
    patient_id SERIAL PRIMARY KEY,
    health_card_number VARCHAR(20) UNIQUE,
    id_number VARCHAR(30),
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL,
    date_of_birth DATE NOT NULL,
    phone VARCHAR(20),
    allergies VARCHAR(255),
    medical_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One row per emergency visit: this table is the patient history
CREATE TABLE visits (
    visit_id SERIAL PRIMARY KEY,
    ctas_level SMALLINT NOT NULL REFERENCES priorities(ctas_level),
    patient_id INT NOT NULL REFERENCES patients(patient_id),
    added_by INT NOT NULL REFERENCES staff(staff_id),
    pain_level SMALLINT,
    status VARCHAR(11) NOT NULL DEFAULT 'waiting',
    room SMALLINT,
    queue_position INT,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    treatment_notes TEXT,
    CHECK (pain_level BETWEEN 0 AND 10),
    CHECK (status IN ('waiting', 'in_progress', 'closed')),
    CHECK (room IS NULL OR room BETWEEN 1 AND 4),
    CHECK ((status = 'in_progress') = (room IS NOT NULL)),
    CHECK ((status = 'waiting') = (queue_position IS NOT NULL))
);

-- One patient per room
CREATE UNIQUE INDEX visits_one_per_room ON visits (room) WHERE status = 'in_progress';

-- Injury categories shown as checkboxes on the patient page
CREATE TABLE injury_types (
    injury_type_id SERIAL PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE
);

-- Which injuries the patient selected on a visit (many-to-many)
CREATE TABLE visit_injuries (
    visit_id INT NOT NULL REFERENCES visits(visit_id) ON DELETE CASCADE,
    injury_type_id INT NOT NULL REFERENCES injury_types(injury_type_id),
    PRIMARY KEY (visit_id, injury_type_id)
);

-- Every CTAS level change during a visit (who changed what, and when)
CREATE TABLE level_changes (
    change_id SERIAL PRIMARY KEY,
    visit_id INT NOT NULL REFERENCES visits(visit_id) ON DELETE CASCADE,
    staff_id INT NOT NULL REFERENCES staff(staff_id),
    old_level SMALLINT NOT NULL REFERENCES priorities(ctas_level),
    new_level SMALLINT NOT NULL REFERENCES priorities(ctas_level),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sample data (all names and numbers are made up)
INSERT INTO priorities (ctas_level, name, target_minutes) VALUES
    (1, 'Resuscitation', 0),
    (2, 'Emergent', 15),
    (3, 'Urgent', 30),
    (4, 'Less urgent', 60),
    (5, 'Non-urgent', 120);

INSERT INTO injury_types (name) VALUES
    ('Head'), ('Chest'), ('Abdominal'), ('Limb or fracture'),
    ('Bleeding'), ('Breathing'), ('Other');

-- Demo staff accounts. Password for both: triage123 (stored as a bcrypt hash, cost 10).
-- Change these before using the app anywhere real.
INSERT INTO staff (full_name, email, password_hash, role) VALUES
    ('Dana Morgan', 'dana.morgan@hospital.example', '$2b$10$WEZdSC8ex81Ag9JCfOuFbu0fza0M3tdh1pDJJQrtPcaR/HbtRa.7m', 'charge_nurse'),
    ('Ken Ito', 'ken.ito@hospital.example', '$2b$10$aD0Xm3k2ckXHI1jcSoDbXew0P9C715JD4yaHRREWky/H1uGJUb98G', 'triage_nurse');

INSERT INTO patients (health_card_number, id_number, first_name, last_name, date_of_birth, allergies, medical_notes) VALUES
    ('1000000001AA', NULL,        'Alex',   'Chen',   '1961-04-12', 'Penicillin', 'Heart condition'),
    ('1000000002AA', NULL,        'Sam',    'Patel',  '1990-09-03', NULL, NULL),
    ('1000000003AA', NULL,        'Maria',  'Lopez',  '1978-01-25', NULL, 'Asthma'),
    (NULL,           'V-2291441', 'Jordan', 'Lee',    '2001-06-30', NULL, NULL),
    ('1000000005AA', NULL,        'Priya',  'Singh',  '1995-12-08', 'Latex', NULL),
    (NULL,           'V-1073762', 'Noor',   'Haddad', '1987-03-19', NULL, NULL);

-- Sam Patel's earlier visit (history)
INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, status, registered_at, closed_at, treatment_notes) VALUES
    (2, 1, 4, 5, 'closed', '2026-09-14 10:05:00-04', '2026-09-14 11:20:00-04', 'Sprained right ankle. X-ray clear. Brace and rest.');

-- Today's visits use times relative to NOW(), so the queue looks the same whenever you run this script
-- queue_position: CTAS order, registration ties
INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, queue_position, registered_at)
VALUES
    (1, 1, 1, 9, 1, NOW() - INTERVAL '2 minutes'),
    (2, 2, 4, 6, 4, NOW() - INTERVAL '75 minutes'),
    (3, 2, 2, 8, 2, NOW() - INTERVAL '18 minutes'),
    (4, 1, 3, 4, 3, NOW() - INTERVAL '12 minutes'),
    (5, 2, 5, 2, 5, NOW() - INTERVAL '30 minutes');

-- Noor Haddad being seen
INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, status, room, registered_at)
VALUES (6, 1, 3, 3, 'in_progress', 1, NOW() - INTERVAL '30 minutes');

INSERT INTO visit_injuries (visit_id, injury_type_id) VALUES
    (1, 4),
    (2, 2), (2, 6),
    (3, 4),
    (4, 3),
    (5, 4), (5, 5),
    (6, 7);

INSERT INTO level_changes (visit_id, staff_id, old_level, new_level, changed_at) VALUES
    (4, 1, 3, 2, NOW() - INTERVAL '15 minutes');
