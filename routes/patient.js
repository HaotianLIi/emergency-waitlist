// Patient route: sign in, wait status

const express = require("express");
const pool = require("../db");
const { getWait } = require("../queue");

const router = express.Router();

// Forgiving name match
function normalizeName(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

router.post("/signin", async (req, res) => {
  const firstName = String(req.body?.firstName ?? "").trim();
  const lastName = String(req.body?.lastName ?? "").trim();
  const visitId = Number(req.body?.visitId);

  if (!firstName || !Number.isInteger(visitId) || visitId <= 0) {
    return res.status(400).json({
      ok: false,
      error: "Send your visit id and your first and last name from the triage desk.",
    });
  }

  try {
    const result = await pool.query(
      "SELECT v.visit_id, p.first_name, p.last_name FROM visits v JOIN patients p ON p.patient_id = v.patient_id WHERE v.visit_id = $1 AND v.status IN ('waiting', 'in_progress')",
      [visitId],
    );

    const stored = result.rows[0];

    // Compare each name column
    const matches =
      stored &&
      normalizeName(stored.first_name) === normalizeName(firstName) &&
      normalizeName(stored.last_name) === normalizeName(lastName);

    if (!matches) {
      return res
        .status(401)
        .json({ ok: false, error: "No open visit matches that visit id and name." });
    }

    res.json({ ok: true, visit: { visitId: stored.visit_id } });
  } catch (err) {
    console.error("Patient sign in error: ", err.message);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// GET /api/patient/wait/:visitId
router.get("/wait/:visitId", async (req, res) => {
  const visitId = Number(req.params.visitId);

  if (!Number.isInteger(visitId) || visitId <= 0) {
    return res
      .status(400)
      .json({ ok: false, error: "Visit id must be a positive number." });
  }

  try {
    const result = await pool.query("SELECT status FROM visits WHERE visit_id = $1", [
      visitId,
    ]);

    const visit = result.rows[0];
    if (!visit) {
      return res.status(404).json({ ok: false, error: "No visit with that id." });
    }

    if (visit.status === "waiting") {
      const wait = await getWait(visitId);
      return res.json({
        ok: true,
        visit: {
          visitId,
          status: "waiting",
          position: wait ? wait.position : null,
          waitMinutes: wait ? wait.waitMinutes : null,
        },
      });
    }

    if (visit.status === "in_progress") {
      return res.json({ ok: true, visit: { visitId, status: "in_progress" } });
    }

    return res.json({ ok: true, visit: { visitId, status: "closed" } });
  } catch (err) {
    console.error("Patient wait error: ", err.message);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

module.exports = router;
