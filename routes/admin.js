// Staff (admin) API: see the queue, add patients, change level, close visits
const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../db");
const { getQueue, isOverTarget } = require("../queue");

const router = express.Router();

// No staff sign-in yet, so every action is recorded as staff member 1 (Dana Morgan)
const STAFF_ID = 1;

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

// GET /api/admin/visits/in-progress: patients currently being seen, oldest first
// Defined before the PATCH param routes, so the literal path is never swallowed
router.get("/visits/in-progress", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT v.visit_id, p.first_name, p.last_name, v.ctas_level,
              ROUND(EXTRACT(EPOCH FROM NOW() - v.registered_at) / 60) AS minutes_waited
       FROM visits v
       JOIN patients p ON p.patient_id = v.patient_id
       WHERE v.status = 'in_progress'
       ORDER BY v.registered_at`,
    );
    res.json(rows.map((row) => ({ ...row, minutes_waited: Number(row.minutes_waited) })));
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /api/admin/patients: add a patient, start a visit, return the visit id
router.post("/patients", async (req, res) => {
  const firstName = String(req.body?.firstName ?? "").trim();
  const lastName = String(req.body?.lastName ?? "").trim();
  const { dateOfBirth, healthCard, ctasLevel } = req.body;
  const level = Number(ctasLevel);
  if (!firstName || !dateOfBirth || !(level >= 1 && level <= 5)) {
    return res
      .status(400)
      .json({ error: "First name, date of birth and a CTAS level from 1 to 5 are required" });
  }

  try {
    // A health card already on file reuses that patient, so their visits stay together
    const card = (healthCard || "").trim() || null;
    const patient = await pool.query(
      `INSERT INTO patients (health_card_number, first_name, last_name, date_of_birth)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (health_card_number) DO UPDATE
       SET first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name
       RETURNING patient_id`,
      [card, firstName, lastName, dateOfBirth],
    );

    const patientId = patient.rows[0].patient_id;

    // One waiting visit per patient
    const waiting = await pool.query(
      "SELECT visit_id FROM visits WHERE patient_id = $1 AND status = 'waiting'",
      [patientId],
    );
    if (waiting.rows.length > 0) {
      return res
        .status(409)
        .json({ error: `This patient is already waiting (visit ${waiting.rows[0].visit_id})` });
    }

    const created = await pool.query(
      "INSERT INTO visits (patient_id, added_by, ctas_level) VALUES ($1, $2, $3) RETURNING visit_id",
      [patientId, STAFF_ID, level],
    );
    res.status(201).json({ visitId: created.rows[0].visit_id });
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// PATCH /api/admin/visits/:id/level: change the CTAS level (saved in level_changes)
router.patch("/visits/:id/level", async (req, res) => {
  const id = Number(req.params.id);
  const level = Number(req.body.ctasLevel);
  if (!(level >= 1 && level <= 5)) {
    return res.status(400).json({ error: "CTAS level must be 1 to 5" });
  }

  try {
    const visit = await pool.query(
      "SELECT ctas_level FROM visits WHERE visit_id = $1 AND status = 'waiting'",
      [id],
    );
    if (visit.rows.length === 0) {
      return res.status(404).json({ error: "No waiting visit with that id" });
    }

    const oldLevel = visit.rows[0].ctas_level;
    if (oldLevel !== level) {
      await pool.query("UPDATE visits SET ctas_level = $1 WHERE visit_id = $2", [level, id]);
      await pool.query(
        "INSERT INTO level_changes (visit_id, staff_id, old_level, new_level) VALUES ($1, $2, $3, $4)",
        [id, STAFF_ID, oldLevel, level],
      );
    }
    res.json({ visitId: id, ctasLevel: level });
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// PATCH /api/admin/visits/:id/see-now: move a waiting visit into a room
router.patch("/visits/:id/see-now", async (req, res) => {
  const id = Number(req.params.id);
  try {
    const result = await pool.query(
      "UPDATE visits SET status = 'in_progress' WHERE visit_id = $1 AND status = 'waiting'",
      [id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "No waiting visit with that id" });
    }
    res.json({ visitId: id, status: "in_progress" });
  } catch (err) {
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// Close an open visit (treated or left) and save a note on it
async function closeVisit(req, res, notes) {
  try {
    const result = await pool.query(
      `UPDATE visits SET status = 'closed', closed_at = NOW(), treatment_notes = $1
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
