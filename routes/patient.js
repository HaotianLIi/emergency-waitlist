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
  const code = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";

  if (!name || !/^[A-Z]{3}$/.test(code)) {
    return res.status(400).json({
      ok: false,
      error: "Send your name and the 3 letter code from the triage desk.",
    });
  }

  try {
    const result = await pool.query(
      "SELECT v.visit_id, v.code, v.registered_at, v.status, v.ctas_level, p.full_name FROM visits v JOIN patients p ON p.patient_id = v.patient_id WHERE v.status IN ('active', 'in_progress')",
    );

    const needle = normalizeName(name);
    const visit = result.rows.find(
      (row) => row.code === code && normalizeName(row.full_name) === needle,
    );

    if (!visit) {
      return res
        .status(401)
        .json({ ok: false, error: "No active visit matches that name and code." });
    }

    res.json({
      ok: true,
      visit: {
        visitId: visit.visit_id,
        code: visit.code,
        name: visit.full_name,
        ctasLevel: visit.ctas_level,
        status: visit.status,
        registeredAt: visit.registered_at,
      },
    });
  } catch (err) {
    console.error("Patient sign in error: ", err.message);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

module.exports = router;
