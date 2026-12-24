"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, type Appointment, type AppointmentStatus } from "@/lib/staffApi";
import { formatDateTime } from "../format";
import { useStaff } from "../StaffApp";
import { BranchSelect, ErrorNotice, Field, Loading, Pager, useBranches, useDebounced, useLoad } from "../ui";
import styles from "../admin.module.css";

const PAGE_SIZE = 25;
const indiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T12:00:00+05:30`);
  value.setUTCDate(value.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(value);
};
const defaultLocalDateTime = () => {
  const value = new Date(Date.now() + 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(value);
  return parts.replace(" ", "T");
};
const toIndiaIso = (value: string) => new Date(`${value}:00+05:30`).toISOString();

export function AppointmentsPage() {
  const { user } = useStaff();
  const branches = useBranches();
  const [query, setQuery] = useState("");
  const [branchId, setBranchId] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState(indiaToday());
  const [to, setTo] = useState(addDays(indiaToday(), 60));
  const [page, setPage] = useState(1);
  const search = useDebounced(query.trim());
  const list = useLoad(
    () =>
      api.appointments.list({
        q: search || undefined,
        branchId: branchId || undefined,
        status: status ? (status as AppointmentStatus) : undefined,
        from: from || undefined,
        to: to || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    [search, branchId, status, from, to, page],
  );

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Appointments</h1>
          <p className={styles.subtitle}>Schedule visits and record their outcome. Reminders are handled by staff.</p>
        </div>
      </header>

      <AppointmentForm isAdmin={user.role === "admin"} userBranchId={user.branchId} branches={branches.data} onAdded={list.reload} />

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>Appointment list</h2>
        <div role="search" className={styles.filters}>
          <div className={`${styles.field} ${styles.filterGrow}`}>
            <label htmlFor="appointment-search" className={styles.label}>Search patient</label>
            <input id="appointment-search" type="search" className={styles.input} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Name or C.R. No." />
          </div>
          {user.role === "admin" ? (
            <div className={styles.field} style={{ flex: "0 1 220px" }}>
              <label htmlFor="appointment-branch" className={styles.label}>Branch</label>
              <BranchSelect id="appointment-branch" value={branchId} onChange={(value) => { setBranchId(value); setPage(1); }} branches={branches.data} allLabel="All branches" />
            </div>
          ) : null}
          <div className={styles.field} style={{ flex: "0 1 170px" }}>
            <label htmlFor="appointment-status" className={styles.label}>Status</label>
            <select id="appointment-status" className={styles.input} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="no_show">No-show</option>
            </select>
          </div>
          <div className={styles.field} style={{ flex: "0 1 155px" }}>
            <label htmlFor="appointment-from" className={styles.label}>From</label>
            <input id="appointment-from" type="date" className={styles.input} value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} />
          </div>
          <div className={styles.field} style={{ flex: "0 1 155px" }}>
            <label htmlFor="appointment-to" className={styles.label}>To</label>
            <input id="appointment-to" type="date" className={styles.input} value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} />
          </div>
        </div>
        <ErrorNotice error={list.error} />
        {!list.data ? <Loading /> : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table} style={{ minWidth: 920 }}>
                <thead>
                  <tr>
                    <th scope="col">Date and time</th>
                    <th scope="col">Patient</th>
                    <th scope="col">Branch</th>
                    <th scope="col">Assigned to</th>
                    <th scope="col">Duration</th>
                    <th scope="col">Status</th>
                    <th scope="col">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.length === 0 ? (
                    <tr><td colSpan={7} className={styles.empty}>No appointments match these filters.</td></tr>
                  ) : list.data.items.map((appointment) => (
                    <AppointmentRow key={appointment.id} appointment={appointment} onChanged={list.reload} />
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} noun="appointments" />
          </>
        )}
      </section>
    </>
  );
}

function AppointmentForm({
  isAdmin,
  userBranchId,
  branches,
  onAdded,
}: {
  isAdmin: boolean;
  userBranchId: string | null;
  branches: ReturnType<typeof useBranches>["data"];
  onAdded: () => void;
}) {
  const [branchId, setBranchId] = useState(userBranchId ?? "");
  const [patientQuery, setPatientQuery] = useState("");
  const [patientId, setPatientId] = useState("");
  const [startsAt, setStartsAt] = useState(defaultLocalDateTime());
  const [assignedTo, setAssignedTo] = useState("");
  const [duration, setDuration] = useState(45);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const search = useDebounced(patientQuery.trim());
  const selectedBranchId = branchId || userBranchId || branches?.find((branch) => branch.active)?.id || "";
  const patients = useLoad(
    () => api.patients.list({ q: search || undefined, branchId: selectedBranchId || undefined, pageSize: 100 }),
    [search, selectedBranchId],
  );
  const searchSettled = search === patientQuery.trim();
  const patientMatches = searchSettled ? patients.data?.items ?? [] : [];
  const normalizedQuery = patientQuery.trim().toLocaleLowerCase();
  const exactMatches = normalizedQuery
    ? patientMatches.filter(
        (patient) =>
          patient.name.toLocaleLowerCase() === normalizedQuery || patient.crNo.toLocaleLowerCase() === normalizedQuery,
      )
    : [];
  const selectedPatient =
    patientMatches.find((patient) => patient.id === patientId) ??
    (!patientId && exactMatches.length === 1
      ? exactMatches[0]
      : !patientId && patients.data?.total === 1
        ? patientMatches[0] ?? null
        : null);
  const assignees = useLoad(
    () => selectedBranchId ? api.appointments.assignees(selectedBranchId) : Promise.resolve({ items: [] }),
    [selectedBranchId],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedPatient) {
      setError(new Error("Search for a patient and choose a matching name and C.R. No. before scheduling."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.appointments.create({
        patientId: selectedPatient.id,
        branchId: selectedBranchId || undefined,
        assignedTo: assignedTo || null,
        startsAt: toIndiaIso(startsAt),
        durationMinutes: duration,
        notes,
      });
      setPatientId("");
      setPatientQuery("");
      setAssignedTo("");
      setNotes("");
      onAdded();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>Schedule an appointment</h2>
      <ErrorNotice error={error} title="Appointment not saved." />
      <form className={styles.form} onSubmit={submit}>
        <div className={styles.fields}>
          {isAdmin ? (
            <Field label="Branch" htmlFor="new-appointment-branch" required>
              <BranchSelect id="new-appointment-branch" value={selectedBranchId} onChange={(value) => { setBranchId(value); setPatientId(""); setAssignedTo(""); }} branches={branches} required />
            </Field>
          ) : null}
          <Field label="Find patient by name or C.R. No." htmlFor="new-appointment-search" hint="A unique match fills both fields automatically; choose from the results if several patients match." required>
            <input
              id="new-appointment-search"
              className={styles.input}
              value={patientQuery}
              onChange={(event) => { setPatientQuery(event.target.value); setPatientId(""); }}
              placeholder="Type a patient name or C.R. No."
              autoComplete="off"
              required={!selectedPatient}
            />
          </Field>
          {patientQuery.trim() && !selectedPatient ? (
            <div className={styles.field} role="group" aria-label="Matching patients">
              <span className={styles.label}>Matching patients</span>
              {patientMatches.length ? (
                <div className={styles.stack} style={{ gap: 6 }}>
                  {patientMatches.map((patient) => (
                    <button
                      key={patient.id}
                      type="button"
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      style={{ justifyContent: "flex-start", textAlign: "left" }}
                      onClick={() => { setPatientId(patient.id); setPatientQuery(patient.name); }}
                    >
                      {patient.name} · {patient.crNo}
                    </button>
                  ))}
                </div>
              ) : patients.loading || !searchSettled ? (
                <Loading what="Searching patients…" />
              ) : (
                <span className={styles.small}>No matching patients at this branch.</span>
              )}
            </div>
          ) : null}
          <Field label="Patient name" htmlFor="new-appointment-patient-name">
            <input id="new-appointment-patient-name" className={styles.input} value={selectedPatient?.name ?? ""} readOnly />
          </Field>
          <Field label="C.R. No." htmlFor="new-appointment-patient-cr">
            <input id="new-appointment-patient-cr" className={styles.input} value={selectedPatient?.crNo ?? ""} readOnly />
          </Field>
          <Field label="Date and time (India)" htmlFor="new-appointment-time" required>
            <input id="new-appointment-time" type="datetime-local" className={styles.input} value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
          </Field>
          <Field label="Assigned staff member" htmlFor="new-appointment-assignee" optional>
            <select id="new-appointment-assignee" className={styles.input} value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)}>
              <option value="">Not assigned</option>
              {(assignees.data?.items ?? []).map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
            </select>
          </Field>
          <Field label="Duration" htmlFor="new-appointment-duration">
            <select id="new-appointment-duration" className={styles.input} value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
              {[15, 30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
            </select>
          </Field>
        </div>
        <ErrorNotice error={patients.error} />
        <ErrorNotice error={assignees.error} />
        <Field label="Notes" htmlFor="new-appointment-notes" optional hint="Only include details needed to coordinate this visit.">
          <textarea id="new-appointment-notes" className={styles.input} rows={2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <div className={styles.actions}>
          <button type="submit" className={styles.btn} disabled={busy || !selectedPatient || !startsAt || !selectedBranchId}>{busy ? "Saving…" : "Schedule appointment"}</button>
        </div>
      </form>
    </section>
  );
}

function AppointmentRow({ appointment, onChanged }: { appointment: Appointment; onChanged: () => void }) {
  const [status, setStatus] = useState<AppointmentStatus>(appointment.status);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const saveStatus = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.appointments.update(appointment.id, { status });
      onChanged();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <tr>
        <td className={styles.nowrap}>{formatDateTime(appointment.startsAt)}</td>
        <th scope="row">
          <span className={styles.stack}>
            <Link href={`/admin/patients/view?id=${appointment.patientId}`} className={styles.strong}>{appointment.patientName}</Link>
            <span className={styles.small}>{appointment.patientCrNo}</span>
          </span>
        </th>
        <td>{appointment.branchName}</td>
        <td>{appointment.assignedName ?? <span className={styles.muted}>Unassigned</span>}</td>
        <td>{appointment.durationMinutes} min</td>
        <td>
          <span className={styles.stack} style={{ alignItems: "flex-start" }}>
            <select aria-label={`Status for ${appointment.patientName}`} className={styles.input} style={{ minWidth: 135 }} value={status} onChange={(event) => setStatus(event.target.value as AppointmentStatus)}>
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="no_show">No-show</option>
            </select>
            {status !== appointment.status ? <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} disabled={busy} onClick={saveStatus}>{busy ? "Saving…" : "Save status"}</button> : null}
          </span>
        </td>
        <td style={{ whiteSpace: "pre-line", maxWidth: 220 }}>{appointment.notes || "—"}</td>
      </tr>
      {error ? <tr><td colSpan={7} style={{ borderTop: 0, paddingTop: 0 }}><ErrorNotice error={error} /></td></tr> : null}
    </>
  );
}
