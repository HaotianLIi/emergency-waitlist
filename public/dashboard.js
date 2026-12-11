"use strict";

/* ==========================================================================
   dashboard.js — Triage dashboard (patient queue)

   HOW THIS FILE IS ORGANISED
     1. Settings         – CTAS levels, targets, how often to refresh
     2. Data (the api)   – the ONLY part that talks to the database
     3. Helper functions – small calculations (minutes waited, pain label…)
     4. Drawing the page – turns the data into rows and cards
     5. Button actions   – what happens when staff click something
     6. Start up
   ========================================================================== */

/* ==========================================================================
   1. SETTINGS
   ========================================================================== */
const LEVELS = {
  1: { name: "Resuscitation", target: 0 }, // target = minutes the patient should wait at most
  2: { name: "Emergent", target: 15 },
  3: { name: "Urgent", target: 30 },
  4: { name: "Less urgent", target: 60 },
  5: { name: "Non-urgent", target: 120 },
};
const LEVEL_NUMBERS = Object.keys(LEVELS).map(Number); // [1, 2, 3, 4, 5]

const MINUTES_PER_PATIENT = 15; // used for the "Est. wait" guess
const REFRESH_SECONDS = 30; // how often the page reloads the queue

/* ==========================================================================
   2. DATA — this is the only section that needs to change when you connect
      the SQL database.

   Each patient is an object like this:
     id         number           unique id
     name       text
     code       text             the 3-letter code (e.g. "QXT")
     checkedIn  Date             when the patient checked in
     pain       number 0–10
     injuries   array of text    e.g. ["Chest", "Breathing"]
     level      1–5 or null      null = no CTAS level yet
     status     "awaiting"       checked in, no level yet
                "waiting"        has a level, waiting to be seen
                "treated"        finished
                "left"           left without being seen
   ========================================================================== */

// --- Sample data, so the page works before the database is connected ------
function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60000);
}

const samplePatients = [
  {
    id: 1,
    name: "Alex Chen",
    code: "MRV",
    checkedIn: minutesAgo(2),
    pain: 9,
    injuries: ["Chest", "Breathing"],
    level: 1,
    status: "waiting",
  },
  {
    id: 2,
    name: "Sam Patel",
    code: "HBD",
    checkedIn: minutesAgo(75),
    pain: 6,
    injuries: ["Limb or fracture"],
    level: 4,
    status: "waiting",
  },
  {
    id: 3,
    name: "Maria Lopez",
    code: "KZT",
    checkedIn: minutesAgo(18),
    pain: 8,
    injuries: ["Abdominal"],
    level: 2,
    status: "waiting",
  },
  {
    id: 4,
    name: "Jordan Lee",
    code: "QXT",
    checkedIn: minutesAgo(12),
    pain: 4,
    injuries: ["Limb or fracture", "Bleeding"],
    level: 3,
    status: "waiting",
  },
  {
    id: 5,
    name: "Priya Singh",
    code: "WEL",
    checkedIn: minutesAgo(30),
    pain: 2,
    injuries: ["Other"],
    level: 5,
    status: "waiting",
  },
  {
    id: 6,
    name: "Chris Wong",
    code: "LMB",
    checkedIn: minutesAgo(8),
    pain: 7,
    injuries: ["Head"],
    level: null,
    status: "awaiting",
  },
  {
    id: 7,
    name: "Ana Silva",
    code: "TRQ",
    checkedIn: minutesAgo(5),
    pain: 3,
    injuries: ["Limb or fracture"],
    level: null,
    status: "awaiting",
  },
];

// --- The three things the dashboard asks the database to do ---------------
// Right now they use the sample list above. To use your real database, make
// each function call your server with fetch() instead. For example:
//
//   async getPatients() {
//     const response = await fetch("/api/patients");
//     const rows = await response.json();
//     return rows.map(function (row) {
//       return {
//         id: row.id,
//         name: row.name,
//         code: row.code,
//         checkedIn: new Date(row.checked_in),   // change these names to
//         pain: row.pain_level,                  // match YOUR table columns
//         injuries: row.injuries.split(","),
//         level: row.ctas_level,
//         status: row.status,
//       };
//     });
//   },
//
//   async setLevel(id, level) {
//     await fetch("/api/patients/" + id + "/level", {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ level: level }),
//     });
//   },
const api = {
  // Get every patient who is checked in and not finished yet
  async getPatients() {
    return samplePatients;
  },

  // Give a patient a CTAS level and move them to the waiting room
  async setLevel(id, level) {
    const patient = samplePatients.find((p) => p.id === id);
    patient.level = level;
    patient.status = "waiting";
  },

  // Mark a patient as "treated" or "left"
  async setStatus(id, status) {
    const patient = samplePatients.find((p) => p.id === id);
    patient.status = status;
  },
};

/* ==========================================================================
   3. HELPER FUNCTIONS
   ========================================================================== */
let patients = []; // the latest list from the database
let currentFilter = "all"; // "all" or "over"
let lastUpdated = Date.now();

function $(id) {
  return document.getElementById(id);
}

function minutesWaited(patient) {
  return Math.floor((Date.now() - patient.checkedIn.getTime()) / 60000);
}

// Level 1 means "see immediately", and the design never flags it as over target
function isOverTarget(patient) {
  return patient.level > 1 && minutesWaited(patient) > LEVELS[patient.level].target;
}

function minutesOver(patient) {
  return minutesWaited(patient) - LEVELS[patient.level].target;
}

function levelText(level) {
  // 3  ->  "3 · Urgent"
  return level + " · " + LEVELS[level].name;
}

function painText(pain) {
  // 7  ->  "7 · Severe"
  let word = "Severe";
  if (pain === 0) word = "No pain";
  else if (pain <= 3) word = "Mild";
  else if (pain <= 6) word = "Moderate";
  return pain + " · " + word;
}

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// Order patients will be seen: most urgent level first, then who arrived first.
// (Change this one function if your class wants a different rule.)
function sortQueue(list) {
  return [...list].sort(function (a, b) {
    return a.level - b.level || a.checkedIn - b.checkedIn;
  });
}

// Copy one of the <template> blocks from dashboard.html
function copyTemplate(templateId) {
  return $(templateId).content.firstElementChild.cloneNode(true);
}

// Put text into the element marked data-field="…" inside a row/card.
// textContent is used (not innerHTML) so a name can never run as code.
function setText(parent, field, text) {
  parent.querySelector('[data-field="' + field + '"]').textContent = text;
}

// Tell screen-reader users what just happened
function announce(message) {
  $("announcer").textContent = message;
}

function showError(message) {
  const box = $("page-error");
  box.textContent = message;
  box.hidden = false;
}

function hideError() {
  $("page-error").hidden = true;
}

// Ask "Are you sure?" with the <dialog>. Gives back true (yes) or false (no).
function confirmAction(title, message, yesLabel) {
  return new Promise(function (resolve) {
    const dialog = $("confirm-dialog");
    $("confirm-title").textContent = title;
    $("confirm-text").textContent = message;
    $("confirm-yes").textContent = yesLabel;

    dialog.returnValue = "";
    dialog.addEventListener(
      "close",
      function () {
        resolve(dialog.returnValue === "confirm");
      },
      { once: true },
    );
    dialog.showModal();
  });
}

/* ==========================================================================
   4. DRAWING THE PAGE
   ========================================================================== */
function render() {
  const queue = sortQueue(patients.filter((p) => p.status === "waiting"));
  renderSummary(queue);
  renderAwaiting();
  renderWaitingRoom(queue);
}

// The five CTAS cards across the top
function renderSummary(queue) {
  const container = $("level-summary");
  container.replaceChildren();

  for (const level of LEVEL_NUMBERS) {
    const card = copyTemplate("level-card-template");
    card.classList.add("ctas-" + level);
    setText(card, "title", levelText(level));
    setText(card, "count", queue.filter((p) => p.level === level).length);
    setText(card, "target", level === 1 ? "Immediately" : LEVELS[level].target + " min target");
    container.append(card);
  }
}

// Patients with no CTAS level yet
function renderAwaiting() {
  const list = patients
    .filter((p) => p.status === "awaiting")
    .sort((a, b) => a.checkedIn - b.checkedIn);

  $("awaiting-heading").textContent = "Awaiting triage (" + list.length + ")";
  $("awaiting-empty").hidden = list.length > 0;
  $("awaiting-table").hidden = list.length === 0;

  const body = $("awaiting-body");
  body.replaceChildren();

  for (const patient of list) {
    const row = copyTemplate("awaiting-row-template");
    row.dataset.id = patient.id;

    setText(row, "name", patient.name);
    setText(row, "code", patient.code);
    setText(row, "checkedIn", formatTime(patient.checkedIn));
    setText(row, "pain", painText(patient.pain));
    setText(row, "injuries", patient.injuries.join(", "));

    // Give every button a name that screen readers can tell apart
    for (const button of row.querySelectorAll('[data-action="set-level"]')) {
      const level = Number(button.dataset.level);
      button.setAttribute(
        "aria-label",
        "Set " + patient.name + " to CTAS level " + levelText(level),
      );
    }
    row
      .querySelector('[data-action="left"]')
      .setAttribute("aria-label", "Mark " + patient.name + " as left");

    body.append(row);
  }
}

// Patients waiting to be seen
function renderWaitingRoom(queue) {
  const overTarget = queue.filter(isOverTarget);
  const longest = queue.length > 0 ? Math.max(...queue.map(minutesWaited)) : 0;

  $("longest-wait").textContent = longest + " min";
  $("over-count").textContent = overTarget.length;
  $("all-count").textContent = queue.length;
  $("over-tab-count").textContent = overTarget.length;

  const shown = currentFilter === "over" ? overTarget : queue;

  const emptyMessage = $("waiting-empty");
  emptyMessage.hidden = shown.length > 0;
  emptyMessage.textContent =
    currentFilter === "over"
      ? "No patients are over their target time."
      : "The waiting room is empty.";
  $("waiting-table").hidden = shown.length === 0;

  const body = $("waiting-body");
  body.replaceChildren();

  for (const patient of shown) {
    const position = queue.indexOf(patient) + 1; // place in the whole queue
    const row = copyTemplate("waiting-row-template");
    row.dataset.id = patient.id;

    setText(row, "position", position);
    setText(row, "name", patient.name);
    setText(row, "code", patient.code);
    setText(row, "checkedIn", formatTime(patient.checkedIn));
    setText(row, "waited", minutesWaited(patient) + " min");
    setText(row, "pain", painText(patient.pain));
    setText(row, "injuries", patient.injuries.join(", "));

    // CTAS badge: the text always says the level, colour is only extra help
    const badge = row.querySelector('[data-field="badge"]');
    badge.classList.add("ctas-" + patient.level);
    badge.textContent = levelText(patient.level);

    const note = row.querySelector('[data-field="note"]');
    if (isOverTarget(patient)) {
      note.textContent = "Over target by " + minutesOver(patient) + " min";
      row.querySelector('[data-field="waited"]').classList.add("warn");
    } else {
      note.remove();
    }

    const estimate = row.querySelector('[data-field="estimate"]');
    if (position === 1) {
      estimate.textContent = "Next";
      estimate.classList.add("accent");
    } else {
      estimate.textContent = "About " + (position - 1) * MINUTES_PER_PATIENT + " min";
    }

    row
      .querySelector('[data-action="treated"]')
      .setAttribute("aria-label", "Mark " + patient.name + " as treated");
    row
      .querySelector('[data-action="left"]')
      .setAttribute("aria-label", "Mark " + patient.name + " as left");

    body.append(row);
  }
}

// "1 · Immediately   2 · 15 min   3 · 30 min …" at the bottom of the page
function renderLegend() {
  const legend = $("legend");
  for (const level of LEVEL_NUMBERS) {
    const item = document.createElement("span");
    item.className = "ctas-text ctas-" + level;
    item.textContent =
      level + " · " + (level === 1 ? "Immediately" : LEVELS[level].target + " min");
    legend.append(item);
  }
}

// "Live · Updated just now" / "Updated 40 s ago"
function updateLiveLabel() {
  const seconds = Math.round((Date.now() - lastUpdated) / 1000);
  let text = "just now";
  if (seconds >= 60) text = Math.floor(seconds / 60) + " min ago";
  else if (seconds >= 10) text = seconds + " s ago";
  $("live-status").textContent = "Live · Updated " + text;
}

/* ==========================================================================
   5. BUTTON ACTIONS
   ========================================================================== */

// One listener per table handles every button inside it ("event delegation")
async function handleTableClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const id = Number(button.closest("tr").dataset.id);
  const patient = patients.find((p) => p.id === id);

  try {
    if (button.dataset.action === "set-level") {
      await chooseLevel(patient, Number(button.dataset.level));
    } else if (button.dataset.action === "treated") {
      await finishVisit(patient, "treated");
    } else if (button.dataset.action === "left") {
      await finishVisit(patient, "left");
    }
  } catch (error) {
    console.error(error);
    showError("Could not save that change. Please try again.");
  }
}

async function chooseLevel(patient, level) {
  await api.setLevel(patient.id, level);
  patient.level = level;
  patient.status = "waiting";

  announce(patient.name + " added to the waiting room as level " + levelText(level) + ".");
  render();
  $("awaiting-heading").focus(); // the button we clicked is gone, so move focus here
}

async function finishVisit(patient, status) {
  const treated = status === "treated";

  const confirmed = await confirmAction(
    treated ? "Mark as treated?" : "Mark as left?",
    treated
      ? patient.name + " (code " + patient.code + ") will be removed from the waiting room."
      : patient.name +
          " (code " +
          patient.code +
          ") will be recorded as having left without being seen.",
    treated ? "Yes, treated" : "Yes, left",
  );
  if (!confirmed) return;

  await api.setStatus(patient.id, status);
  patient.status = status;

  announce(patient.name + " marked as " + status + ".");
  render();
  (patient.level === null ? $("awaiting-heading") : $("waiting-heading")).focus();
}

// "All patients" / "Over target" buttons
function handleFilterClick(event) {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;

  currentFilter = button.dataset.filter;
  for (const tab of document.querySelectorAll("button[data-filter]")) {
    tab.setAttribute("aria-pressed", String(tab === button));
  }
  render();
}

/* ==========================================================================
   6. START UP
   ========================================================================== */
async function loadPatients() {
  try {
    patients = await api.getPatients();
    lastUpdated = Date.now();
    hideError();
    render();
    updateLiveLabel();
  } catch (error) {
    console.error(error);
    showError("Could not load the patient queue. Please check the connection and try again.");
  }
}

// Reload on a timer — but not while someone is using a table or the pop-up,
// because redrawing would make the keyboard focus jump away.
function autoRefresh() {
  const active = document.activeElement;
  const busy = (active && active.closest("table")) || document.querySelector("dialog[open]");
  if (!busy) loadPatients();
}

$("awaiting-body").addEventListener("click", handleTableClick);
$("waiting-body").addEventListener("click", handleTableClick);
$("filters").addEventListener("click", handleFilterClick);

renderLegend();
loadPatients();
setInterval(autoRefresh, REFRESH_SECONDS * 1000);
setInterval(updateLiveLabel, 10000);
