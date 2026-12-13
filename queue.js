// Shared: priority + wait times

const pool = require("./db");

const WAIT_MINUTES_PER_AHEAD = 15;
const WAIT_ROUND_TO = 5;

// Order: db.md section 5, plus pain and injuries for the staff page
const QUEUE_SQL = `
  SELECT v.visit_id, p.first_name, p.last_name, v.ctas_level, pr.name, pr.target_minutes,
         v.pain_level,
         COALESCE(string_agg(DISTINCT it.name, ', '), '') AS injuries,
         to_char(v.registered_at, 'HH24:MI') AS checked_in,
         ROUND(EXTRACT(EPOCH FROM NOW() - v.registered_at) / 60) AS minutes_waited
  FROM VISITS v
  JOIN PATIENTS p ON p.patient_id = v.patient_id
  JOIN PRIORITIES pr ON pr.ctas_level = v.ctas_level
  LEFT JOIN visit_injuries vi ON vi.visit_id = v.visit_id
  LEFT JOIN injury_types it ON it.injury_type_id = vi.injury_type_id
  WHERE v.status = 'waiting'
  GROUP BY v.visit_id, p.first_name, p.last_name, v.ctas_level, pr.name, pr.target_minutes,
           v.pain_level, v.registered_at, v.status, v.queue_position
  ORDER BY v.queue_position NULLS LAST,
           v.ctas_level,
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
  return { visitId: id, position: index + 1, waitMinutes };
}

// Over CTAS target minutes
function isOverTarget(row) {
  return row.minutes_waited > row.target_minutes;
}

module.exports = { getQueue, getWait, isOverTarget };
