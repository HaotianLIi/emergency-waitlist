// Shared: priority + wait times

const pool = require("./db");

const WAIT_MINUTES_PER_AHEAD = 15;
const WAIT_ROUND_TO = 5;

// Order: db.md section 5
const QUEUE_SQL = `
  SELECT v.visit_id, p.full_name, v.ctas_level, pr.name, pr.target_minutes,
         ROUND(EXTRACT(EPOCH FROM NOW() - v.registered_at) / 60) AS minutes_waited
  FROM VISITS v
  JOIN PATIENTS p ON p.patient_id = v.patient_id
  JOIN PRIORITIES pr ON pr.ctas_level = v.ctas_level
  WHERE v.status = 'active'
  ORDER BY v.ctas_level = 1 DESC,
           EXTRACT(EPOCH FROM NOW() - v.registered_at) / 60 / NULLIF(pr.target_minutes, 0) DESC,
           v.registered_at;
`;

async function getQueue() {
  const { rows } = await pool.query(QUEUE_SQL);
  return rows.map((row) => ({ ...row, minutes_waited: Number(row.minutes_waited) }));
}

// Position and wait estimate
async function getWait(visitId) {
  const queue = await getQueue();
  const id = Number(visitId);
  const index = queue.findIndex((row) => row.visit_id === id);
  if (index === -1) {
    return null;
  }
  const waitMinutes = Math.round((index * WAIT_MINUTES_PER_AHEAD) / WAIT_ROUND_TO) * WAIT_ROUND_TO;
  return {
    visitId: id,
    position: index + 1,
    waitMinutes,
    waitText: `about ${waitMinutes} min`
  };
}

// Over CTAS target minutes
function isOverTarget(row) {
  return row.minutes_waited > row.target_minutes;
}

module.exports = { getQueue, getWait, isOverTarget };
