"use strict";

/* ==========================================================================
   queue.js, wait time rules and the patient wait endpoint, used by:
     wait.js  (patient wait-time screen)

   The staff dashboard no longer uses this file: it talks to the
   /api/admin endpoints directly.

   CONTENTS
     1. Wait estimate rules
     2. Data (the api), the only part that talks to the database
   ========================================================================== */

/* ==========================================================================
   1. WAIT ESTIMATE RULES
   ========================================================================== */

// Every visit is treated as taking exactly this long
const MINUTES_PER_PATIENT = 15;

// Position 1 is being called now (0 min). Position 2 waits 15 min,
// position 3 waits 30 min, and so on.
function estimatedMinutes(position) {
  return (position - 1) * MINUTES_PER_PATIENT;
}

/* ==========================================================================
   2. DATA, the only part that talks to the database
   ========================================================================== */

const api = {
  // PATIENT: where am I in the queue?
  //   Calls GET /api/patient/wait/:visitId and gives back
  //     { visitId, status, position, waitMinutes }  while waiting
  //     { visitId, status: "in_progress" | "closed" }  otherwise
  //   or null when the server knows no such visit.
  //   The patient page only gets its OWN details. It never receives the whole
  //   patient list, because patients must not see each other's information.
  //   The server works out the position using the queue order in db.md.
  async getWait(visitId) {
    const response = await fetch("/api/patient/wait/" + encodeURIComponent(visitId));
    if (!response.ok) return null;
    const body = await response.json();
    return body.visit;
  },
};
