# emergency-waitlist

For an architecture, file-by-file, API, and workflow overview, see the [codebase guide](docs/codebase.md).

## Using the application

Start the application with `npm start`, then open the appropriate page at
`http://localhost:3000`. Patients and medical staff use different workflows.

### Patient: check in and view your wait

1. Give the triage staff your name, date of birth, identification details,
   allergies, and information about your current symptoms or injury. The
   patient does not enter these medical details directly into the website.
2. The staff member records or looks up your patient information, enters your
   triage level, and records any applicable pain level and injury categories.
3. After the staff member saves your visit, ask them for the **visit ID** shown
   on screen. This number is your patient login code.
4. Open `http://localhost:3000/register.html`. Enter your first name, last
   name, and visit ID, then select **Check in**.
5. Your wait page shows your queue position and estimated wait. It refreshes
   automatically; the estimate can change as the queue changes. When staff
   move you into a treatment room, the page displays that you are being seen.

If the visit ID or name does not work, check the details with the triage desk.
The wait page is for viewing your own visit status; changes to patient and
triage information are made by staff.

### Medical staff: sign in and manage the triage dashboard

1. Open `http://localhost:3000/` and sign in with your staff email and
   password. For a database initialized with the included development seed
   data, see [Sample data](#sample-data).
2. On the dashboard, select **Add patient visit**.
3. For a returning patient, search by health card number or ID number and
   select the matching record. If the person is not on file, choose **New
   visitor patient** and enter their first name, last name, date of birth, and
   any available allergy or ID details.
4. Enter the CTAS level, and optionally record a pain level and select injury
   categories. Select **Save visit**. Give the patient the visit ID displayed
   in the success message so they can sign in and view their wait.
5. Use the dashboard to monitor the waiting queue, CTAS targets, and treatment
   rooms. Open a waiting patient's actions to change their CTAS level or move
   them one position up or down. Select **See now** to assign them to an
   available room.
6. When a visit is finished, select **Treated** and confirm (you can enter
   optional treatment notes), or select **Left** and confirm if the patient
   left without being seen.

The dashboard refreshes automatically. It has four treatment rooms; a patient
can only be moved into a room when one is available. Queue estimates are
guidance, not a guarantee.

## Developer setup

### Requirements

- **Node.js 18 or newer**: check with `node -v`. Node.js ships with npm, which this project needs for `npm ci` and `npm start`. If you do not have it yet, install it from the official page: https://nodejs.org/en/download
- **PostgreSQL** with **pgAdmin 4**: https://www.postgresql.org/download/
  Remember the password you choose for the `postgres` user during installation.

### 1. Get the code

```bash
git clone https://github.com/HaotianLIi/emergency-waitlist.git
cd emergency-waitlist
npm ci
```
`npm ci` installs the exact versions recorded in `package-lock.json`, which is the right choice for a fresh clone.
If you later add a package, run `npm install <name>` so the lock file updates too.

https://github.com/HaotianLIi/emergency-waitlist/tree/ERW-240-postgres-lab12

### 2. Create the database

In **pgAdmin**, create a database named `emergency_waitlist`, then run `docs/database/schema.sql` on it (Query Tool → open the file → F5).
This creates the tables and loads the sample data. The script drops and
recreates its tables first, so only run it against a development database
whose data you can replace.

### 3. Settings

Copy `.env.example` to `.env`, then set `DB_PASSWORD` to your own PostgreSQL password.
On macOS or Linux:
```bash
cp .env.example .env
```
On Windows PowerShell:
```powershell
Copy-Item .env.example .env
```
On Windows CMD:
```bat
copy .env.example .env
```
You can also make the file by hand in your editor. Its contents should be:
```
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your-postgres-password
DB_NAME=emergency_waitlist
```

`.env` stays on your computer (it is listed in `.gitignore`). Never commit it.

### 4. Run

```bash
npm start
```

Open http://localhost:3000.

### 5. Check that it works

Open http://localhost:3000/patients. You should see the sample patient records as JSON.

### Sample data

- The seed data creates five waiting visits, one patient already in a treatment
  room, and an earlier visit for Sam Patel.
- Staff sign-in accounts: `Frankie.Li@hospital.ca` and `Manzar@hospital.ca`.
  Both use the demo password `triage123`. Use these credentials only with a
  local development database.

The database design (tables, relationships, ERD) is in [`docs/database/db.md`](docs/database/db.md).

### Common problems

| Problem                                              | Fix                                                                           |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `password authentication failed for user "postgres"` | `DB_PASSWORD` in `.env` doesn't match your PostgreSQL password                |
| `relation "patients" does not exist`                 | `schema.sql` wasn't run, or it was run in a different database than `DB_NAME` |
| `Cannot find module 'pg'`                            | Run `npm ci` to install the packages                                          |
| `EADDRINUSE: address already in use :::3000`         | Another app uses port 3000: stop it, or set `PORT=3001` in `.env`             |
| `/patients` shows `{"error":"Server error"}`         | Read the error in the terminal running `npm start`                            |
