"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  api,
  type PrivacyRequest,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
  type RetentionItem,
} from "@/lib/staffApi";
import { formatDateTime, formatDay } from "../format";
import { AdminOnly } from "./AdminOnly";
import { ErrorNotice, Field, Loading, Pager, useDebounced, useLoad } from "../ui";
import styles from "../admin.module.css";

const PAGE_SIZE = 25;

export function PrivacyPage() {
  return (
    <AdminOnly>
      <PrivacyDashboard />
    </AdminOnly>
  );
}

function PrivacyDashboard() {
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const requests = useLoad(
    () =>
      api.privacyRequests.list({
        status: status ? (status as PrivacyRequestStatus) : undefined,
        type: type ? (type as PrivacyRequestType) : undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    [status, type, page],
  );
  const reload = () => requests.reload();

  return (
    <>
      <header className={styles.titleBlock}>
        <h1 className={styles.title}>Privacy requests & retention</h1>
        <p className={styles.subtitle}>Track requests, review records due for erasure, and record any legal holds. Nothing is erased automatically.</p>
      </header>

      <PrivacyRequestForm onAdded={reload} />

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Request queue</h2>
          <span className={styles.cardNote}>Admin-only · verify the requester before exporting or changing patient data.</span>
        </div>
        <div className={styles.filters}>
          <div className={styles.field} style={{ flex: "0 1 210px" }}>
            <label htmlFor="privacy-type-filter" className={styles.label}>Request type</label>
            <select id="privacy-type-filter" className={styles.input} value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}>
              <option value="">All types</option>
              <option value="access">Access</option>
              <option value="correction">Correction</option>
              <option value="erasure">Erasure</option>
              <option value="complaint">Complaint</option>
            </select>
          </div>
          <div className={styles.field} style={{ flex: "0 1 210px" }}>
            <label htmlFor="privacy-status-filter" className={styles.label}>Status</label>
            <select id="privacy-status-filter" className={styles.input} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              <option value="received">Received</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="declined">Declined</option>
            </select>
          </div>
        </div>
        <ErrorNotice error={requests.error} />
        {!requests.data ? <Loading /> : (
          <>
            {requests.data.items.length === 0 ? <p className={styles.cardNote}>No privacy requests match these filters.</p> : (
              <div className={styles.stack} style={{ gap: 12 }}>
                {requests.data.items.map((request) => <PrivacyRequestRow key={request.id} request={request} onChanged={reload} />)}
              </div>
            )}
            <Pager page={page} pageSize={PAGE_SIZE} total={requests.data.total} onPage={setPage} noun="requests" />
          </>
        )}
      </section>

      <RetentionReview />
    </>
  );
}

function PrivacyRequestForm({ onAdded }: { onAdded: () => void }) {
  const [patientQuery, setPatientQuery] = useState("");
  const [patientId, setPatientId] = useState("");
  const [type, setType] = useState<PrivacyRequestType>("access");
  const [requesterName, setRequesterName] = useState("");
  const [requesterContact, setRequesterContact] = useState("");
  const [requesterRelation, setRequesterRelation] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const search = useDebounced(patientQuery.trim());
  const patients = useLoad(() => api.patients.list({ q: search || undefined, pageSize: 100 }), [search]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.privacyRequests.create({
        patientId: patientId || null,
        type,
        requesterName,
        requesterContact,
        requesterRelation,
        description,
      });
      setPatientId("");
      setPatientQuery("");
      setRequesterName("");
      setRequesterContact("");
      setRequesterRelation("");
      setDescription("");
      onAdded();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>Record a request or complaint</h2>
      <ErrorNotice error={error} title="Request not recorded." />
      <ErrorNotice error={patients.error} />
      <form className={styles.form} onSubmit={submit}>
        <div className={styles.fields}>
          <Field label="Request type" htmlFor="privacy-type" required>
            <select id="privacy-type" className={styles.input} value={type} onChange={(event) => setType(event.target.value as PrivacyRequestType)}>
              <option value="access">Access to data</option>
              <option value="correction">Correction</option>
              <option value="erasure">Erasure</option>
              <option value="complaint">Complaint</option>
            </select>
          </Field>
          <Field label="Patient (optional)" htmlFor="privacy-patient-search" hint="Linking a patient helps staff follow up. Verify identity before disclosing or erasing data.">
            <input id="privacy-patient-search" className={styles.input} value={patientQuery} onChange={(event) => { setPatientQuery(event.target.value); setPatientId(""); }} placeholder="Search by patient name or C.R. No." />
          </Field>
          <Field label="Linked patient" htmlFor="privacy-patient">
            <select id="privacy-patient" className={styles.input} value={patientId} onChange={(event) => setPatientId(event.target.value)}>
              <option value="">No patient linked</option>
              {(patients.data?.items ?? []).map((patient) => <option key={patient.id} value={patient.id}>{patient.name} · {patient.crNo}</option>)}
            </select>
          </Field>
          <Field label="Requester name" htmlFor="privacy-requester-name" required>
            <input id="privacy-requester-name" className={styles.input} maxLength={80} value={requesterName} onChange={(event) => setRequesterName(event.target.value)} required />
          </Field>
          <Field label="Contact details" htmlFor="privacy-requester-contact" optional>
            <input id="privacy-requester-contact" className={styles.input} maxLength={120} value={requesterContact} onChange={(event) => setRequesterContact(event.target.value)} />
          </Field>
          <Field label="Relationship to patient" htmlFor="privacy-requester-relation" optional>
            <input id="privacy-requester-relation" className={styles.input} maxLength={80} value={requesterRelation} onChange={(event) => setRequesterRelation(event.target.value)} />
          </Field>
        </div>
        <Field label="Request details" htmlFor="privacy-description" optional hint="Keep this brief; don't add unnecessary health information.">
          <textarea id="privacy-description" className={styles.input} rows={2} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div className={styles.actions}>
          <button type="submit" className={styles.btn} disabled={busy || !requesterName.trim()}>{busy ? "Recording…" : "Record request"}</button>
        </div>
      </form>
    </section>
  );
}

function PrivacyRequestRow({ request, onChanged }: { request: PrivacyRequest; onChanged: () => void }) {
  const [status, setStatus] = useState<PrivacyRequestStatus>(request.status);
  const [note, setNote] = useState(request.resolutionNote);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const resolved = request.status === "completed" || request.status === "declined";
  const erasurePending = request.type === "erasure" && request.patientId !== null;

  const save = async (nextStatus = status, erasePatient = false) => {
    setBusy(true);
    setError(null);
    try {
      await api.privacyRequests.update(request.id, { status: nextStatus, resolutionNote: note, erasePatient });
      setStatus(nextStatus);
      onChanged();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={styles.card} style={{ padding: 18, boxShadow: "none", border: "1px solid var(--line)" }}>
      <div className={styles.cardHead}>
        <div>
          <h3 className={styles.cardTitle}>{request.type[0].toUpperCase() + request.type.slice(1)} request</h3>
          <p className={styles.cardNote}>Received {formatDateTime(request.receivedAt)}</p>
        </div>
        <span className={`${styles.chip} ${request.status === "completed" ? styles.chipFinal : request.status === "declined" ? styles.chipOff : styles.chipDraft}`}>
          {request.status.replace("_", " ")}
        </span>
      </div>
      <dl className={styles.details}>
        <div><dt>Requester</dt><dd>{request.requesterName}{request.requesterRelation ? ` · ${request.requesterRelation}` : ""}</dd></div>
        <div><dt>Contact</dt><dd>{request.requesterContact || "—"}</dd></div>
        <div><dt>Patient</dt><dd>{request.patientId ? <Link href={`/admin/patients/view?id=${request.patientId}`}>{request.patientName} · {request.patientCrNo}</Link> : "Not linked"}</dd></div>
        {request.description ? <div><dt>Details</dt><dd style={{ whiteSpace: "pre-line" }}>{request.description}</dd></div> : null}
      </dl>
      <ErrorNotice error={error} />
      <div className={styles.fields}>
        <Field label="Status" htmlFor={`request-status-${request.id}`}>
          <select id={`request-status-${request.id}`} className={styles.input} value={status} onChange={(event) => setStatus(event.target.value as PrivacyRequestStatus)}>
            <option value="received">Received</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="declined">Declined</option>
          </select>
        </Field>
        <Field label="Resolution note" htmlFor={`request-note-${request.id}`} hint="Required to complete or decline. Don't include the patient's name.">
          <textarea id={`request-note-${request.id}`} className={styles.input} rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </div>
      <div className={styles.actions} style={{ marginTop: 12 }}>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy} onClick={() => save()}>{busy ? "Saving…" : "Save update"}</button>
        {!resolved ? (
          <>
            {erasurePending ? (
              <button type="button" className={`${styles.btn} ${styles.btnDangerSolid}`} disabled={busy || note.trim().length < 5} onClick={() => {
                if (window.confirm("Permanently erase this patient's account and all reports? This cannot be undone. Check legal holds and identity verification first.")) void save("completed", true);
              }}>
                Complete & erase
              </button>
            ) : (
              <button type="button" className={styles.btn} disabled={busy || note.trim().length < 5} onClick={() => save("completed")}>Complete</button>
            )}
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy || note.trim().length < 5} onClick={() => save("declined")}>Decline</button>
          </>
        ) : null}
      </div>
    </article>
  );
}

function RetentionReview() {
  const [page, setPage] = useState(1);
  const due = useLoad(() => api.retention.due({ page, pageSize: PAGE_SIZE }), [page]);
  return (
    <section className={styles.card}>
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>Records due for retention review</h2>
        <span className={styles.cardNote}>Ten years after the last recorded visit, or registration if no visit is recorded.</span>
      </div>
      <p className={styles.small}>Review applicable legal duties and active legal holds before any erasure. This list flags records for a human decision; it never deletes them.</p>
      <ErrorNotice error={due.error} />
      {!due.data ? <Loading /> : (
        <>
          {due.data.items.length === 0 ? <p className={styles.cardNote}>No patient records are currently due for review.</p> : (
            <div className={styles.stack} style={{ gap: 12 }}>
              {due.data.items.map((item) => <RetentionRow key={item.id} item={item} onChanged={due.reload} />)}
            </div>
          )}
          <Pager page={page} pageSize={PAGE_SIZE} total={due.data.total} onPage={setPage} noun="records" />
        </>
      )}
    </section>
  );
}

function RetentionRow({ item, onChanged }: { item: RetentionItem; onChanged: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const changeHold = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.retention.hold(item.id, !item.retentionHold, reason);
      setReason("");
      onChanged();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={styles.card} style={{ padding: 18, boxShadow: "none", border: "1px solid var(--line)" }}>
      <div className={styles.cardHead}>
        <div>
          <h3 className={styles.cardTitle}><Link href={`/admin/patients/view?id=${item.id}`}>{item.name}</Link> <span className={styles.small}>· {item.crNo}</span></h3>
          <p className={styles.cardNote}>{item.branchName ?? "No branch"} · Last visit {formatDay(item.lastVisit)} · Review due {formatDay(item.retentionDueOn)}</p>
        </div>
        <span className={`${styles.chip} ${item.retentionHold ? styles.chipOff : styles.chipDraft}`}>{item.retentionHold ? "Legal hold" : "Review required"}</span>
      </div>
      {item.retentionHold ? <p className={styles.small}>Hold reason: {item.retentionHoldReason || "Not recorded"}</p> : null}
      <ErrorNotice error={error} />
      <div className={styles.fields}>
        <Field label={item.retentionHold ? "Reason for releasing hold" : "Reason for legal hold"} htmlFor={`retention-reason-${item.id}`} hint="Record the legal or operational basis; don't include patient identifiers.">
          <input id={`retention-reason-${item.id}`} className={styles.input} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </div>
      <div className={styles.actions} style={{ marginTop: 10 }}>
        <button type="button" className={item.retentionHold ? `${styles.btn} ${styles.btnSecondary}` : `${styles.btn} ${styles.btnDanger}`} disabled={busy || reason.trim().length < 5} onClick={changeHold}>
          {busy ? "Saving…" : item.retentionHold ? "Release legal hold" : "Place legal hold"}
        </button>
      </div>
    </article>
  );
}
