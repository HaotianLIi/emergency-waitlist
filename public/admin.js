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
const rooms = document.getElementById("rooms");
const updated = document.getElementById("updated");
const addToggle = document.getElementById("add-toggle");
const addPanel = document.getElementById("add-panel");

const ROOM_LABELS = ["Room A", "Room B"];

// Room label from the slot position (Room A, B, then C, D, ...)
function roomLabel(index) {
  const letter = String.fromCharCode(65 + index);
  return index < ROOM_LABELS.length ? ROOM_LABELS[index] : "Room " + letter;
}

// Join the name parts
function displayName(patient) {
  return (patient.first_name + " " + patient.last_name).trim();
}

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
        <button class="small" data-action="see-now" data-id="${patient.visit_id}">See now</button>
        <button class="success small" data-action="treated" data-id="${patient.visit_id}">Treated</button>
        <button class="outline small" data-action="left" data-id="${patient.visit_id}">Left</button>
      </div>
    </td>
  `;
  // textContent, so a name can never be read as HTML
  row.querySelector(".name").textContent = displayName(patient);
  return row;
}

// Draw one card for a patient being seen, or an empty slot when there is none
function makeRoomSlot(patient, index) {
  const card = document.createElement("div");
  card.className = "room-slot";

  const heading = document.createElement("h3");
  heading.textContent = roomLabel(index);
  card.appendChild(heading);

  const name = document.createElement("p");
  name.className = "name";
  name.textContent = displayName(patient);
  card.appendChild(name);

  card.insertAdjacentHTML(
    "beforeend",
    `<p><code>${patient.visit_id}</code> · <span class="badge ctas-${patient.ctas_level}">${patient.ctas_level} · ${LEVEL_NAMES[patient.ctas_level]}</span></p>
     <p class="muted">${patient.minutes_waited} min in room</p>
     <div class="row">
       <button class="success small" data-action="treated" data-id="${patient.visit_id}">Treated</button>
       <button class="outline small" data-action="left" data-id="${patient.visit_id}">Left</button>
     </div>`,
  );
  return card;
}

function makeEmptySlot(index) {
  const card = document.createElement("div");
  card.className = "room-slot";

  const heading = document.createElement("h3");
  heading.textContent = roomLabel(index);
  card.appendChild(heading);

  const text = document.createElement("p");
  text.className = "muted";
  text.textContent = "Empty";
  card.appendChild(text);
  return card;
}

// Always show at least two rooms; extra patients each get their own slot
function renderRooms(inProgress) {
  rooms.innerHTML = "";
  const count = Math.max(2, inProgress.length);
  for (let index = 0; index < count; index++) {
    if (inProgress[index]) {
      rooms.appendChild(makeRoomSlot(inProgress[index], index));
    } else {
      rooms.appendChild(makeEmptySlot(index));
    }
  }
}

// Numbers at the top of the page
function updateOverview(queue, inProgress) {
  let longest = 0;
  let over = 0;
  queue.forEach((patient) => {
    longest = Math.max(longest, patient.minutes_waited);
    if (patient.overTarget) {
      over++;
    }
  });
  document.getElementById("waiting-count").textContent = queue.length;
  document.getElementById("rooms-count").textContent = inProgress.length;
  document.getElementById("longest-wait").textContent = longest + " min";
  document.getElementById("over-count").textContent = over;
}

// Get the queue and rooms from the server, then redraw both
async function loadQueue() {
  const [queueSettled, roomsSettled] = await Promise.allSettled([
    fetch("/api/admin/queue"),
    fetch("/api/admin/visits/in-progress"),
  ]);

  let queue = [];
  let inProgress = [];

  try {
    if (roomsSettled.status === "fulfilled" && roomsSettled.value.ok) {
      inProgress = await roomsSettled.value.json();
      renderRooms(inProgress);
    } else {
      rooms.innerHTML = '<p class="muted">Could not load the rooms.</p>';
    }
  } catch (err) {
    rooms.innerHTML = '<p class="muted">Could not load the rooms.</p>';
  }

  try {
    if (queueSettled.status === "fulfilled" && queueSettled.value.ok) {
      queue = await queueSettled.value.json();

      queueBody.innerHTML = "";
      if (queue.length === 0) {
        queueBody.innerHTML = '<tr><td colspan="8" class="muted">No one is waiting.</td></tr>';
      }
      queue.forEach((patient) => queueBody.appendChild(makeRow(patient)));

      updated.textContent = "Live · Updated " + new Date().toLocaleTimeString();
    } else {
      updated.textContent = "Could not load the queue";
    }
  } catch (err) {
    updated.textContent = "Could not load the queue";
  }

  updateOverview(queue, inProgress);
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
    firstName: form.elements.firstName.value,
    lastName: form.elements.lastName.value,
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
  addPanel.hidden = true;
  addToggle.textContent = "Add patient";
  loadQueue();
});

// Show or hide the add patient form
addToggle.addEventListener("click", () => {
  addPanel.hidden = !addPanel.hidden;
  addToggle.textContent = addPanel.hidden ? "Add patient" : "Close";
  codeBox.hidden = true;
});

// Treated and Left, shared by the queue and the rooms
function handleClose(action, id) {
  if (action === "treated") {
    const notes = prompt("Treatment notes:");
    if (notes !== null) {
      patchVisit(id, "treated", { notes });
    }
  }

  if (action === "left") {
    if (confirm("Mark this patient as left without being seen?")) {
      patchVisit(id, "left", {});
    }
  }
}

// Buttons in the waiting room table
queueBody.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }
  const id = button.dataset.id;

  if (button.dataset.action === "see-now") {
    patchVisit(id, "see-now", {});
    return;
  }

  if (button.dataset.action === "treated" || button.dataset.action === "left") {
    handleClose(button.dataset.action, id);
  }
});

// Treated and Left inside the room cards
rooms.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }

  if (button.dataset.action === "treated" || button.dataset.action === "left") {
    handleClose(button.dataset.action, button.dataset.id);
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
