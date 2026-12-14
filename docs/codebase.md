# Codebase Guide

This guide describes the implemented application in this repository. It is an
educational hospital triage and emergency-department waitlist prototype built
with Node.js, Express, browser JavaScript, and PostgreSQL.

## Contents

- [How the application fits together](#how-the-application-fits-together)
- [Repository map](#repository-map)
- [Implemented workflows](#implemented-workflows)
- [HTTP API](#http-api)
- [Data model](#data-model)
- [Local development](#local-development)
- [Current limitations and documentation drift](#current-limitations-and-documentation-drift)

## How the application fits together

```text
Browser pages in public/
        │ fetch() / JSON
        ▼
Express app in server.js
   ├── /api/patient/*  → routes/patient.js
   ├── /api/admin/*    → routes/admin.js
   ├── /patients       → server.js
   └── static files    → public/
        │
        ▼
PostgreSQL via the shared pool in db.js
        │
        └── Queue rules and queries in queue.js
```

`server.js` loads environment variables, configures Express JSON parsing,
mounts the API routers, serves `public/`, and starts the HTTP server. The
route modules use the shared PostgreSQL connection pool from `db.js`.
`queue.js` contains the SQL for assembling the waiting queue and the
server-side position and wait estimate used by the patient API.

The browser code uses `fetch()` and DOM APIs; there is no frontend framework
or build step. The staff dashboard refreshes its queue and room data every 30
seconds. The patient wait page refreshes its status every 15 seconds.

## Repository map

| Path                                       | Responsibility                                                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `server.js`                                | Express setup, static file hosting, router mounting, and `GET /patients`.                                                          |
| `db.js`                                    | Shared `pg` connection pool, configured from environment variables.                                                                |
| `queue.js`                                 | Waiting-queue SQL, patient wait-position calculation, and CTAS target comparison.                                                  |
| `routes/admin.js`                          | Staff sign-in, patient lookup, visit creation, queue management, room assignment, and visit closing.                               |
| `routes/patient.js`                        | Patient check-in verification and an individual visit's current status/position.                                                   |
| `public/index.html`                        | Staff sign-in page; its inline script calls the staff sign-in API.                                                                 |
| `public/dashboard.html`                    | Staff dashboard markup, dialogs, and templates used to render visits.                                                              |
| `public/dashboard.js`                      | Dashboard rendering, API calls, refresh behavior, and staff actions.                                                               |
| `public/register.html`                     | Patient check-in form.                                                                                                             |
| `public/register.js`                       | Validates and submits patient check-in, then navigates to the wait page.                                                           |
| `public/wait.html`                         | Patient's wait-status page.                                                                                                        |
| `public/wait.js`                           | Renders waiting/in-progress/closed states and refreshes the patient status.                                                        |
| `public/queue.js`                          | Browser-side wait display rules and a small wrapper for the patient wait API. Despite its name, it does not fetch the staff queue. |
| `public/style.css`                         | Shared styles for the public and staff pages, including responsive and accessibility-related styles.                               |
| `public/patient.html`, `public/patient.js` | Placeholder files; they do not currently implement a separate patient workflow.                                                    |
| `docs/database/schema.sql`                 | PostgreSQL table definitions, constraints, indexes, and development seed data. Running it drops and recreates the listed tables.   |
| `docs/database/db.md`                      | Database design narrative and example queries; some descriptions no longer match the implemented app.                              |
| `docs/database/schema.png`                 | Database diagram image; some entities and columns shown are not in the current SQL schema.                                         |
| `package.json`                             | Runtime dependencies and npm scripts.                                                                                              |
| `.gitignore`                               | Excludes `node_modules/`, `.env`, and `.DS_Store`.                                                                                 |
| `.prettierrc`                              | Prettier formatting preferences.                                                                                                   |

`node_modules/` contains installed dependencies and is not application source.
`package-lock.json` records the npm dependency tree.

## Implemented workflows

### Staff workflow

1. Staff sign in on `index.html`; the browser sends credentials to
   `POST /api/admin/signin`.
2. On success, the browser stores the returned staff ID in
   `sessionStorage` and opens `dashboard.html`.
3. The dashboard loads the waiting queue, in-progress rooms, and injury
   categories from the admin API.
4. Staff can look up a patient by health card or ID number, or enter a new
   visitor's details. They then set CTAS level and optional pain/injury data
   and submit a new visit.
5. A new visit is assigned the next queue position. Staff can change its CTAS
   level, move it one queue position, or assign it to an available treatment
   room.
6. Staff can close an open visit as treated (with optional notes) or as left
   without being seen.

The dashboard displays five CTAS levels and four treatment-room slots. Queue
order is based first on saved `queue_position`; CTAS and registration time
break ties. Estimated wait time uses 15 minutes per person ahead, rounded to
five-minute increments. A visit is shown as over target when its waited time
exceeds its CTAS target; CTAS 1 is excluded from that indicator.

### Patient workflow

1. The patient enters their first name, last name, and visit ID on
   `register.html`.
2. The browser sends those details to `POST /api/patient/signin`. The server
   verifies the name against an open visit and returns the visit ID.
3. The browser opens `wait.html?visitId=...`, which requests
   `GET /api/patient/wait/:visitId` and refreshes periodically.
4. The page shows an estimated position/wait while waiting, a being-seen
   message while the visit is in progress, or an out-of-queue message after
   the visit closes.

## HTTP API

All request and response bodies use JSON unless noted. Admin paths below are
prefixed with `/api/admin`; patient paths are prefixed with `/api/patient`.

| Method and path                        | Purpose                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| `POST /api/admin/signin`               | Verify staff email and password; return staff ID and name.                           |
| `GET /api/admin/patients/lookup?q=...` | Find patient records by health card number or ID number.                             |
| `GET /api/admin/injury-types`          | Return available injury categories.                                                  |
| `GET /api/admin/queue`                 | Return waiting visits with position, wait estimate, and target status.               |
| `GET /api/admin/visits/in-progress`    | Return visits assigned to treatment rooms.                                           |
| `POST /api/admin/visits`               | Link or create a patient and create a triaged visit.                                 |
| `PATCH /api/admin/visits/:id/level`    | Change the CTAS level of a waiting visit.                                            |
| `PATCH /api/admin/visits/:id/move`     | Move a waiting visit one position up or down.                                        |
| `PATCH /api/admin/visits/:id/see-now`  | Assign a waiting visit to the lowest-numbered available room.                        |
| `PATCH /api/admin/visits/:id/treated`  | Close an open visit as treated, optionally saving notes.                             |
| `PATCH /api/admin/visits/:id/left`     | Close an open visit as left without being seen.                                      |
| `POST /api/patient/signin`             | Verify a visit ID and patient name for an open visit.                                |
| `GET /api/patient/wait/:visitId`       | Return a visit's current status and, while waiting, its queue position and estimate. |
| `GET /patients`                        | Return all patient rows as JSON; useful for local development.                       |

Admin dashboard requests send the staff ID in the `x-staff-id` header. Patient
wait requests use the visit ID in the URL. See the route files for validation,
status codes, and exact response shapes.

## Data model

The live database definition is [`database/schema.sql`](database/schema.sql).
It defines six tables:

| Table            | Role                                                                             |
| ---------------- | -------------------------------------------------------------------------------- |
| `patients`       | One row per person, including identifying details and allergies.                 |
| `visits`         | One row per emergency visit, with CTAS, status, queue position, room, and notes. |
| `priorities`     | CTAS levels 1–5, names, and target wait times.                                   |
| `staff`          | Staff sign-in records; passwords are stored as bcrypt hashes.                    |
| `injury_types`   | Lookup values used for injury choices.                                           |
| `visit_injuries` | Join table relating visits to selected injury types.                             |

A patient can have many visits. A visit belongs to one patient, one staff
member, and one priority. Visits and injury types have a many-to-many
relationship through `visit_injuries`. The schema enforces allowed status,
room, queue-position, CTAS, and pain values; it also prevents two in-progress
visits from using the same room.

[`database/db.md`](database/db.md) provides the fuller design explanation and
sample queries. Compare it with `schema.sql` when making changes, because the
narrative and ERD image include some legacy fields/tables that the SQL does
not create.

## Local development

### Requirements

- Node.js 18 or newer
- PostgreSQL 14 or newer
- npm

### Setup and run

1. Install JavaScript dependencies:

   ```sh
   npm install
   ```

2. Create a development database named `emergency_waitlist`, then run
   [`database/schema.sql`](database/schema.sql) against it. **The script drops
   and recreates its tables and reloads sample data. Do not run it against a
   database whose data you need to keep.**

3. Create a `.env` file in the repository root with your local PostgreSQL
   connection settings:

   ```dotenv
   PORT=3000
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=your-postgres-password
   DB_NAME=emergency_waitlist
   ```

   The `.env.example` mentioned in the original setup notes is not present in
   the current repository. `.env` is ignored by Git; do not commit credentials.

4. Start the server:

   ```sh
   npm start
   ```

5. Open <http://localhost:3000>. Staff sign-in is at `/`; the patient check-in
   page is `/register.html`.

The seed data in `schema.sql` includes demo staff accounts for Frankie Li and
Manzar. Both seed accounts use the demo password `triage123`; use these only
with a local development database.

### npm scripts

| Command          | Behavior                                                                       |
| ---------------- | ------------------------------------------------------------------------------ |
| `npm start`      | Run `node server.js`.                                                          |
| `npm test`       | Currently a placeholder that exits with an error; no test suite is configured. |
| `npm run format` | Run Prettier with `--write .`.                                                 |

## Current limitations and documentation drift

- This is a classroom prototype, not a production clinical system. The app
  handles health-related data and currently has no robust server-side staff
  session/authentication mechanism: a client-supplied `x-staff-id` is not an
  authenticated session, and most admin endpoints do not require it. Do not
  deploy with real patient information.
- `GET /patients` returns all patient rows and is not access-controlled.
- The database design narrative and ERD are not fully synchronized with the
  current schema. For implementation work, treat `schema.sql` and the actual
  route/query code as authoritative.
- The README and database narrative list different demo staff from the seed
  data. The accounts documented above are the ones currently inserted by
  `schema.sql`.
- No automated tests or build step are currently configured in `package.json`.
