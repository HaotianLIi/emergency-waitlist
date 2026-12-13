"use strict";

/* ==========================================================================
   queue.js — the queue rules and the data, shared by:
     dashboard.js  (staff dashboard)
     wait.js       (patient wait-time screen)

   Both pages load this file FIRST, so they always agree on who is next.
   If you change how the queue is ordered, change it here, once.

   CONTENTS
     1. CTAS levels and queue rules
     2. Data (the api) – the ONLY part that talks to the database
   ========================================================================== */

/* ==========================================================================
   1. CTAS LEVELS AND QUEUE RULES
   ========================================================================== */
const LEVELS = {
  1: { name: "Resuscitation", target: 0 }, // target = minutes the patient should wait at most
  2: { name: "Emergent", target: 15 },
  3: { name: "Urgent", target: 30 },
  4: { name: "Less urgent", target: 60 },
  5: { name: "Non-urgent", target: 120 },
};
const LEVEL_NUMBERS = Object.keys(LEVELS).map(Number); // [1, 2, 3, 4, 5]

// Every visit is treated as taking exactly this long
const MINUTES_PER_PATIENT = 15;

// The order patients will be seen: most urgent CTAS level first,
// then whoever checked in first.
function sortQueue(list) {
  return [...list].sort(function (a, b) {
    return a.level - b.level || a.checkedIn - b.checkedIn;
  });
}

// Everyone who is waiting to be seen, in order (the dashboard's waiting room)
function waitingQueue(patients) {
  return sortQueue(patients.filter((p) => p.status === "waiting"));
}

// Position 1 is being called now (0 min). Position 2 waits 15 min,
// position 3 waits 30 min, and so on.
function estimatedMinutes(position) {
  return (position - 1) * MINUTES_PER_PATIENT;
}

/* ==========================================================================
   2. DATA — change this section when you connect the SQL database.

   Each patient is an object like this:
     id         number           unique id
     firstName  text             given name
     lastName   text             family name, may be empty
     checkedIn  Date             when the patient checked in
     pain       number 0-10
     injuries   array of text    e.g. ["Chest", "Respiratory"]
     level      1-5 or null      null = no CTAS level yet
     status     "awaiting"       checked in, no level yet
                "waiting"        has a level, waiting to be seen
                "treated"        finished
                "left"           left without being seen
   ========================================================================== */

// --- Sample data, so the pages work before the database is connected ------
function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60000);
}

// Join the name parts
function displayName(patient) {
  return (patient.firstName + " " + patient.lastName).trim();
}

const samplePatients = [
  {
    id: 1,
    firstName: "Alex",
    lastName: "Chen",
    checkedIn: minutesAgo(2),
    pain: 9,
    injuries: ["Chest", "Respiratory"],
    level: 1,
    status: "waiting",
  },
  {
    id: 2,
    firstName: "Sam",
    lastName: "Patel",
    checkedIn: minutesAgo(75),
    pain: 6,
    injuries: ["Limb or fracture"],
    level: 4,
    status: "waiting",
  },
  {
    id: 3,
    firstName: "Maria",
    lastName: "Lopez",
    checkedIn: minutesAgo(18),
    pain: 8,
    injuries: ["Abdominal"],
    level: 2,
    status: "waiting",
  },
  {
    id: 4,
    firstName: "Jordan",
    lastName: "Lee",
    checkedIn: minutesAgo(12),
    pain: 4,
    injuries: ["Limb or fracture", "Bleeding"],
    level: 3,
    status: "waiting",
  },
  {
    id: 5,
    firstName: "Priya",
    lastName: "Singh",
    checkedIn: minutesAgo(30),
    pain: 2,
    injuries: ["Other"],
    level: 5,
    status: "waiting",
  },
  {
    id: 6,
    firstName: "Chris",
    lastName: "Wong",
    checkedIn: minutesAgo(8),
    pain: 7,
    injuries: ["Head"],
    level: null,
    status: "awaiting",
  },
  {
    id: 7,
    firstName: "Ana",
    lastName: "Silva",
    checkedIn: minutesAgo(5),
    pain: 3,
    injuries: ["Limb or fracture"],
    level: null,
    status: "awaiting",
  },
];

// --- The things the pages ask the database to do ---------------------------
// Right now they use the sample list above. To use your real database, make
// each function call your server with fetch() instead. For example:
//
//   async getPatients() {
//     const response = await fetch("/api/admin/queue");
//     const rows = await response.json();
//     return rows.map(function (row) {
//       return {
//         id: row.visit_id,
//         firstName: row.first_name,
//         lastName: row.last_name,
//         checkedIn: new Date(row.registered_at),   // match YOUR columns
//         pain: row.pain_level,
//         injuries: row.injuries.split(","),
//         level: row.ctas_level,
//         status: row.status,
//       };
//     });
//   },
//
//   async setLevel(id, level) {
//     await fetch("/api/admin/visits/" + id + "/level", {
//       method: "PATCH",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ ctasLevel: level }),
//     });
//   },
//
//   async getWait(visitId) {
//     const response = await fetch("/api/patient/wait/" + visitId);
//     if (response.status === 404) return null;
//     const body = await response.json();
//     return body.visit;     // { visitId, status, position?, waitMinutes? }
//   },
const api = {
  // STAFF: get every patient who is checked in and not finished yet
  async getPatients() {
    return samplePatients;
  },

  // STAFF: give a patient a CTAS level and move them to the waiting room
  async setLevel(id, level) {
    const patient = samplePatients.find((p) => p.id === id);
    patient.level = level;
    patient.status = "waiting";
  },

  // STAFF: mark a patient as "treated" or "left"
  async setStatus(id, status) {
    const patient = samplePatients.find((p) => p.id === id);
    patient.status = status;
  },

  // PATIENT: where am I in the queue?
  //   Calls GET /api/patient/wait/:visitId and gives back
  //     { visitId, status, position, waitMinutes }  while waiting
  //     { visitId, status: "in_progress" | "closed" }  otherwise
  //   or null when the server knows no such visit.
  //   The patient page only gets its OWN details. It never receives the whole
  //   patient list, because patients must not see each other's information.
  //   The server works out the position using the same order as sortQueue().
  async getWait(visitId) {
    const response = await fetch("/api/patient/wait/" + encodeURIComponent(visitId));
    if (!response.ok) return null;
    const body = await response.json();
    return body.visit;
  },
};
