# emergency-waitlist

## Developer setup

### Requirements
- **Node.js 18 or newer**: check with `node -v`
- **PostgreSQL** with **pgAdmin 4**: https://www.postgresql.org/download/
  Remember the password you choose for the `postgres` user during installation.

### 1. Get the code
```bash
git clone https://github.com/HaotianLIi/emergency-waitlist.git
cd emergency-waitlist
npm install
```
https://github.com/HaotianLIi/emergency-waitlist/tree/ERW-240-postgres-lab12
### 2. Create the database
In **pgAdmin**, create a database named `emergency_waitlist`, then run `docs/database/schema.sql` on it (Query Tool → open the file → F5).
This creates the tables and loads the sample data.

### 3. Settings
Copy the example settings file and add your own PostgreSQL password:
```bash
cp .env.example .env
```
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
Open http://localhost:3000/patients. You should see the 5 sample patients as JSON.

### Sample data
- 5 patients waiting in the queue, plus one earlier visit (Sam Patel) as patient history.
- 2 staff accounts for the staff sign-in (coming in T09):
  `dana.morgan@hospital.example` and `ken.ito@hospital.example`, password `triage123`.

The database design (tables, relationships, ERD) is in [`docs/database/db.md`](docs/database/db.md).

### Common problems
| Problem | Fix |
|---|---|
| `password authentication failed for user "postgres"` | `DB_PASSWORD` in `.env` doesn't match your PostgreSQL password |
| `relation "patients" does not exist` | `schema.sql` wasn't run, or it was run in a different database than `DB_NAME` |
| `Cannot find module 'pg'` | Run `npm install` |
| `EADDRINUSE: address already in use :::3000` | Another app uses port 3000: stop it, or set `PORT=3001` in `.env` |
| `/patients` shows `{"error":"Server error"}` | Read the error in the terminal running `npm start` |
