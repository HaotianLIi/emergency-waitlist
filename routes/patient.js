// Patient route: stateless sign in

const express = require("express");
const pool = require("../db");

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
  const name = typeof req.body?.name === "string" ? req.body.name : "";
  const visitId = Number(req.body?.visitId);

  if (!name || !Number.isInteger(visitId) || visitId <= 0) {
    return res.status(400).json({
      ok: false,
      error: "Send your visit id and full name from the triage desk.",
    });
  }

  try {
    const result = await pool.query(
      "SELECT v.visit_id, p.full_name FROM visits v JOIN patients p ON p.patient_id = v.patient_id WHERE v.visit_id = $1 AND v.status IN ('active', 'in_progress')",
      [visitId],
    );

    const stored = result.rows[0];
    const needle = normalizeName(name);

    if (!stored || normalizeName(stored.full_name) !== needle) {
      return res
        .status(401)
        .json({ ok: false, error: "No active visit matches that visit id and name." });
    }

    res.json({ ok: true, visit: { visitId: stored.visit_id } });
  } catch (err) {
    console.error("Patient sign in error: ", err.message);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

module.exports = router;
