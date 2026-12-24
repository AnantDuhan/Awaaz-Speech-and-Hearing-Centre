# Aawaz staff API

The backend for the clinic's staff: sign-in, patients, hearing reports with version history, and an audit log of who saw or changed what. The public website stays a static site on Netlify. This server runs separately, and Netlify passes `/api/*` through to it, so staff use one address.

Node.js 22.9+, Express 5, TypeScript, Postgres (via Drizzle ORM), zod for input checks, Argon2id for passwords. The PTA and degree of hearing loss come from the website's own `src/lib/audiometry.ts`, so the server and the printed report always agree.

Every endpoint is listed in [API.md](API.md).

## Run it on your computer

No database to install: locally it uses an embedded Postgres (PGlite) kept in `server/.data/`.

```bash
cd server
npm install
cp .env.example .env
openssl rand -hex 32          # put the output in .env as MFA_ENCRYPTION_KEY
SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_NAME="Your Name" npm run seed   # prints a temporary password once
npm run dev                # http://localhost:8787/api/health
```

```bash
npm test                   # every test file runs on its own in-memory database
npm run typecheck
npm run build && npm start # the production build
```

With the website: start this (`npm run dev`), then run `npm run dev` in the repo's root and open http://localhost:3000/admin. The site's dev server passes `/api` here, so `ALLOWED_ORIGINS` in `.env` must include `http://localhost:3000` (the example does).

To run the tests on a real Postgres server instead, give a user that may create databases: `TEST_DATABASE_URL=postgres://user:pass@localhost:5432/postgres npm test`. Each test file makes a throwaway database and drops it afterwards.

## Put it online

The API and the database should be in the same region, close to the clinic. One way that works:

1. **Database.** Create a Postgres database on a managed service with daily backups and point-in-time restore, e.g. Neon (region `ap-southeast-1`, Singapore) or Supabase (`ap-south-1`, Mumbai). Copy its connection string.
2. **API.** Create a web service from this GitHub repo on a host such as Render (Singapore region) or Railway:
   - Root directory: `server`
   - Build command: `npm ci && npm run build`
   - Start command: `npm start` (it applies any new database migrations on start)
   - Health check: `/api/health`
   - Environment: `NODE_ENV=production`, `DATABASE_URL=<connection string>`, `ALLOWED_ORIGINS=https://awaaz-speech-hearing.netlify.app` (the site's real address), `TRUST_PROXY=2`, and `MFA_ENCRYPTION_KEY=<output of openssl rand -hex 32>`.
   - Use an always-on plan. Free plans go to sleep when idle, and the first sign-in of the day would then take a minute.
3. **First admin.** In the host's shell: `SEED_ADMIN_EMAIL=… SEED_ADMIN_NAME="…" node dist/seed.js`. It adds the four branches, creates the admin and prints a temporary password. That person must change it at first sign-in.
4. **Connect the site.** In the repo's `netlify.toml`, set the `/api/*` redirect to the API's address, then redeploy the site. Check that `https://<site>/api/health` answers `{"ok":true}`, then sign in at `https://<site>/admin` or open `https://<site>/tools/hearing-report`. All staff roles may use the standalone report tool under their usual permissions; admin and audiologist accounts still require MFA, and Front Desk access remains branch-limited and draft-only.

Signing in only works over HTTPS in production (the cookie is `Secure`).

## Who can do what

| | Front desk | Audiologist | Admin |
| --- | :-: | :-: | :-: |
| Find, register and edit patients | ✓ | ✓ | ✓ |
| Create and edit draft reports, delete drafts | ✓ | ✓ | ✓ |
| Finalise a report, amend a final report | | ✓ | ✓ |
| Schedule and update appointments | ✓ | ✓ | ✓ |
| Staff accounts, branches, audit log | | | ✓ |
| Erase a patient, export a patient's data | | | ✓ |
| Privacy request queue, retention review and legal holds | | | ✓ |

Non-admin staff are restricted to their assigned branch in the API. Admins may access every branch. Front desk and audiologist accounts must be assigned to a branch. Appointments must be at the patient's home branch; transfer the patient first if needed.

## How records work

- **Patients** hold contact details, who agreed to the privacy notice (the patient, or a parent or guardian for a child) and when, and which version of the notice they saw (`NOTICE_VERSION` in `src/config.ts`).
- **Reports** start as drafts that anyone can edit. Once an audiologist finalises one, it never changes. A correction ("amend") adds version 2, 3… with a reason, and every earlier version stays readable.
- **Appointments** record branch, date/time, assigned staff member, manual status and coordination notes. Marking a visit completed records it as a retention visit. There is no public booking or automatic reminder service.
- **Privacy requests** are entered and reviewed by admins. Completion of a linked erasure request explicitly erases the patient and reports; an active legal hold blocks erasure. The request itself remains in the queue with its patient link removed.
- **Retention review** flags records ten years after the latest report test date or completed appointment, falling back to the registration date when there is no visit. It never deletes records automatically. An admin must review legal obligations and any hold, then decide whether to erase.
- **Report numbers** use the report tool's format, `AWZ-YYMMDD-HHMM` in India time. The server adds `-2`, `-3` when several reports start in the same minute, and refuses a number that's already used.
- **The audit log** records sign-ins (and failed ones), and every time a patient or report is opened, created, changed, finalised, exported or erased: who, when, from which IP address. It holds staff name snapshots, IDs and report numbers, never patient names or test results. The database itself refuses to change or empty it, or to delete entries less than a year old (`drizzle/0001_audit_log_guard.sql`). Deleting a staff account doesn't remove its audit history.

## Backups and recovery

The scripts below work with any PostgreSQL provider that permits `pg_dump`/`pg_restore`. They stream a custom-format dump directly into GPG public-key encryption; they do not write an unencrypted dump. Install PostgreSQL client tools and GPG on the backup operator's machine. Verify the GPG recipient fingerprint out of band, keep the matching private key separately, and make sure the key can be recovered by an authorised second person.

```bash
cd server
export DATABASE_URL='postgres://…'              # use a protected environment or .pgpass
export BACKUP_RECIPIENT='verified GPG fingerprint'
bash scripts/backup-postgres.sh /secure/backups/aawaz-$(date +%F-%H%M).dump.gpg
```

Schedule that command daily on a restricted machine or provider scheduler. Store encrypted copies in a separate region/account and monitor failures and available storage. Keep database credentials and the GPG private key out of the repository and backup directory.

At least quarterly, restore a recent backup into an isolated, disposable staging database (never production). The restore script requires an explicit target label and replaces objects in that database:

```bash
export DATABASE_URL='postgres://…/aawaz_restore_test'
RESTORE_TARGET='isolated restore test' RESTORE_CONFIRM='isolated restore test' \
  bash scripts/restore-postgres.sh /secure/backups/aawaz-YYYY-MM-DD-HHMM.dump.gpg
DATABASE_URL="$DATABASE_URL" bash scripts/verify-postgres-restore.sh
```

Compare the displayed patient, report and audit counts with the backup point's expected counts, run the server health check against the restored database, and exercise a staff sign-in and report read using a restricted test environment. Record the backup timestamp, restore duration, validation result and any follow-up action without copying patient details into the record. These scripts do not schedule backups or substitute for the provider's point-in-time recovery.

Tables are in `src/db/schema.ts`. After changing it, run `npm run db:generate` to write the next migration into `drizzle/`, and commit it.

## Security built in

- Passwords: Argon2id. New staff get a temporary password and must change it before anything else. For an admin or audiologist with MFA, a reset-password sign-in is limited to changing that password first; MFA verification is required immediately afterwards and before any patient data is available. Changing or resetting a password signs that person out on every other device. Deactivating someone signs them out at once.
- Sessions: a random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie limited to `/api`. Only its SHA-256 is stored. A session ends after 12 hours without use, and after 7 days in any case.
- Sign-in: 10 tries per 15 minutes for each address and email. A wrong email and a wrong password get the same answer and take the same time. Admins and audiologists must set up TOTP MFA; recovery codes are single-use. The TOTP secret is encrypted at rest using `MFA_ENCRYPTION_KEY`. Keep a protected copy of this key; a lost key requires an admin to reset affected accounts' MFA.
- Requests: changes from other websites are refused (`Origin` check), bodies must be JSON, and every input is checked. Thresholds must be −10 to 120 dB HL at the tool's own frequencies, and degrees must come from the clinic's scale.
- Responses: `Cache-Control: no-store`, security headers from helmet, and no password hashes, ever. The patients list masks mobile numbers (`98••••••10`). The full number is only on the patient's own page.
- Logs: method, path, status and time only. Never query strings or bodies, because those can hold patient names.
- The website's offline service worker never touches `/api/` requests, so no patient data is saved on the device.

## The law: what the clinic still has to do

The Digital Personal Data Protection Act 2023 and DPDP Rules 2025 have phased commencement; most duties start from 13 May 2027. Penalties go up to ₹250 crore for not keeping data secure. This is a summary, not legal advice: have a lawyer check the clinic's setup before going live.
Primary references: [DPDP Act 2023 (MeitY)](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf) and [DPDP Rules 2025 (MeitY)](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa).

The code covers access control, the access log, the one-year log retention, versioned consent, erasure (`DELETE /api/patients/:id`) and access requests (`GET /api/patients/:id/export`). The clinic has to:

- [ ] **Review and approve the privacy wording.** The registration form and public `/privacy-policy` page describe the clinic's 10-year retention period, information categories, purposes, recipients, rights and complaint contact; `/terms-and-conditions` covers website use and services. Have a lawyer and the clinic verify the wording and operational practices before relying on it; bump `NOTICE_VERSION` when the registration notice changes.
- [ ] **Assign someone to monitor the privacy contact channels** and handle data requests and complaints.
- [ ] **Review the retention queue regularly.** The admin Privacy & retention page flags records due after 10 years; staff must confirm legal obligations, review holds and decide whether to erase them. No record is erased automatically.
- [ ] **Have a breach plan.** If data leaks, tell the Data Protection Board and the affected people, with a full report within 72 hours.
- [ ] **Sign data-processing terms** with the hosting and database providers. Schedule encrypted daily backups, monitor the job, and test an isolated restore at least quarterly using the runbook above.
- [ ] **Look after staff accounts.** One account per person, never shared. Remove leavers the same day. Review the audit log regularly.
- [ ] **Sign out on shared computers.** Use screen locks on the clinic's PCs and phones.
- [ ] **Children:** when a parent or guardian gives consent, record their name. Clinics and healthcare professionals don't need the Rules' separate "verifiable parental consent" check for data used to provide healthcare, but only for that purpose.
