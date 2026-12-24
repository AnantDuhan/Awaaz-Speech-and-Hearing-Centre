# Aawaz staff API

Base address: `/api` on the website (Netlify passes it to the API server). Everything is JSON. Every endpoint except `GET /health` and `POST /auth/login` needs a signed-in staff member, which the browser handles with the `aawaz_session` cookie. Send requests with `credentials: "include"` (or same-origin `fetch`, which does this by default).

Admins can access all branches. Front desk and audiologists are restricted by the API to their assigned branch; a missing branch assignment blocks patient-data access. Admin branch filters do not constrain admins unless a branch is explicitly requested.

**Errors** always look like `{ "error": "not_found", "message": "Patient not found." }`. `message` is written for staff and is safe to show. Validation errors (400) add `issues: [{ path, message }]`.

| Status | Meaning |
| --- | --- |
| 400 | Something is missing or not valid (`issues` says what) |
| 401 | Not signed in, or the session has ended |
| 403 | Signed in, but this role can't do it. `error: "password_change_required"` means the temporary password must be changed first; `mfa_setup_required` means an admin or audiologist must enroll an authenticator |
| 404 | No such record |
| 409 | Conflicts with what's already there: a duplicate C.R. No. or report number, or a change to a final report |
| 415 | The body wasn't sent as JSON |
| 429 | Too many sign-in attempts (wait 15 minutes) |

Lists take `page` (from 1) and `pageSize`, and return `{ items, page, pageSize, total }`. Dates are `YYYY-MM-DD` in India time. Timestamps are ISO 8601 in UTC.

## Sign-in

| | Who | |
| --- | --- | --- |
| `POST /auth/login` | anyone | `{ email, password, mfaCode? }` → `{ user }` and the session cookie. Admins and audiologists must supply a TOTP or unused recovery code once enrolled, unless a reset/temporary password must be changed first. In that case patient data stays blocked until the password is changed and MFA is verified. Limited to 10 tries per 15 minutes. |
| `POST /auth/logout` | anyone | Ends the session. 204. |
| `GET /auth/me` | staff | `{ user }`, including `branchId`, `mustChangePassword`, `mfaEnabled`, `mfaEnrollmentRequired` and `mfaVerificationRequired`. Works while changing a temporary password or completing MFA. |
| `POST /auth/password` | staff | `{ currentPassword, newPassword }` (10+ characters). Signs out other devices. A password-reset user is routed to MFA verification after changing their password. 204. |
| `POST /auth/mfa/setup` | admin, audiologist | Creates or returns the pending authenticator secret and `otpauth://` setup URI. Requires `MFA_ENCRYPTION_KEY`. |
| `POST /auth/mfa/enable` | admin, audiologist | `{ code }` verifies the first TOTP and returns 10 one-time recovery codes. Save them securely; they are never shown again. |
| `POST /auth/mfa/verify` | admin, audiologist | `{ code }` verifies a TOTP or consumes a recovery code for a session awaiting its second factor. 204. |

## Staff accounts (admin)

| | |
| --- | --- |
| `GET /users` | Admin, with `branchName` and `lastLoginAt`. |
| `POST /users` | `{ name, email, role, branchId?, temporaryPassword }`. Role is `admin`, `audiologist` or `frontdesk`. 201. |
| `PATCH /users/:id` | Any of `{ name, role, branchId, active }`. Deactivating someone, or changing their role, signs them out. There must always be one active admin, and admins can't deactivate themselves. |
| `DELETE /users/:id` | Permanently removes an account and signs them out. Historical audit entries retain the staff ID and name. Admins can't delete themselves or the last active admin. 204. |
| `POST /users/:id/reset-password` | `{ temporaryPassword }`. They must change it at next sign-in before completing MFA; patient-data endpoints remain blocked until both steps are complete. 204. |
| `POST /users/:id/reset-mfa` | Another admin resets an admin's or audiologist's MFA and signs them out. The affected person must enroll again. |

Deleting an account requires confirmation in the staff screen. Deactivation remains available when the account should be retained for reactivation.

Admin and audiologist accounts require TOTP MFA. The encrypted authenticator secret needs a stable 32-byte `MFA_ENCRYPTION_KEY` (64 hex characters); production startup fails without it. Generate with `openssl rand -hex 32`, protect it separately from the database, and do not rotate it without a planned re-encryption/reset procedure.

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
| `POST /patients` | staff | Register a patient (fields below). The server assigns a unique C.R. No. (`CR-YYYY-NNN`, e.g. `CR-2026-001`); the serial restarts each calendar year in India time. 201. |
| `GET /patients/:id` | staff | `{ patient, reports }`: the full record and a summary of every report (number, status, date, PTA and degree per ear). Logged as `patient.view`. |
| `PATCH /patients/:id` | staff | Any patient fields. Changing `consentBy` re-dates consent; the existing `noticeVersion` stays unchanged unless a new registration is created. |
| `DELETE /patients/:id` | admin | `{ reason }`. Erases the patient and all their reports (e.g. consent withdrawn), unless an active legal hold blocks deletion. The audit log keeps only that it happened, by whom, and why, so don't put the patient's name in the reason. 204. |
| `GET /patients/:id/export` | admin | Downloads everything held about the patient as JSON (`patient-<id>.json`): details, every report version, and who opened the record when. For a data access request. |

Patient fields:

The C.R. No. is assigned automatically and cannot be supplied or changed by clients. New numbers use `CR-YYYY-NNN`, with at least three serial digits; existing numbers are kept.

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

The server adds `consentAt` (now) and `noticeVersion` (the privacy notice shown at registration). Existing patients keep their recorded notice version; changing who consented re-dates consent but does not imply that a newer notice was acknowledged.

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

## Appointments

| | Who | |
| --- | --- | --- |
| `GET /appointments?q=&branchId=&patientId=&status=&from=&to=` | staff | Paged appointments, with patient name/C.R. No., branch, assigned staff, time, duration, status and notes. Dates are interpreted in India time. Non-admins only see their branch. |
| `GET /appointments/assignees?branchId=` | staff | Active staff assigned to that branch; non-admins cannot request another branch. |
| `POST /appointments` | staff | `{ patientId, branchId?, assignedTo?, startsAt, durationMinutes?, notes? }`. The branch must be open and match the patient's home branch. `startsAt` is an ISO timestamp with a time zone. 201. |
| `PATCH /appointments/:id` | staff | Any of `{ startsAt, assignedTo, durationMinutes, status, notes }`. Status is `scheduled`, `completed`, `cancelled` or `no_show`. Marking completed records the completion time. |

There is no public booking flow or automated reminder service. A completed appointment contributes its scheduled visit date to retention calculations.

## Privacy requests and retention (admin)

| | |
| --- | --- |
| `GET /privacy-requests?q=&type=&status=` | Paged admin queue; requester and linked patient details are private to admins. |
| `POST /privacy-requests` | `{ patientId?, type, requesterName, requesterContact?, requesterRelation?, description? }`. Types: `access`, `correction`, `erasure`, `complaint`. 201. |
| `PATCH /privacy-requests/:id` | `{ status?, resolutionNote?, erasePatient? }`. Completing or declining requires a resolution note. Completing a linked erasure request also requires `erasePatient: true`, which permanently deletes the patient and reports; an active legal hold blocks it. The request record remains with `patientId: null`. |
| `GET /retention/due` | Paged patients due for review ten years after their latest report test date or completed appointment; registration date is used if there is no visit. Includes hold state. It flags records only and never erases automatically. |
| `PATCH /retention/:patientId/hold` | `{ held, reason }` places or releases a legal hold. Requires a reason for either action; hold changes are audited. A hold blocks all patient erasure endpoints. |

Use the admin Privacy & retention page for the review queue. Check legal obligations and identity before acting on a request; the queue is not a legal determination.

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

Actions include `auth.login`, `auth.login_failed`, `auth.logout`, `auth.password_change`, `auth.mfa_enabled`, `auth.mfa_reset`, `user.create`, `user.update`, `user.delete`, `user.reset_password`, `user.mfa_reset`, `branch.create`, `branch.update`, `patient.create`, `patient.view`, `patient.update`, `patient.erase`, `patient.export`, `report.create`, `report.view`, `report.update`, `report.delete_draft`, `report.finalize`, `report.amend`, `appointment.create`, `appointment.update`, `privacy_request.create`, `privacy_request.update`, `retention.hold_add`, `retention.hold_release`.

## Health

`GET /health` → `{ "ok": true }` when the API can reach the database. No sign-in needed.

## Not built yet

- Patients checking a report online by its number (`GET /verify/:reportNo` plus the last 4 digits of the mobile).
- Clinic settings (letterhead, audiologist details) stored on the server rather than in the site's code.
