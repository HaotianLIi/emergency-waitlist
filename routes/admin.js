// Staff (admin) API: see the queue, add patients, change level, close visits
const express = require("express");
const pool = require("../db");
const { getQueue, isOverTarget } = require("../queue");

const router = express.Router();

// No staff sign-in yet, so every action is recorded as staff member 1 (Dana Morgan)
const STAFF_ID = 1;
// No I or O: they are easy to mix up with 1 and 0
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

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

// A random 3-letter code that no waiting patient is using
async function newCode() {
  const { rows } = await pool.query("SELECT code FROM visits WHERE status = 'active'");
  const used = rows.map((row) => row.code);
  let code;
  do {
    code = "";
    for (let i = 0; i < 3; i++) {
      code += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    }
  } while (used.includes(code));
  return code;
}

// POST /api/admin/patients: add a patient, start a visit, return the code
router.post("/patients", async (req, res) => {
  const { fullName, dateOfBirth, healthCard, ctasLevel } = req.body;
  const level = Number(ctasLevel);
  if (!fullName || !dateOfBirth || !(level >= 1 && level <= 5)) {
    return res
      .status(400)
      .json({ error: "Full name, date of birth and a CTAS level from 1 to 5 are required" });
  }

  try {
    // A health card already on file reuses that patient, so their visits stay together
    const card = (healthCard || "").trim() || null;
    const patient = await pool.query(
      `INSERT INTO patients (health_card_number, full_name, date_of_birth)
       VALUES ($1, $2, $3)
       ON CONFLICT (health_card_number) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING patient_id`,
      [card, fullName.trim(), dateOfBirth],
    );

    const patientId = patient.rows[0].patient_id;

    // One waiting visit per patient
    const waiting = await pool.query(
      "SELECT code FROM visits WHERE patient_id = $1 AND status = 'active'",
      [patientId],
    );
    if (waiting.rows.length > 0) {
      return res
        .status(409)
        .json({ error: `This patient is already waiting (code ${waiting.rows[0].code})` });
    }

    const code = await newCode();
    await pool.query(
      "INSERT INTO visits (patient_id, added_by, ctas_level, code) VALUES ($1, $2, $3, $4)",
      [patientId, STAFF_ID, level, code],
    );
    res.status(201).json({ code });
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
      "SELECT ctas_level FROM visits WHERE visit_id = $1 AND status = 'active'",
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

// Close a waiting visit (treated or left) and save a note on it
async function closeVisit(req, res, notes) {
  try {
    const result = await pool.query(
      `UPDATE visits SET status = 'inactive', closed_at = NOW(), treatment_notes = $1
       WHERE visit_id = $2 AND status = 'active'`,
      [notes, Number(req.params.id)],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "No waiting visit with that id" });
    }
    res.json({ visitId: Number(req.params.id), status: "inactive" });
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
