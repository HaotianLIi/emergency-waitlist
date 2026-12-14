"use strict";

/* ==========================================================================
   dashboard.js, Triage dashboard (patient queue)

   One staff page. Talks only to the /api/admin endpoints. The CTAS names
   and targets mirror the priorities table in schema.sql.

   HOW THIS FILE IS ORGANISED
     1. Settings         (CTAS map, refresh rate)
     2. Helper functions (small calculations, fetch wrapper)
     3. Drawing the page (turns the data into rows, cards and rooms)
     4. Button actions   (level, see now, treated, left, filters)
     5. Add visit pop-up (lookup, visitor mode, save)
     6. Start up
   ========================================================================== */

/* ==========================================================================
   1. SETTINGS
   ========================================================================== */
const REFRESH_SECONDS = 30; // how often the page reloads the queue

// Four treatment rooms
const ROOM_COUNT = 4;

// CTAS names and targets
const CTAS = {
  1: { name: "Resuscitation", target: 0 },
  2: { name: "Emergent", target: 15 },
  3: { name: "Urgent", target: 30 },
  4: { name: "Less urgent", target: 60 },
  5: { name: "Non-urgent", target: 120 },
};
const CTAS_LEVELS = [1, 2, 3, 4, 5];

// Wait estimate rules
const WAIT_MINUTES_PER_AHEAD = 15;
const WAIT_ROUND_TO = 5;

/* ==========================================================================
   2. HELPER FUNCTIONS
   ========================================================================== */
let queue = []; // latest waiting visits from the database
let rooms = []; // latest in progress visits
let injuryTypes = []; // choices for the triage checkboxes
let currentFilter = "all"; // "all" or "over"
let lastUpdated = Date.now();
let linkedPatient = null; // patient found by the pop-up search, or null

function $(id) {
  return document.getElementById(id);
}

function overTarget(visit) {
  // Level 1 never over target
  return visit.ctas_level > 1 && visit.minutes_waited > visit.target_minutes;
}

function minutesOver(visit) {
  return visit.minutes_waited - visit.target_minutes;
}

function levelText(level) {
  // 3  ->  "3, Urgent"
  return level + ", " + CTAS[level].name;
}

function painText(pain) {
  // 7  ->  "7, Severe"
  if (pain === null || pain === undefined) return "Not recorded";
  let word = "Severe";
  if (pain === 0) word = "No pain";
  else if (pain <= 3) word = "Mild";
  else if (pain <= 6) word = "Moderate";
  return pain + ", " + word;
}

function estimatedWait(position) {
  const raw = ((position - 1) * WAIT_MINUTES_PER_AHEAD) / WAIT_ROUND_TO;
  return Math.max(0, Math.round(raw) * WAIT_ROUND_TO);
}

function displayName(visit) {
  return (String(visit.first_name) + " " + String(visit.last_name)).trim();
}

// Copy one of the <template> blocks from dashboard.html
function copyTemplate(templateId) {
  return $(templateId).content.firstElementChild.cloneNode(true);
}

// Fill one data-field slot
// textContent is used (not innerHTML) so a name can never run as code.
function setText(parent, field, text) {
  parent.querySelector('[data-field="' + field + '"]').textContent = text;
}

// Announce change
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

function showStatus(message) {
  const box = $("page-status");
  box.textContent = message;
  box.hidden = false;
}

function hideStatus() {
  $("page-status").hidden = true;
}

// Fetch wrapper, throws Error
// Signed in staff id
function staffId() {
  return sessionStorage.getItem("staffId") || "";
}

async function request(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", "x-staff-id": staffId() },
    ...options,
  });
  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    // Plain text error
  }
  if (!response.ok) {
    throw new Error((body && body.error) || "Request failed (" + response.status + ")");
  }
  return body;
}

function getQueue() {
  return request("/api/admin/queue");
}

function getRooms() {
  return request("/api/admin/visits/in-progress");
}

function getInjuryTypes() {
  return request("/api/admin/injury-types");
}

function lookupPatient(query) {
  return request("/api/admin/patients/lookup?q=" + encodeURIComponent(query));
}

function createVisit(body) {
  return request("/api/admin/visits", { method: "POST", body: JSON.stringify(body) });
}

function changeLevel(visitId, level) {
  return request("/api/admin/visits/" + visitId + "/level", {
    method: "PATCH",
    body: JSON.stringify({ ctasLevel: level }),
  });
}

function seeNowVisit(visitId) {
  return request("/api/admin/visits/" + visitId + "/see-now", { method: "PATCH" });
}

// Move one position
function moveVisit(visitId, direction) {
  return request("/api/admin/visits/" + visitId + "/move", {
    method: "PATCH",
    body: JSON.stringify({ direction }),
  });
}

function closeVisit(visitId, action, notes) {
  const body = notes === undefined ? undefined : JSON.stringify({ notes });
  return request("/api/admin/visits/" + visitId + "/" + action, {
    method: "PATCH",
    body,
  });
}

// Confirm dialog, returns boolean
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
   3. DRAWING THE PAGE
   ========================================================================== */
function render() {
  renderSummary(queue);
  renderRooms();
  renderWaitingRoom(queue);
  updateLiveLabel();
}

// CTAS summary cards
function renderSummary() {
  const container = $("level-summary");
  container.replaceChildren();

  for (const level of CTAS_LEVELS) {
    const card = copyTemplate("level-card-template");
    card.classList.add("ctas-" + level);
    setText(card, "title", levelText(level));
    setText(card, "count", queue.filter((visit) => visit.ctas_level === level).length);
    setText(card, "target", level === 1 ? "Immediately" : CTAS[level].target + " min target");
    container.append(card);
  }
}

// Rooms: exactly four slots
function renderRooms() {
  const container = $("rooms");
  container.replaceChildren();

  $("rooms-heading").textContent = "Rooms (" + rooms.length + " of " + ROOM_COUNT + ")";
  $("rooms-empty").hidden = rooms.length > 0;
  container.hidden = false;

  // Match by room
  const byRoom = new Map();
  for (const visit of rooms) byRoom.set(visit.room, visit);

  for (let room = 1; room <= ROOM_COUNT; room += 1) {
    const slot = copyTemplate("room-template");
    const visit = byRoom.get(room);

    slot.dataset.room = String(room);
    setText(slot, "room", "Room " + room);
    if (visit) {
      slot.dataset.id = visit.visit_id;
      setText(slot, "name", displayName(visit));
      const waited = painText(visit.pain_level) + ", waiting " + visit.minutes_waited + " min";
      setText(slot, "waited", waited);

      const badge = slot.querySelector('[data-field="badge"]');
      badge.classList.add("ctas-" + visit.ctas_level);
      badge.textContent = levelText(visit.ctas_level);

      slot
        .querySelector('[data-action="treated"]')
        .setAttribute("aria-label", "Mark " + displayName(visit) + " as treated");
      slot
        .querySelector('[data-action="left"]')
        .setAttribute("aria-label", "Mark " + displayName(visit) + " as left");
    } else {
      setText(slot, "name", "Empty");
      setText(slot, "waited", "Waiting for a patient");
      const badge = slot.querySelector('[data-field="badge"]');
      badge.remove();
      for (const button of slot.querySelectorAll("button")) {
        button.remove();
      }
    }
    container.append(slot);
  }
}

// Patients waiting to be seen
function renderWaitingRoom() {
  const overTargetList = queue.filter(overTarget);
  const longest = queue.length > 0 ? Math.max(...queue.map((visit) => visit.minutes_waited)) : 0;

  $("longest-wait").textContent = longest + " min";
  $("over-count").textContent = overTargetList.length;
  $("all-count").textContent = queue.length;
  $("over-tab-count").textContent = overTargetList.length;

  const shown = currentFilter === "over" ? overTargetList : queue;

  const roomsFull = rooms.length >= ROOM_COUNT;
  const fullHint = $("rooms-full-hint");
  fullHint.textContent = "All rooms are full. Finish a visit to free a room.";
  fullHint.hidden = !roomsFull;

  const emptyMessage = $("waiting-empty");
  emptyMessage.hidden = shown.length > 0;
  emptyMessage.textContent =
    currentFilter === "over"
      ? "No patients are over their target time."
      : "The waiting room is empty.";
  $("waiting-table").hidden = shown.length === 0;

  const body = $("waiting-body");
  body.replaceChildren();

  for (const visit of shown) {
    const position = queue.indexOf(visit) + 1; // place in the whole queue
    const row = copyTemplate("waiting-row-template");
    row.dataset.id = visit.visit_id;

    setText(row, "position", position);
    setText(row, "name", displayName(visit));
    setText(row, "visit", "visit " + visit.visit_id);
    setText(row, "checkedIn", "Checked in " + visit.checked_in);
    setText(row, "waited", visit.minutes_waited + " min");
    setText(row, "pain", painText(visit.pain_level));
    setText(row, "injuries", visit.injuries);

    // CTAS badge
    const badge = row.querySelector('[data-field="badge"]');
    badge.classList.add("ctas-" + visit.ctas_level);
    badge.textContent = levelText(visit.ctas_level);

    const note = row.querySelector('[data-field="note"]');
    if (overTarget(visit)) {
      note.textContent = "Over target by " + minutesOver(visit) + " min";
      row.querySelector('[data-field="waited"]').classList.add("warn");
    } else {
      note.remove();
    }

    const estimate = row.querySelector('[data-field="estimate"]');
    if (position === 1) {
      estimate.textContent = "Next";
      estimate.classList.add("accent");
    } else {
      estimate.textContent = "Est " + estimatedWait(position) + " min";
    }

    // Name opens the patient pop-up
    row
      .querySelector('[data-action="open"]')
      .setAttribute("aria-label", "Open actions for " + displayName(visit));

    // Manual move arrows
    row.querySelector('[data-action="move-up"]').disabled = position === 1;
    row.querySelector('[data-action="move-down"]').disabled = position === queue.length;

    body.append(row);
  }
}

// Legend text
function renderLegend() {
  const legend = $("legend");
  for (const level of CTAS_LEVELS) {
    const item = document.createElement("span");
    item.className = "ctas-text ctas-" + level;
    item.textContent =
      level + ", " + (level === 1 ? "Immediately" : CTAS[level].target + " min");
    legend.append(item);
  }
}

// Live label text
function updateLiveLabel() {
  const seconds = Math.round((Date.now() - lastUpdated) / 1000);
  let text = "just now";
  if (seconds >= 60) text = Math.floor(seconds / 60) + " min ago";
  else if (seconds >= 10) text = seconds + " s ago";
  $("live-status").textContent = "Live, updated " + text;
}

/* ==========================================================================
   4. BUTTON ACTIONS
   ========================================================================== */

// The patient pop-up, holds the visit being acted on
let patientVisit = null;

function openPatientDialog(visit) {
  patientVisit = visit;
  $("patient-dialog-title").textContent = displayName(visit);
  $("patient-visit").textContent = "Visit " + visit.visit_id;
  $("patient-waited").textContent = visit.minutes_waited + " min";
  $("patient-pain").textContent = painText(visit.pain_level);
  $("patient-injuries").textContent = visit.injuries || "None recorded";

  const badge = $("patient-badge");
  badge.className = "badge ctas-" + visit.ctas_level;
  badge.textContent = levelText(visit.ctas_level);

  $("patient-level").value = String(visit.ctas_level);

  const roomsFull = rooms.length >= ROOM_COUNT;
  const seeNow = $("patient-see-now");
  seeNow.disabled = roomsFull;
  seeNow.title = roomsFull ? "All rooms are full" : "";

  $("patient-dialog").showModal();
}

function closePatientDialog() {
  $("patient-dialog").close();
  patientVisit = null;
}

async function handlePatientLevelChange() {
  if (!patientVisit) return;
  const level = Number($("patient-level").value);
  if (!(level in CTAS) || level === patientVisit.ctas_level) return;

  try {
    await changeLevel(patientVisit.visit_id, level);
    announce(displayName(patientVisit) + " is now level " + levelText(level) + ".");
    closePatientDialog();
    await loadVisits();
  } catch (error) {
    console.error(error);
    showError(error.message || "Could not change the level. Please try again.");
  }
}

async function handlePatientSeeNow() {
  if (!patientVisit) return;
  const visit = patientVisit;
  try {
    await seeNowVisit(visit.visit_id);
    closePatientDialog();
    await loadVisits();
    announce(displayName(visit) + " moved to a treatment room.");
  } catch (error) {
    console.error(error);
    const message = error.message || "Could not save that change. Please try again.";
    if (message.includes("rooms are full")) await loadVisits();
    showError(message);
  }
}

async function handlePatientFinish(status) {
  if (!patientVisit) return;
  const visit = patientVisit;
  try {
    const done = await finishVisit(visit, status);
    if (done) closePatientDialog();
  } catch (error) {
    console.error(error);
    showError(error.message || "Could not save that change. Please try again.");
  }
}

// Event delegation
async function handleWaitingClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  if (button.dataset.action === "open") {
    const id = Number(button.closest("tr[data-id]").dataset.id);
    const visit = queue.find((v) => v.visit_id === id);
    if (visit) openPatientDialog(visit);
    return;
  }

  const panel = button.closest("tr[data-id], article[data-id]");
  const id = Number(panel.dataset.id);
  const visit = queue.find((v) => v.visit_id === id) || rooms.find((v) => v.visit_id === id);
  if (!visit) return;

  try {
    if (button.dataset.action === "see-now") {
      await seeNowVisit(visit.visit_id);
      await loadVisits();
      announce(displayName(visit) + " moved to a treatment room.");
    } else if (button.dataset.action === "move-up" || button.dataset.action === "move-down") {
      const direction = button.dataset.action === "move-up" ? "up" : "down";
      await moveVisit(visit.visit_id, direction);
      await loadVisits();
      announce(displayName(visit) + " moved one place.");
    } else {
      await finishVisit(visit, button.dataset.action);
    }
  } catch (error) {
    console.error(error);
    const message = error.message || "Could not save that change. Please try again.";
    if (message.includes("rooms are full")) {
      // Re-sync the panels
      await loadVisits();
    }
    showError(message);
  }
}

async function handleRoomsClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || button.dataset.action === "see-now") return;

  const id = Number(button.closest("article").dataset.id);
  const visit = rooms.find((v) => v.visit_id === id);
  if (!visit) return;

  try {
    await finishVisit(visit, button.dataset.action);
  } catch (error) {
    console.error(error);
    showError(error.message || "Could not save that change. Please try again.");
  }
}

async function finishVisit(visit, status) {
  const treated = status === "treated";
  let notes;

  // Notes or confirm
  notes = treated ? window.prompt("Treatment notes (leave blank for none)", "") : "";
  // Prompt cancelled
  if (treated && notes === null) {
    return false;
  }

  const confirmed = await confirmAction(
    treated ? "Mark as treated?" : "Mark as left?",
    treated
      ? displayName(visit) + " will be removed from the waiting room."
      : displayName(visit) + " will be recorded as having left without being seen.",
    treated ? "Yes, treated" : "Yes, left",
  );
  if (!confirmed) return false;

  await closeVisit(visit.visit_id, status, notes);
  await loadVisits();

  announce(displayName(visit) + " marked as " + status + ".");
  // Focus panel heading
  const inRoom = rooms.some((v) => v.visit_id === visit.visit_id);
  const panel = inRoom ? $("rooms-heading") : $("waiting-heading");
  panel.focus();
  return true;
}

// "All patients" / "Over target" buttons
function handleFilterClick(event) {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;

  currentFilter = button.dataset.filter;
  for (const tab of document.querySelectorAll("button[data-filter]")) {
    tab.setAttribute("aria-pressed", String(tab === button));
  }
  renderWaitingRoom();
}

/* ==========================================================================
   5. ADD VISIT POP-UP
   ========================================================================== */
function openVisitDialog() {
  resetVisitDialog();
  $("visit-dialog").showModal();
}

function closeVisitDialog() {
  $("visit-dialog").close();
}

// Reset to step one
function resetVisitDialog() {
  linkedPatient = null;

  $("visit-id-input").value = "";
  $("visit-lookup").hidden = false;
  $("lookup-status").textContent = "";
  $("patient-summary").hidden = true;
  $("visitor-fields").hidden = true;
  $("visit-triage").hidden = true;
  $("visit-success").hidden = true;
  $("visit-code").textContent = "";

  $("visitor-first").value = "";
  $("visitor-last").value = "";
  $("visitor-dob").value = "";
  $("visitor-allergies").value = "";
  $("visitor-id").value = "";
  $("visitor-id-is-card").checked = false;

  $("visit-level").value = "";
  $("visit-pain").value = "";
  for (const box of $("injury-options").querySelectorAll("input")) {
    box.checked = false;
  }
  const status = $("visit-status");
  status.hidden = true;
  status.textContent = "";
  $("visit-save").disabled = true;
}

// Step 1 search
async function handleLookup(event) {
  event.preventDefault();

  const input = $("visit-id-input");
  const query = input.value.trim();
  const status = $("lookup-status");
  if (!query) {
    status.textContent = "Enter a health card or id number to search for.";
    input.focus();
    return;
  }

  status.textContent = "Searching for " + query + "…";
  try {
    const data = await lookupPatient(query);
    linkedPatient = data.patient;

    $("summary-name").textContent = displayName(data.patient);
    $("summary-dob").textContent = data.patient.date_of_birth || "Not recorded";
    $("summary-allergies").textContent = data.patient.allergies || "None recorded";

    $("patient-summary").hidden = false;
    $("visitor-fields").hidden = true;
    $("visit-triage").hidden = false;
    const who = displayName(data.patient);
    status.textContent =
      data.matchCount > 1
        ? "Found " + who + ". Watch out: " + data.matchCount + " patients share that id."
        : "Found " + who + ".";
    updateVisitFormState();
  } catch (error) {
    linkedPatient = null;
    $("patient-summary").hidden = true;
    $("visit-triage").hidden = true;
    if (error.message.includes("No patient found")) {
      status.textContent =
        error.message + " You can record them as a new visitor patient instead.";
      $("visit-visitor-toggle").focus();
    } else {
      status.textContent = error.message;
    }
    updateVisitFormState();
  }
}

// Visitor mode
function handleVisitorToggle() {
  linkedPatient = null;
  $("patient-summary").hidden = true;
  $("visitor-fields").hidden = false;
  $("visit-triage").hidden = false;
  $("lookup-status").textContent = "Registering a new visitor patient.";
  // Prefill from the search
  const searchId = $("visit-id-input").value.trim();
  if (searchId && !$("visitor-id").value.trim()) {
    $("visitor-id").value = searchId;
  }
  $("visitor-first").focus();
  updateVisitFormState();
}

function visitorComplete() {
  const first = $("visitor-first").value.trim();
  const last = $("visitor-last").value.trim();
  const dob = $("visitor-dob").value.trim();
  return Boolean(first && last && /^\d{4}-\d{2}-\d{2}$/.test(dob));
}

// Patient ready, plus level
function patientReady() {
  return Boolean(linkedPatient) || (!$("visitor-fields").hidden && visitorComplete());
}

function updateVisitFormState() {
  const level = Number($("visit-level").value);
  $("visit-save").disabled = !(patientReady() && level >= 1 && level <= 5);
}

function visitBody() {
  const level = Number($("visit-level").value);
  const painRaw = $("visit-pain").value.trim();
  const painLevel = painRaw === "" ? null : Number(painRaw);
  const injuryIds = [
    ...document.querySelectorAll("#injury-options input:checked"),
  ].map((box) => Number(box.value));

  if (linkedPatient) {
    // Linked patient
    return {
      patientId: linkedPatient.patient_id,
      ctasLevel: level,
      painLevel,
      injuryIds,
    };
  }

  // New visitor
  return {
    firstName: $("visitor-first").value.trim(),
    lastName: $("visitor-last").value.trim(),
    dateOfBirth: $("visitor-dob").value.trim(),
    allergies: $("visitor-allergies").value.trim(),
    idValue: $("visitor-id").value.trim() || null,
    isHealthCard: $("visitor-id-is-card").checked,
    ctasLevel: level,
    painLevel,
    injuryIds,
  };
}

async function handleSaveVisit(event) {
  event.preventDefault();

  const status = $("visit-status");
  status.hidden = true;
  status.textContent = "";

  if (!patientReady()) {
    status.textContent = "Find a patient or fill in the visitor details first.";
    status.hidden = false;
    return;
  }
  if (!(Number($("visit-level").value) >= 1 && Number($("visit-level").value) <= 5)) {
    status.textContent = "Choose a CTAS level from 1 to 5.";
    status.hidden = false;
    return;
  }
  const pain = $("visit-pain").value.trim();
  if (pain !== "" && !(Number(pain) >= 0 && Number(pain) <= 10)) {
    status.textContent = "Pain level must be 0 to 10.";
    status.hidden = false;
    return;
  }

  const typed = $("visitor-first").value.trim() + " " + $("visitor-last").value.trim();
  const name = linkedPatient ? displayName(linkedPatient) : typed.trim();

  try {
    const data = await createVisit(visitBody());
    // Show visit id
    $("visit-lookup").hidden = true;
    $("patient-summary").hidden = true;
    $("visitor-fields").hidden = true;
    $("visit-triage").hidden = true;
    $("visit-code").textContent = data.visitId;
    $("visit-success").hidden = false;
    hideError();
    await loadVisits();
    announce("Visit " + data.visitId + " created for " + name + ".");
    $("visit-done").focus();
  } catch (error) {
    status.textContent = error.message;
    status.hidden = false;
  }
}

// Load injury checkboxes
async function loadInjuryTypes() {
  try {
    const types = await getInjuryTypes();
    const container = $("injury-options");
    container.replaceChildren();
    for (const type of types) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = String(type.injury_type_id);
      box.addEventListener("change", updateVisitFormState);
      label.append(box, document.createTextNode(" " + type.name));
      container.append(label);
    }
  } catch (error) {
    console.error(error);
  }
}

/* ==========================================================================
   6. START UP
   ========================================================================== */
async function loadVisits() {
  try {
    const [queueData, roomsData] = await Promise.all([getQueue(), getRooms()]);
    queue = queueData.map((visit) => ({ ...visit }));
    rooms = roomsData.map((visit) => ({ ...visit }));
    lastUpdated = Date.now();
    hideError();
    render();
  } catch (error) {
    console.error(error);
    const fallback = "Could not load the queue. Please check the connection and try again.";
    showError(error.message || fallback);
  }
}

// Reload timer
function autoRefresh() {
  const active = document.activeElement;
  const busy = (active && active.closest("table")) || document.querySelector("dialog[open]");
  if (!busy) loadVisits();
}

$("waiting-body").addEventListener("click", handleWaitingClick);
$("rooms").addEventListener("click", handleRoomsClick);
$("filters").addEventListener("click", handleFilterClick);

$("patient-level").addEventListener("change", handlePatientLevelChange);
$("patient-see-now").addEventListener("click", handlePatientSeeNow);
$("patient-treated").addEventListener("click", () => handlePatientFinish("treated"));
$("patient-left").addEventListener("click", () => handlePatientFinish("left"));
$("patient-close").addEventListener("click", closePatientDialog);
$("patient-dialog").addEventListener("close", () => {
  patientVisit = null;
});

$("add-visit-open").addEventListener("click", openVisitDialog);
$("visit-lookup").addEventListener("submit", handleLookup);
$("visit-visitor-toggle").addEventListener("click", handleVisitorToggle);
$("visit-triage").addEventListener("submit", handleSaveVisit);
$("visit-cancel").addEventListener("click", closeVisitDialog);
$("visit-done").addEventListener("click", closeVisitDialog);
$("visit-level").addEventListener("change", updateVisitFormState);
$("visit-pain").addEventListener("input", updateVisitFormState);
for (const field of document.querySelectorAll("#visitor-fields input")) {
  field.addEventListener("input", updateVisitFormState);
  field.addEventListener("change", updateVisitFormState);
}
$("visit-dialog").addEventListener("close", function () {
  resetVisitDialog();
  $("add-visit-open").focus();
});

renderLegend();
loadVisits();
loadInjuryTypes();
setInterval(autoRefresh, REFRESH_SECONDS * 1000);
setInterval(updateLiveLabel, 10000);
