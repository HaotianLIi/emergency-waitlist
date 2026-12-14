-- reset demo data
-- needs schema.sql first
-- safe to rerun

BEGIN;

-- clear all
TRUNCATE visit_injuries, injury_types, visits, patients, staff, priorities
    RESTART IDENTITY CASCADE;

-- triage levels
INSERT INTO priorities (ctas_level, name, target_minutes) VALUES
    (1, 'Resuscitation', 0),
    (2, 'Emergent', 15),
    (3, 'Urgent', 30),
    (4, 'Less urgent', 60),
    (5, 'Non-urgent', 120);

-- injury list
INSERT INTO injury_types (name) VALUES
    ('Head'), ('Chest'), ('Abdominal'), ('Limb or fracture'),
    ('Bleeding'), ('Breathing'), ('Other');

-- staff, password triage123
INSERT INTO staff (full_name, email, password_hash, role) VALUES
    ('Frankie Li', 'Frankie.Li@hospital.ca', '$2b$10$WEZdSC8ex81Ag9JCfOuFbu0fza0M3tdh1pDJJQrtPcaR/HbtRa.7m', 'charge_nurse'),
    ('Manzar', 'Manzar@hospital.ca', '$2b$10$aD0Xm3k2ckXHI1jcSoDbXew0P9C715JD4yaHRREWky/H1uGJUb98G', 'triage_nurse');

-- patients, 1 to 6 have visits
INSERT INTO patients (health_card_number, id_number, first_name, last_name, date_of_birth, allergies) VALUES
    ('1000000001AA', NULL,        'Alex',   'Chen',   '1961-04-12', 'Penicillin'),
    ('1000000003AA', NULL,        'Maria',  'Lopez',  '1978-01-25', NULL),
    (NULL,           'V-2291441', 'Jordan', 'Lee',    '2001-06-30', NULL),
    ('1000000005AA', NULL,        'Priya',  'Singh',  '1995-12-08', 'Latex'),
    ('1000000002AA', NULL,        'Sam',    'Patel',  '1990-09-03', NULL),
    (NULL,           'V-1073762', 'Noor',   'Haddad', '1987-03-19', NULL),
    ('1000000042AA', NULL,        'Riley',  'Morgan', '1984-07-14', NULL),
    ('1000000043AA', NULL,        'Casey',  'Wu',     '1999-02-21', NULL);

-- waiting queue, positions 1 to 5
-- Jordan and Priya over target
INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, queue_position, registered_at) VALUES
    (1, 2, 1, 9, 1, NOW() - INTERVAL '2 minutes'),
    (3, 1, 2, 8, 2, NOW() - INTERVAL '20 minutes'),
    (4, 2, 3, 4, 3, NOW() - INTERVAL '40 minutes'),
    (5, 2, 4, 6, 4, NOW() - INTERVAL '75 minutes'),
    (2, 1, 5, 2, 5, NOW() - INTERVAL '30 minutes');

-- Noor in room 1
INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, status, room, registered_at) VALUES
    (6, 1, 3, 3, 'in_progress', 1, NOW() - INTERVAL '25 minutes');

-- history, Sam
INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, status, registered_at, closed_at, treatment_notes) VALUES
    (5, 1, 4, 5, 'closed',
     NOW() - INTERVAL '3 days',
     NOW() - INTERVAL '3 days' + INTERVAL '70 minutes',
     'Sprained right ankle. X-ray clear. Brace and rest.');

-- history, Riley
INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, status, registered_at, closed_at, treatment_notes) VALUES
    (7, 2, 3, 4, 'closed',
     NOW() - INTERVAL '2 days',
     NOW() - INTERVAL '2 days' + INTERVAL '55 minutes',
     'Laceration left forearm. Sutured. Tetanus up to date.');

-- injuries today
INSERT INTO visit_injuries (visit_id, injury_type_id) VALUES
    (1, 4),
    (2, 2), (2, 6),
    (3, 4),
    (4, 3),
    (5, 4), (5, 5),
    (6, 7);

COMMIT;

-- verify fresh times
SELECT visit_id, status, queue_position,
       round(extract(epoch from now() - registered_at) / 60) AS minutes_waited
FROM visits
ORDER BY visit_id;
