# Aawaz staff API

Base address: `/api` on the website (Netlify passes it to the API server). Everything is JSON. Every endpoint except `GET /health` and `POST /auth/login` needs a signed-in staff member, which the browser handles with the `aawaz_session` cookie. Send requests with `credentials: "include"` (or same-origin `fetch`, which does this by default).

**Errors** always look like `{ "error": "not_found", "message": "Patient not found." }`. `message` is written for staff and is safe to show. Validation errors (400) add `issues: [{ path, message }]`.

| Status | Meaning |
| --- | --- |
| 400 | Something is missing or not valid (`issues` says what) |
| 401 | Not signed in, or the session has ended |
| 403 | Signed in, but this role can't do it. `error: "password_change_required"` means the temporary password must be changed first |
| 404 | No such record |
| 409 | Conflicts with what's already there: a duplicate C.R. No. or report number, or a change to a final report |
| 415 | The body wasn't sent as JSON |
| 429 | Too many sign-in attempts (wait 15 minutes) |

Lists take `page` (from 1) and `pageSize`, and return `{ items, page, pageSize, total }`. Dates are `YYYY-MM-DD` in India time. Timestamps are ISO 8601 in UTC.

## Sign-in

| | Who | |
| --- | --- | --- |
| `POST /auth/login` | anyone | `{ email, password }` → `{ user }` and the session cookie. Limited to 10 tries per 15 minutes. |
| `POST /auth/logout` | anyone | Ends the session. 204. |
| `GET /auth/me` | staff | `{ user: { id, name, email, role, branchId, mustChangePassword } }`. Works with a temporary password. |
| `POST /auth/password` | staff | `{ currentPassword, newPassword }` (10+ characters). Signs out other devices. 204. |

## Staff accounts (admin)

| | |
| --- | --- |
| `GET /users` | Everyone, with `branchName` and `lastLoginAt`. |
| `POST /users` | `{ name, email, role, branchId?, temporaryPassword }`. Role is `admin`, `audiologist` or `frontdesk`. 201. |
| `PATCH /users/:id` | Any of `{ name, role, branchId, active }`. Deactivating someone, or changing their role, signs them out. There must always be one active admin, and admins can't deactivate themselves. |
| `DELETE /users/:id` | Permanently removes an account and signs them out. Historical audit entries retain the staff ID and name. Admins can't delete themselves or the last active admin. 204. |
| `POST /users/:id/reset-password` | `{ temporaryPassword }`. They must change it at next sign-in. 204. |

Deleting an account requires confirmation in the staff screen. Deactivation remains available when the account should be retained for reactivation.

## Branches

| | Who | |
| --- | --- | --- |
| `GET /branches` | staff | `{ items: [{ id, code, name, address, active }] }`. Seeded with KSP, JSP, BZP, RMN. |
| `POST /branches` | admin | `{ code, name, address?, active? }`. Codes are 2–6 capital letters. |
| `PATCH /branches/:id` | admin | Any of the same fields. |

## Patients

| | Who | |
| --- | --- | --- |
| `GET /patients?q=&branchId=` | staff | Search by name, C.R. No. or 3+ digits of the mobile. Newest visit first. Each item has `reportCount`, `lastTestDate`, `branchName`, and the mobile **masked** (`98••••••10`). |
| `POST /patients` | staff | Register a patient (fields below). The server assigns a unique C.R. No. (`CR-000001`, increasing globally). 201. |
| `GET /patients/:id` | staff | `{ patient, reports }`: the full record and a summary of every report (number, status, date, PTA and degree per ear). Logged as `patient.view`. |
| `PATCH /patients/:id` | staff | Any patient fields. Changing `consentBy` re-dates the consent. |
| `DELETE /patients/:id` | admin | `{ reason }`. Erases the patient and all their reports (e.g. consent withdrawn). The audit log keeps only that it happened, by whom, and why, so don't put the patient's name in the reason. 204. |
| `GET /patients/:id/export` | admin | Downloads everything held about the patient as JSON (`patient-<id>.json`): details, every report version, and who opened the record when. For a data access request. |

Patient fields:

The C.R. No. is assigned automatically and cannot be supplied or changed by clients. Existing patients without one receive a number when this migration runs; existing numbers are kept.

```jsonc
{
  "name": "…",                    // required
  "sex": "Female",                // "", "Male", "Female" or "Other"
  "dateOfBirth": "2019-04-02",    // optional
  "mobile": "98765 43210",
  "address": "…",
  "homeBranchId": "uuid",         // defaults to the staff member's branch
  "consentBy": "guardian",        // required: "self" or "guardian"
  "guardianName": "…",            // required when consentBy is "guardian"
  "guardianRelation": "Mother",
  "notes": "…"
}
```

The server adds `consentAt` (now) and `noticeVersion` (the privacy notice they saw).

## Reports

| | Who | |
| --- | --- | --- |
| `GET /reports?q=&patientId=&branchId=&status=&from=&to=` | staff | `q` matches the report number or patient name. `status` is `draft` or `final`, and `from`/`to` limit the test date. Each item has the patient's name, branch, and current PTA and printed degree per ear. |
| `POST /reports` | staff | `{ patientId, testDate, data, branchId?, reportNo? }` → a draft, version 1. Without `reportNo`, the server gives the next free `AWZ-YYMMDD-HHMM`. A number that's taken gets 409. 201. |
| `GET /reports/:id` | staff | `{ report, patient, version }`: the current version with `data`, `ptaRight`, `ptaLeft`, `degreeRight`, `degreeLeft` (as printed, e.g. "Mild Mixed Hearing Loss"). Logged as `report.view`. |
| `PATCH /reports/:id` | staff | Drafts only: any of `{ testDate, branchId, data }`. 409 for a final report. |
| `DELETE /reports/:id` | staff | Drafts only. 204. |
| `POST /reports/:id/finalize` | audiologist, admin | Signs the report off. It can't change after this. |
| `POST /reports/:id/amend` | audiologist, admin | Final reports only: `{ data, reason, testDate? }` adds the next version. 201. |
| `GET /reports/:id/versions` | staff | Every version, newest first: who made it, when, why, and its PTA and degree. |
| `GET /reports/:id/versions/:n` | staff | One version in full. Logged as `report.view`. |

`data` is what the report tool fills in and prints:

```jsonc
{
  "patient": { "name": "…", "age": "34", "sex": "Female", "doctorName": "", "mobile": "…", "address": "…" },
  "scaleId": "clinic",
  "degree":   { "right": "", "left": "Moderate Hearing Loss" },  // "" = use the degree from the PTA
  "lossType": { "right": "Mixed", "left": "" },                  // "", "Conductive", "Mixed", "Sensorineural"
  "thresholds": {
    "right": {
      "ac": { "500": { "value": "30", "status": "" }, "1000": { "value": "40", "status": "masked" } },
      "bc": { "500": { "value": "25", "status": "nr" } }
    },
    "left": { "ac": {}, "bc": {} }
  },
  "audiologist": { "name": "…", "qualification": "DHLS, BASLP", "registration": "CRR No. …" }
}
```

- Air conduction: 125, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000 Hz. Bone conduction: 250 to 4000 Hz. Any other frequency is refused.
- `value` is −10 to 120 dB HL, or "" when not tested. `status` is "", "masked", "nr" (no response) or "masked-nr".
- `degree` must be one of the clinic's bands: Normal Hearing Level, Minimal / Mild / Moderate / Moderately Severe / Severe / Profound Hearing Loss.
- The server works out PTA (500, 1000, 2000 Hz) and the degree with the report tool's own code. Never send them yourself. PTA is `null` when one of those frequencies is missing or has no response.

## Dashboard

`GET /stats/overview?branchId=` (staff):

```jsonc
{
  "today": "2026-12-24",
  "patients": 412,
  "reportsThisMonth": 61, "reportsLastMonth": 54, "openDrafts": 3,
  "byBranch": [{ "branchId": "…", "branchName": "Kashipur (Main Branch)", "reports": 38 }],
  "monthly": [{ "month": "2026-01", "reports": 40 }],              // always the last 12 months
  "degreeBandsLast90Days": [{ "band": "Mild Hearing Loss", "ears": 37 }]  // final reports, both ears
}
```

## Audit log (admin)

`GET /audit?userId=&entity=&entityId=&action=&from=&to=` lists entries newest first (`pageSize` up to 200): `{ id, at, action, entity, entityId, ip, details, userId, userName }`. The staff ID and name are snapshots, so they remain available after an account is deleted.

Actions: `auth.login`, `auth.login_failed`, `auth.logout`, `auth.password_change`, `user.create`, `user.update`, `user.delete`, `user.reset_password`, `branch.create`, `branch.update`, `patient.create`, `patient.view`, `patient.update`, `patient.erase`, `patient.export`, `report.create`, `report.view`, `report.update`, `report.delete_draft`, `report.finalize`, `report.amend`.

## Health

`GET /health` → `{ "ok": true }` when the API can reach the database. No sign-in needed.

## Not built yet

- Patients checking a report online by its number (`GET /verify/:reportNo` plus the last 4 digits of the mobile).
- Clinic settings (letterhead, audiologist details) stored on the server rather than in the site's code.
- Appointments.
