"use strict";

/* ==========================================================================
   register.js — Patient check in form

   Sends the visit id, first name and last name to POST /api/patient/signin.
   On success the patient is sent to their wait screen with the
   visit id in the address. No SQL or query building happens here;
   the browser only calls the existing endpoint.

   CONTENTS
     1. Page elements
     2. Digits only field
     3. Submit
   ========================================================================== */

/* ==========================================================================
   1. PAGE ELEMENTS
   ========================================================================== */
const form = document.getElementById("register-form");
const firstNameInput = form.elements.firstName;
const lastNameInput = form.elements.lastName;
const visitIdInput = form.elements.visitId;
const errorBox = document.getElementById("register-error");
const submitButton = form.querySelector("button[type=submit]");
const originalButtonText = submitButton.textContent;

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function clearError() {
  errorBox.textContent = "";
  errorBox.hidden = true;
}

/* ==========================================================================
   2. DIGITS ONLY FIELD
   The visit id must stay numbers only as the patient types.
   ========================================================================== */
visitIdInput.addEventListener("input", function () {
  visitIdInput.value = visitIdInput.value.replace(/[^0-9]/g, "");
});

/* ==========================================================================
   3. SUBMIT
   Local checks run first. The server answer decides the rest.
   ========================================================================== */
form.addEventListener("submit", async function (event) {
  event.preventDefault();
  clearError();

  const firstName = firstNameInput.value.trim();
  const lastName = lastNameInput.value.trim();
  const visitId = visitIdInput.value.trim();

  if (!firstName) {
    showError("Enter the first name the triage desk has.");
    return;
  }

  if (!/^[0-9]+$/.test(visitId) || Number(visitId) <= 0) {
    showError("The visit id is the number given at the triage desk.");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Checking in...";

  try {
    const response = await fetch("/api/patient/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId: Number(visitId), firstName, lastName }),
    });

    const body = await response.json().catch(() => ({}));

    if (response.ok && body.ok) {
      window.location.href = "wait.html?visitId=" + Number(visitId);
      return;
    }

    if (response.status === 400 || response.status === 401) {
      showError(typeof body.error === "string" ? body.error : "We couldn't find that check in.");
      return;
    }

    showError("Something went wrong. Please try again.");
  } catch (err) {
    showError("We couldn't reach the triage desk. Please try again.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = originalButtonText;
  }
});
