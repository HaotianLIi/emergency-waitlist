// Admin partner: staff queue page

const LEVEL_NAMES = {
  1: "Resuscitation",
  2: "Emergent",
  3: "Urgent",
  4: "Less urgent",
  5: "Non-urgent",
};

const form = document.getElementById("add-form");
const formError = document.getElementById("form-error");
const codeBox = document.getElementById("code-box");
const codeText = document.getElementById("code-text");
const queueBody = document.getElementById("queue-body");
const updated = document.getElementById("updated");

// Draw one table row for a waiting patient
function makeRow(patient) {
  const row = document.createElement("tr");
  if (patient.overTarget) {
    row.className = "highlight";
  }

  let options = "";
  for (let level = 1; level <= 5; level++) {
    const selected = level === patient.ctas_level ? "selected" : "";
    options += `<option value="${level}" ${selected}>${level} · ${LEVEL_NAMES[level]}</option>`;
  }

  row.innerHTML = `
    <td>${patient.position}</td>
    <td class="name"></td>
    <td><code>${patient.visit_id}</code></td>
    <td>${patient.minutes_waited} min</td>
    <td>
      <span class="badge ctas-${patient.ctas_level}">${patient.ctas_level} · ${patient.name}</span>
      ${patient.overTarget ? '<small class="warn">Over target</small>' : ""}
    </td>
    <td>${patient.waitMinutes === 0 ? "Next" : "about " + patient.waitMinutes + " min"}</td>
    <td><select data-id="${patient.visit_id}">${options}</select></td>
    <td>
      <div class="row">
        <button class="success small" data-action="treated" data-id="${patient.visit_id}">Treated</button>
        <button class="outline small" data-action="left" data-id="${patient.visit_id}">Left</button>
      </div>
    </td>
  `;
  // textContent, so a name can never be read as HTML
  row.querySelector(".name").textContent = patient.full_name;
  return row;
}

// Get the queue from the server and redraw the table
async function loadQueue() {
  try {
    const res = await fetch("/api/admin/queue");
    const queue = await res.json();

    queueBody.innerHTML = "";
    if (queue.length === 0) {
      queueBody.innerHTML = '<tr><td colspan="8" class="muted">No one is waiting.</td></tr>';
    }
    queue.forEach((patient) => queueBody.appendChild(makeRow(patient)));

    updated.textContent = "Live · Updated " + new Date().toLocaleTimeString();
  } catch (err) {
    updated.textContent = "Could not load the queue";
  }
}

// Send a PATCH request, then reload the queue
async function patchVisit(id, action, body) {
  const res = await fetch(`/api/admin/visits/${id}/${action}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json();
    alert(data.error);
  }
  loadQueue();
}

// Add patient form
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  formError.textContent = "";

  const patient = {
    fullName: form.elements.fullName.value,
    dateOfBirth: form.elements.dateOfBirth.value,
    healthCard: form.elements.healthCard.value,
    ctasLevel: form.elements.ctasLevel.value,
  };

  const res = await fetch("/api/admin/patients", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patient),
  });
  const data = await res.json();

  if (!res.ok) {
    formError.textContent = data.error;
    return;
  }

  codeText.textContent = data.visitId;
  codeBox.hidden = false;
  form.reset();
  loadQueue();
});

// Treated and Left buttons
queueBody.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }
  const id = button.dataset.id;

  if (button.dataset.action === "treated") {
    const notes = prompt("Treatment notes:");
    if (notes !== null) {
      patchVisit(id, "treated", { notes });
    }
  }

  if (button.dataset.action === "left") {
    if (confirm("Mark this patient as left without being seen?")) {
      patchVisit(id, "left", {});
    }
  }
});

// Change level drop-down
queueBody.addEventListener("change", (event) => {
  if (event.target.tagName === "SELECT") {
    patchVisit(event.target.dataset.id, "level", { ctasLevel: event.target.value });
  }
});

loadQueue();
setInterval(loadQueue, 30000);
