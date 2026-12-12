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
   The address must include the patient's code, for example:
       wait.html?code=QXT
   (The register page can send patients here with
       window.location.href = "wait.html?code=" + code; )

   Try these codes with the sample data:
       MRV = next      KZT = 15 min    QXT = 30 min
       HBD = 45 min    WEL = 60 min    LMB = waiting for triage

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

const code = (new URLSearchParams(window.location.search).get("code") || "").trim().toUpperCase();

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
  // No place at all: wrong code, or the code is missing
  if (place === null) {
    return {
      kind: "unavailable",
      title: "We can’t find your check-in",
      text: "Please check your code, or ask the triage desk for help.",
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

  // Checked in, but the triage nurse hasn't given a CTAS level yet
  if (place.status === "awaiting") {
    return {
      kind: "wait",
      ring: { top: "", main: "Waiting for triage", bottom: "", small: true },
      strip: "Not in the queue yet",
      announcement:
        "You are waiting for a triage nurse. Your place in the queue will appear here soon.",
    };
  }

  // Treated, or left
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

  // "Jordan Lee · Code QXT"
  $("who").textContent = place ? place.name + " · Code " + place.code : "";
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
    const place = await api.getPlace(code);
    lastUpdated = Date.now();
    hideError();
    render(place);
    updateLiveLabel();
  } catch (error) {
    console.error(error);
    showError("We can’t update your wait right now. We’ll keep trying.");
  }
}

// A code is exactly three letters. Anything else can't be a real code.
if (/^[A-Z]{3}$/.test(code)) {
  loadPlace();
  setInterval(loadPlace, REFRESH_SECONDS * 1000);
  setInterval(updateLiveLabel, 10000);
} else {
  render(null);
}
