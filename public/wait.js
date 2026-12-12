"use strict";

/* ==========================================================================
   wait.js — Patient wait-time screen

   Needs queue.js loaded first (it holds the queue order and the api).

   HOW THE WAIT IS WORKED OUT
   The patient's place in the dashboard's waiting room decides everything.
   Every visit counts as 15 minutes (MINUTES_PER_PATIENT in queue.js):
       place 1  ->  "You're next."  (being called now)
       place 2  ->  About 15 minutes
       place 3  ->  About 30 minutes   … and so on.
   The page asks again every few seconds, so when the patient ahead is
   marked Treated or Left on the dashboard, the number here goes down.

   WHICH PATIENT?
   The address must include the patient's visit id, for example:
       wait.html?visitId=4
   (The sign in page can send patients here with
       window.location.href = "wait.html?visitId=" + visitId; )

   CONTENTS
     1. Settings and helpers
     2. Working out what to show
     3. Drawing the page
     4. Start up
   ========================================================================== */

/* ==========================================================================
   1. SETTINGS AND HELPERS
   ========================================================================== */
const REFRESH_SECONDS = 15; // how often the page asks for the latest place

// The visit id in the address, e.g. wait.html?visitId=4
const visitId = Number(
  (new URLSearchParams(window.location.search).get("visitId") || "").trim(),
);

let lastUpdated = Date.now();
let lastAnnouncement = null; // used so screen readers only hear real changes

function $(id) {
  return document.getElementById(id);
}

function showError(message) {
  const box = $("page-error");
  box.textContent = message;
  box.hidden = false;
}

function hideError() {
  $("page-error").hidden = true;
}

/* ==========================================================================
   2. WORKING OUT WHAT TO SHOW
   Gives back an object describing the screen:
     kind "wait"         -> show the wait-time card (ring + strip)
     kind "unavailable"  -> show a message card instead
   ========================================================================== */
function describe(place) {
  // No place at all: wrong visit id, or the id is missing
  if (place === null) {
    return {
      kind: "unavailable",
      title: "We can’t find your check-in",
      text: "Please check your visit id, or ask the triage desk for help.",
    };
  }

  // Staff are with the patient right now
  if (place.status === "in_progress") {
    return {
      kind: "wait",
      ring: { top: "", main: "You’re being seen", bottom: "", small: true },
      strip: "Not in the queue",
      announcement: "A nurse is seeing you now.",
    };
  }

  // Place 1: it is this patient's turn
  if (place.position === 1) {
    return {
      kind: "wait",
      ring: { top: "", main: "You’re next.", bottom: "", small: true },
      strip: "Look out for your name being called shortly!",
      announcement: "You’re next. Look out for your name being called shortly!",
    };
  }

  // Place 2 or later: wait = 15 minutes for each patient ahead
  if (place.position > 1) {
    const minutes = estimatedMinutes(place.position);
    return {
      kind: "wait",
      ring: { top: "About", main: String(minutes), bottom: "minutes", small: false },
      strip: "#" + place.position + " in queue",
      announcement:
        "Your estimated wait is about " +
        minutes +
        " minutes. You are number " +
        place.position +
        " in the queue.",
    };
  }

  // Treated, left, or closed for any other reason
  return {
    kind: "unavailable",
    title: "You’re no longer in the queue",
    text: "If you still need help, please speak to the triage desk.",
  };
}

/* ==========================================================================
   3. DRAWING THE PAGE
   ========================================================================== */
function render(place) {
  const view = describe(place);

  // "Visit 4"
  $("who").textContent = place ? "Visit " + place.visitId : "";
  $("who").hidden = place === null;

  $("wait-card").hidden = view.kind !== "wait";
  $("unavailable").hidden = view.kind !== "unavailable";

  let announcement;

  if (view.kind === "wait") {
    const ring = $("ring");
    ring.classList.toggle("small", view.ring.small);

    // Empty lines are hidden so they leave no gap in the circle
    for (const [id, text] of [
      ["ring-top", view.ring.top],
      ["ring-main", view.ring.main],
      ["ring-bottom", view.ring.bottom],
    ]) {
      $(id).textContent = text;
      $(id).hidden = text === "";
    }

    $("strip-main").textContent = view.strip;
    announcement = view.announcement;
  } else {
    $("unavailable-title").textContent = view.title;
    $("unavailable-text").textContent = view.text;
    announcement = view.title + ". " + view.text;
  }

  // Tell screen-reader users about changes, but not on the very first draw
  if (lastAnnouncement !== null && announcement !== lastAnnouncement) {
    $("announcer").textContent = announcement;
  }
  lastAnnouncement = announcement;
}

// "Updated just now" / "Updated 40 s ago" / "Updated 2 min ago"
function updateLiveLabel() {
  const seconds = Math.round((Date.now() - lastUpdated) / 1000);
  let text = "just now";
  if (seconds >= 60) text = Math.floor(seconds / 60) + " min ago";
  else if (seconds >= 10) text = seconds + " s ago";
  $("live-status").textContent = "Updated " + text;
}

/* ==========================================================================
   4. START UP
   ========================================================================== */
async function loadPlace() {
  try {
    const place = await api.getWait(visitId);
    lastUpdated = Date.now();
    hideError();
    render(place);
    updateLiveLabel();
  } catch (error) {
    console.error(error);
    showError("We can’t update your wait right now. We’ll keep trying.");
  }
}

// A visit id is a whole number of 1 or more. Anything else can't be real.
if (Number.isInteger(visitId) && visitId > 0) {
  loadPlace();
  setInterval(loadPlace, REFRESH_SECONDS * 1000);
  setInterval(updateLiveLabel, 10000);
} else {
  render(null);
}
