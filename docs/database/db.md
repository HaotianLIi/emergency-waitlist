# Hospital Triage Database Design

Author: Haotian Li (040961243)
Course: CST3106, Lab 11 (database design), PostgreSQL version for Lab 12 and Assignment 3
Team members: Haotian Li, Manzar Shahaan, Jamal Stlewis

This database stores the data for the Hospital Triage app:

1. A patient arrives at the triage desk. Staff look the person up by health card number (or name and date of birth). If they have been here before, staff can see their allergies, medical notes and past visits. If not, staff create a new patient.
2. Staff start a **visit**: they set the CTAS level, and the app creates a 3-letter code that staff give to the patient.
3. The patient registers on their phone with the code, picks their injuries and rates their pain.
4. Staff watch the queue, change the level if needed, and close the visit with treatment notes; the status advances from **active** to **in_progress** to **inactive**.

A person is stored **once** in `PATIENTS`. Every trip to the emergency department is a new row in `VISITS`, so `VISITS` is the patient history. The next time the same person comes in, staff see what happened before and can treat them more accurately.

Database: PostgreSQL (as in Lab 12). The full `CREATE TABLE` script with sample data is in [`schema.sql`](schema.sql). Today's sample visits are timed relative to `NOW()`, so the queue looks the same whenever the script is run. The two sample staff accounts (`dana.morgan@hospital.example`, `ken.ito@hospital.example`) both use the demo password `triage123`.

![Database Schema](schema.png)

## 1. Entities

| Entity | What it stores | One row is |
|---|---|---|
| `PATIENTS` | Personal and medical details that stay the same between visits: health card number, name, date of birth, allergies, medical notes | One person |
| `VISITS` | Everything about one trip to the emergency department: CTAS level, 3-letter code, pain level, status, times, treatment notes | One visit (the patient history) |
| `PRIORITIES` | The five CTAS levels and the target time to see a doctor for each | One CTAS level |
| `STAFF` | Triage staff who sign in to the staff pages | One staff member |
| `INJURY_TYPES` | The injury categories shown as checkboxes on the patient page | One category |
| `VISIT_INJURIES` | Which injuries the patient selected on a visit | One injury selected on one visit |
| `LEVEL_CHANGES` | Every change to a visit's CTAS level: who changed it, from what, to what, and when | One level change |

## 2. Attributes

Abbreviations: **PK** primary key, **FK** foreign key, **NN** NOT NULL, **UQ** UNIQUE.

### PATIENTS

| Attribute | Type | Constraints | Description |
|---|---|---|---|
| `patient_id` | SERIAL | PK | Unique ID of the person |
| `health_card_number` | VARCHAR(20) | UQ, NULL allowed | Health insurance card number, used to find returning patients. NULL if the person has no card (e.g. a visitor from another country) |
| `full_name` | VARCHAR(100) | NN | First and last name |
| `date_of_birth` | DATE | NN | Used to tell apart patients with the same name; age is calculated from it |
| `phone` | VARCHAR(20) | NULL allowed | Optional contact number |
| `allergies` | VARCHAR(255) | NULL allowed | Known allergies, e.g. "Penicillin" |
| `medical_notes` | TEXT | NULL allowed | Long-term conditions, e.g. "Asthma" |
| `created_at` | TIMESTAMPTZ | NN, DEFAULT NOW() | When the person was first added |

### VISITS

| Attribute | Type | Constraints | Description |
|---|---|---|---|
| `visit_id` | SERIAL | PK | Unique ID of the visit |
| `ctas_level` | SMALLINT | FK → `PRIORITIES.ctas_level`, NN | Current priority of this visit |
| `patient_id` | INT | FK → `PATIENTS.patient_id`, NN | Who the visit is for |
| `added_by` | INT | FK → `STAFF.staff_id`, NN | Staff member who started the visit |
| `code` | CHAR(3) | NN, CHECK 3 capital letters (A–Z), indexed | Code the patient uses to register and to see their wait |
| `pain_level` | SMALLINT | NULL allowed, CHECK 0–10 | Pain the patient reported (0 = no pain). NULL until the patient registers |
| `status` | VARCHAR(11) | NN, DEFAULT 'active', CHECK 'active' / 'in_progress' / 'inactive' | Current workflow state; advances from active to in_progress to inactive |
| `registered_at` | TIMESTAMPTZ | NN, DEFAULT NOW() | When the visit was registered; the wait is measured from here |
| `closed_at` | TIMESTAMPTZ | NULL allowed | Stays NULL while the visit is open; set when the visit is marked inactive |
| `treatment_notes` | TEXT | NULL allowed | What was found and done; shown on the person's next visit |

### PRIORITIES

| Attribute | Type | Constraints | Description |
|---|---|---|---|
| `ctas_level` | SMALLINT | PK, CHECK 1–5 | CTAS level, 1 = most severe |
| `name` | VARCHAR(30) | NN, UQ | Resuscitation, Emergent, Urgent, Less urgent, Non-urgent |
| `target_minutes` | INT | NN, CHECK ≥ 0 | Target time to see a doctor: 0, 15, 30, 60, 120 |

### STAFF

| Attribute | Type | Constraints | Description |
|---|---|---|---|
| `staff_id` | SERIAL | PK | Unique ID of the staff member |
| `full_name` | VARCHAR(100) | NN | Name shown in the staff pages |
| `email` | VARCHAR(255) | NN, UQ | Used to sign in |
| `password_hash` | VARCHAR(255) | NN | Hashed password (bcrypt). The real password is never stored |
| `role` | VARCHAR(20) | NN, DEFAULT 'triage_nurse', CHECK 'triage_nurse' / 'charge_nurse' | Charge nurses can also create staff accounts |
| `created_at` | TIMESTAMPTZ | NN, DEFAULT NOW() | When the account was created |

### INJURY_TYPES

| Attribute | Type | Constraints | Description |
|---|---|---|---|
| `injury_type_id` | SERIAL | PK | Unique ID of the category |
| `name` | VARCHAR(30) | NN, UQ | Head, Chest, Abdominal, Limb or fracture, Bleeding, Breathing, Other |

### VISIT_INJURIES

| Attribute | Type | Constraints | Description |
|---|---|---|---|
| `visit_id` | INT | PK (part 1), FK → `VISITS.visit_id`, ON DELETE CASCADE | The visit |
| `injury_type_id` | INT | PK (part 2), FK → `INJURY_TYPES.injury_type_id` | The injury selected |

The primary key is the pair `(visit_id, injury_type_id)`, so the same injury can't be saved twice for one visit.

### LEVEL_CHANGES

| Attribute | Type | Constraints | Description |
|---|---|---|---|
| `change_id` | SERIAL | PK | Unique ID of the change |
| `visit_id` | INT | FK → `VISITS.visit_id`, NN, ON DELETE CASCADE | Visit whose level changed |
| `staff_id` | INT | FK → `STAFF.staff_id`, NN | Who changed it |
| `old_level` | SMALLINT | FK → `PRIORITIES.ctas_level`, NN | Level before the change |
| `new_level` | SMALLINT | FK → `PRIORITIES.ctas_level`, NN | Level after the change |
| `changed_at` | TIMESTAMPTZ | NN, DEFAULT NOW() | When it changed |

## 3. Relationships

| Relationship | Cardinality | Foreign key | Meaning |
|---|---|---|---|
| `PATIENTS` has `VISITS` | 1 : N | `VISITS.patient_id` | A person can have many visits (their history); each visit belongs to one person |
| `PRIORITIES` sets priority of `VISITS` | 1 : N | `VISITS.ctas_level` | Many visits can be at the same level; each visit has one level |
| `STAFF` adds `VISITS` | 1 : N | `VISITS.added_by` | A staff member starts many visits; each visit is started by one staff member |
| `VISITS` and `INJURY_TYPES` | M : N, through `VISIT_INJURIES` | `VISIT_INJURIES.visit_id`, `VISIT_INJURIES.injury_type_id` | A visit can include several injuries, and each injury type appears in many visits |
| `VISITS` has `LEVEL_CHANGES` | 1 : N | `LEVEL_CHANGES.visit_id` | A visit's level can change many times |
| `STAFF` makes `LEVEL_CHANGES` | 1 : N | `LEVEL_CHANGES.staff_id` | Each change is made by one staff member |
| `PRIORITIES` and `LEVEL_CHANGES` | 1 : N (twice) | `LEVEL_CHANGES.old_level`, `LEVEL_CHANGES.new_level` | Each change points to the level before and the level after |

In every 1 : N relationship, the primary key of the "one" side is the foreign key on the "many" side. All "many" sides are **zero or many**: a new patient has no visits yet, and most visits never change level.

## 4. Design decisions

- **Person and visit are separate tables.** Name, date of birth, health card number and allergies don't change between visits, so they are stored once. If they were in the visits table, they would be copied on every visit and could get out of sync. Keeping every visit in `VISITS` instead of deleting it is what gives the patient history.
- **Health card number is UNIQUE but can be NULL.** It is the most reliable way to recognise a returning patient, so no two people can have the same one. Some people don't have a card, so it is optional; PostgreSQL allows many NULLs in a UNIQUE column. Without a card, staff search by name and date of birth.
- **The 3-letter code is not UNIQUE.** There are only 17,576 codes, and they are reused across visits over time. The app makes sure no two *active* visits share a code. The column is indexed so the lookup is fast.
- **CTAS levels and injury types are lookup tables**, not free text. That keeps names and target times in one place, and a foreign key stops a visit from getting a level that doesn't exist.
- **Values that can be calculated are not stored** (derived attributes): age (from `date_of_birth`), time waited (now minus `registered_at`), whether a visit is over target (time waited compared with `target_minutes`), and the queue position.
- **`LEVEL_CHANGES` keeps an audit trail.** Changing a patient's priority affects their care, so the app records who changed it and when.
- **Privacy.** Health card numbers, allergies and medical notes are personal health information. Only signed-in staff can see them; the patient page only uses the code and the visit's own wait. Staff passwords are stored as hashes.
- **PostgreSQL types.** IDs are `SERIAL` (an auto-numbered integer). `status` and `role` are `VARCHAR` with a `CHECK` list instead of a separate ENUM type, so the allowed values are visible in the table itself. Times are `TIMESTAMPTZ` (with time zone), so waits come out right even if the database server runs in another time zone.
- **Table names.** This document writes them in capitals (`PATIENTS`); PostgreSQL stores them in lowercase (`patients`). Both spellings work in queries, as long as they are not in double quotes.
- **ON DELETE CASCADE** on `VISIT_INJURIES` and `LEVEL_CHANGES`: if a visit is deleted (for example, one added by mistake), its injuries and level changes are deleted with it.

## 5. How the app uses the tables

The staff queue: active visits, CTAS 1 first, then the visits that have used the largest share of their target time.

```sql
SELECT v.code, p.full_name, v.ctas_level, pr.name,
       ROUND(EXTRACT(EPOCH FROM NOW() - v.registered_at) / 60) AS minutes_waited
FROM VISITS v
JOIN PATIENTS p ON p.patient_id = v.patient_id
JOIN PRIORITIES pr ON pr.ctas_level = v.ctas_level
WHERE v.status = 'active'
ORDER BY v.ctas_level = 1 DESC,
         EXTRACT(EPOCH FROM NOW() - v.registered_at) / 60 / NULLIF(pr.target_minutes, 0) DESC,
         v.registered_at;
```

A returning patient's history, found by health card number:

```sql
SELECT v.registered_at, pr.name AS ctas_level, v.status, v.treatment_notes
FROM VISITS v
JOIN PATIENTS p ON p.patient_id = v.patient_id
JOIN PRIORITIES pr ON pr.ctas_level = v.ctas_level
WHERE p.health_card_number = '1000000002AA'
ORDER BY v.registered_at DESC;
```

With the sample data in `schema.sql`, the first query returns the five active visits in the same order as the app's queue mock-up, and the second shows Sam Patel's visit today plus his earlier visit in September.
