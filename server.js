// Shared: Express, mounts routes
require("dotenv").config();

const express = require("express");
const pool = require("./db");
const path = require("path");
const adminRoutes = require("./routes/admin");


const app = express();
app.use(express.json());
app.use("/api/patient", require("./routes/patient"));
app.use(express.static(path.join(__dirname, "public")));


// Staff api
app.use("/api/admin", adminRoutes);

//List all patient
app.get("/patients", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM patients ORDER BY patient_id");
    res.json(result.rows);
  } catch(err) {
    console.error("Database error: ", err.message);
    res.status(500).json({ error: "Server error" });
  }
})


const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
