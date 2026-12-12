"use strict";

/* ==========================================================================
   dashboard.js — Triage dashboard (patient queue)

   Needs queue.js loaded first. That file holds the CTAS levels, the queue
   order, and the data (the api) that is shared with the patient wait screen.

   HOW THIS FILE IS ORGANISED
     1. Settings         – how often to refresh
     2. (moved)          – the data now lives in queue.js
     3. Helper functions – small calculations (minutes waited, pain label…)
     4. Drawing the page – turns the data into rows and cards
     5. Button actions   – what happens when staff click something
     6. Start up
   ========================================================================== */

/* ==========================================================================
   1. SETTINGS
   ========================================================================== */
const REFRESH_SECONDS = 30; // how often the page reloads the queue

/* ==========================================================================
   2. DATA
   The patient list, the api (getPatients / setLevel / setStatus) and the
   queue order (sortQueue, waitingQueue, estimatedMinutes) are in queue.js.
   ========================================================================== */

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
  const queue = waitingQueue(patients);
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
      estimate.textContent = "About " + estimatedMinutes(position) + " min";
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
