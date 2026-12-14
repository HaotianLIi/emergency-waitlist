// Staff (admin) API: see the queue, add patients, change level, close visits
const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../db");
const { getQueue, isOverTarget } = require("../queue");

const router = express.Router();

// Staff id sent by the page
function staffFrom(req) {
  const id = Number(req.get("x-staff-id"));
  return Number.isInteger(id) && id >= 1 ? id : null;
}
// The hospital has four treatment rooms, 1 to 4
const ROOM_COUNT = 4;
const ROOM_LOCK_KEY = 3106;

// POST /api/admin/signin: check a staff email and password
router.post("/signin", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Enter your email and password" });
  }

  try {
    const result = await pool.query(
      "SELECT staff_id, full_name, password_hash FROM staff WHERE LOWER (email) = $1",
      [email.trim().toLowerCase()],
    );
    const staff = result.rows[0];
    if (!staff || !(await bcrypt.compare(password, staff.password_hash))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    res.json({ staffId: staff.staff_id, name: staff.full_name });
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /api/admin/patients/lookup: find a patient by health card or id number
router.get("/patients/lookup", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  if (!q) {
    return res.status(400).json({ error: "Enter a health card or id number to look up" });
  }
  try {
    const { rows } = await pool.query(
      `SELECT patient_id, health_card_number, id_number, first_name, last_name,
              to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              allergies
       FROM patients
       WHERE health_card_number = $1 OR id_number = $1
       ORDER BY patient_id`,
      [q],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "No patient found with that id" });
    }
    res.json({ patient: rows[0], matchCount: rows.length });
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /api/admin/injury-types: choices for the triage checkboxes
router.get("/injury-types", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT injury_type_id, name FROM injury_types ORDER BY injury_type_id",
    );
    res.json(rows);
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /api/admin/queue: waiting patients in priority order
router.get("/queue", async (req, res) => {
  try {
    const queue = await getQueue();
    const rows = queue.map((row, index) => ({
      ...row,
      position: index + 1,
      waitMinutes: Math.round((index * 15) / 5) * 5,
      // CTAS 1 has a target of 0 minutes, so it is never shown as over target
      overTarget: row.ctas_level > 1 && isOverTarget(row),
    }));
    res.json(rows);
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /api/admin/visits/in-progress: patients currently being seen, by room
// Defined before the PATCH param routes, so the literal path is never swallowed
router.get("/visits/in-progress", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT v.visit_id, v.room, p.first_name, p.last_name, v.ctas_level, v.pain_level,
              ROUND(EXTRACT(EPOCH FROM NOW() - v.registered_at) / 60) AS minutes_waited
       FROM visits v
       JOIN patients p ON p.patient_id = v.patient_id
       WHERE v.status = 'in_progress'
       ORDER BY v.room`,
    );
    res.json(rows.map((row) => ({ ...row, minutes_waited: Number(row.minutes_waited) })));
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /api/admin/visits: link or register a patient, then start a triaged visit
router.post("/visits", async (req, res) => {
  const body = req.body ?? {};
  const staffId = staffFrom(req);
  if (staffId === null) {
    return res.status(401).json({ error: "Sign in again" });
  }

  const level = Number(body.ctasLevel);
  if (!(Number.isInteger(level) && level >= 1 && level <= 5)) {
    return res.status(400).json({ error: "A CTAS level from 1 to 5 is required" });
  }

  const rawPain = body.painLevel;
  const painLevel =
    rawPain === undefined || rawPain === null || rawPain === "" ? null : Number(rawPain);
  if (painLevel !== null && !(Number.isInteger(painLevel) && painLevel >= 0 && painLevel <= 10)) {
    return res.status(400).json({ error: "Pain level must be 0 to 10" });
  }

  const injuryIds = Array.isArray(body.injuryIds)
    ? [...new Set(body.injuryIds.map(Number))]
    : [];
  if (injuryIds.some((id) => !Number.isInteger(id) || id < 1)) {
    return res.status(400).json({ error: "Injury ids must be positive integers" });
  }

  // Link mode expects patientId, visitor mode expects the visitor fields
  let patientId = null;
  let firstName = null;
  let lastName = null;
  let dateOfBirth = null;
  let allergies = null;
  let idValue = null;
  const isHealthCard = Boolean(body.isHealthCard);

  if (body.patientId !== undefined && body.patientId !== null && body.patientId !== "") {
    const id = Number(body.patientId);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: "A valid patient id is required" });
    }
    patientId = id;
  } else {
    firstName = String(body.firstName ?? "").trim();
    lastName = String(body.lastName ?? "").trim();
    dateOfBirth = String(body.dateOfBirth ?? "").trim();
    allergies = String(body.allergies ?? "").trim() || null;
    idValue = String(body.idValue ?? "").trim() || null;
    if (!firstName || !lastName) {
      return res.status(400).json({ error: "First and last name are required" });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
      return res.status(400).json({ error: "Date of birth must be YYYY-MM-DD" });
    }
  }

  const client = await pool.connect();
  let ended = false;
  try {
    await client.query("BEGIN");

    if (injuryIds.length > 0) {
      const unique = [...new Set(injuryIds)];
      const known = await client.query(
        "SELECT COUNT(*)::int AS found FROM injury_types WHERE injury_type_id = ANY($1::int[])",
        [unique],
      );
      if (known.rows[0].found !== unique.length) {
        await client.query("ROLLBACK");
        ended = true;
        return res.status(400).json({ error: "Unknown injury type" });
      }
    }

    if (patientId !== null) {
      const found = await client.query(
        "SELECT patient_id FROM patients WHERE patient_id = $1",
        [patientId],
      );
      if (found.rows.length === 0) {
        await client.query("ROLLBACK");
        ended = true;
        return res.status(404).json({ error: "No patient found with that id" });
      }
    } else if (idValue !== null && isHealthCard) {
      // A health card already on file reuses that patient row
      const existing = await client.query(
        "SELECT patient_id FROM patients WHERE health_card_number = $1",
        [idValue],
      );
      if (existing.rows.length > 0) {
        patientId = existing.rows[0].patient_id;
      }
    }

    if (patientId === null) {
      const created = await client.query(
        `INSERT INTO patients (health_card_number, id_number, first_name, last_name, date_of_birth, allergies)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING patient_id`,
        [
          isHealthCard ? idValue : null,
          isHealthCard ? null : idValue,
          firstName,
          lastName,
          dateOfBirth,
          allergies,
        ],
      );
      patientId = created.rows[0].patient_id;
    }

    // One waiting visit per patient
    const waiting = await client.query(
      "SELECT visit_id FROM visits WHERE patient_id = $1 AND status = 'waiting'",
      [patientId],
    );
    if (waiting.rows.length > 0) {
      await client.query("ROLLBACK");
      ended = true;
      return res
        .status(409)
        .json({ error: `This patient is already waiting (visit ${waiting.rows[0].visit_id})` });
    }

    // Lock the waiting rows so two arrivals can't take the same place
    await client.query("SELECT visit_id FROM visits WHERE status = 'waiting' FOR UPDATE");

    // Place: ahead of the first patient who is less urgent, else the bottom
    const spot = await client.query(
      `SELECT COALESCE(
         (SELECT MIN(queue_position) FROM visits WHERE status = 'waiting' AND ctas_level > $1),
         (SELECT COALESCE(MAX(queue_position), 0) + 1 FROM visits WHERE status = 'waiting')
       ) AS place`,
      [level],
    );
    const place = spot.rows[0].place;

    // Everyone from that place down moves back one
    await client.query(
      "UPDATE visits SET queue_position = queue_position + 1 WHERE status = 'waiting' AND queue_position >= $1",
      [place],
    );
    const visit = await client.query(
      `INSERT INTO visits (patient_id, added_by, ctas_level, pain_level, queue_position)
       VALUES ($1, $2, $3, $4, $5) RETURNING visit_id`,
      [patientId, staffId, level, painLevel, place],
    );
    const visitId = visit.rows[0].visit_id;

    for (const injuryId of injuryIds) {
      await client.query(
        "INSERT INTO visit_injuries (visit_id, injury_type_id) VALUES ($1, $2)",
        [visitId, injuryId],
      );
    }

    await client.query("COMMIT");
    ended = true;
    res.status(201).json({ visitId });
  } catch (err) {
    console.error("Database error:", err.message);
    if (!ended) {
      await client.query("ROLLBACK").catch(() => {});
    }
    res.status(500).json({ error: "Server error" });
  } finally {
    client.release();
  }
});

// PATCH /api/admin/visits/:id/level: change the CTAS level
router.patch("/visits/:id/level", async (req, res) => {
  const id = Number(req.params.id);
  const level = Number(req.body.ctasLevel);
  if (!(level >= 1 && level <= 5)) {
    return res.status(400).json({ error: "CTAS level must be 1 to 5" });
  }

  try {
    const result = await pool.query(
      "UPDATE visits SET ctas_level = $1 WHERE visit_id = $2 AND status = 'waiting'",
      [level, id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "No waiting visit with that id" });
    }
    res.json({ visitId: id, ctasLevel: level });
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// PATCH /api/admin/visits/:id/move: swap places with the row above or below
router.patch("/visits/:id/move", async (req, res) => {
  const id = Number(req.params.id);
  const direction = req.body.direction;
  if (direction !== "up" && direction !== "down") {
    return res.status(400).json({ error: "Direction must be up or down" });
  }
  if (!(Number.isInteger(id) && id >= 1)) {
    return res.status(400).json({ error: "A valid visit id is required" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Freeze the queue order
    const waiting = await client.query(
      `SELECT visit_id, queue_position FROM visits
       WHERE status = 'waiting'
       ORDER BY queue_position NULLS LAST, ctas_level, registered_at
       FOR UPDATE`,
    );
    const rows = waiting.rows;
    const index = rows.findIndex((row) => row.visit_id === id);
    if (index === -1) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "No waiting visit with that id" });
    }
    const neighbour = direction === "up" ? index - 1 : index + 1;
    const pastTop = neighbour < 0;
    const pastBottom = neighbour >= rows.length;
    if (pastTop || pastBottom) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: pastTop ? "Already at the top" : "Already at the bottom",
      });
    }

    // Swap position values
    const visit = rows[index];
    const other = rows[neighbour];
    await client.query("UPDATE visits SET queue_position = $1 WHERE visit_id = $2", [
      other.queue_position,
      visit.visit_id,
    ]);
    await client.query("UPDATE visits SET queue_position = $1 WHERE visit_id = $2", [
      visit.queue_position,
      other.visit_id,
    ]);
    await client.query("COMMIT");
    res.json({ visitId: id, queuePosition: other.queue_position });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  } finally {
    client.release();
  }
});

// PATCH /api/admin/visits/:id/see-now: move a waiting visit into a room
router.patch("/visits/:id/see-now", async (req, res) => {
  const id = Number(req.params.id);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Lock the visit row
    const found = await client.query(
      "SELECT status FROM visits WHERE visit_id = $1 FOR UPDATE",
      [id],
    );
    if (found.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "No waiting visit with that id" });
    }
    if (found.rows[0].status === "in_progress") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "That visit is already in a room" });
    }
    // Serialise room assignment
    await client.query("SELECT pg_advisory_xact_lock($1)", [ROOM_LOCK_KEY]);
    // Lock occupied rooms
    const taken = await client.query(
      "SELECT room FROM visits WHERE status = 'in_progress' AND room IS NOT NULL FOR UPDATE",
    );
    if (taken.rows.length >= ROOM_COUNT) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "All rooms are full" });
    }
    // Lowest free room
    const used = taken.rows.map((row) => row.room);
    let room = 1;
    while (used.includes(room)) room += 1;
    const result = await client.query(
      "UPDATE visits SET status = 'in_progress', room = $2, queue_position = NULL WHERE visit_id = $1 AND status = 'waiting'",
      [id, room],
    );
    if (result.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "No waiting visit with that id" });
    }
    await client.query("COMMIT");
    res.json({ visitId: id, status: "in_progress", room });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  } finally {
    client.release();
  }
});

// Close an open visit (treated or left) and save a note on it
async function closeVisit(req, res, notes) {
  try {
    const result = await pool.query(
      `UPDATE visits SET status = 'closed', room = NULL, queue_position = NULL, closed_at = NOW(), treatment_notes = $1
       WHERE visit_id = $2 AND status IN ('waiting', 'in_progress')`,
      [notes, Number(req.params.id)],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "No open visit with that id" });
    }
    res.json({ visitId: Number(req.params.id), status: "closed" });
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
}

// PATCH /api/admin/visits/:id/treated: body { notes }
router.patch("/visits/:id/treated", (req, res) => {
  const notes = (req.body.notes || "").trim() || "Treated.";
  closeVisit(req, res, notes);
});

// PATCH /api/admin/visits/:id/left: the patient left without being seen
router.patch("/visits/:id/left", (req, res) => {
  closeVisit(req, res, "Left without being seen.");
});

module.exports = router;
