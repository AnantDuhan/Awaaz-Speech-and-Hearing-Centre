"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api, type AuditEntry } from "@/lib/staffApi";
import { formatDay, formatTime } from "../format";
import { AdminOnly } from "./AdminOnly";
import { ErrorNotice, Loading, Pager, useLoad } from "../ui";
import styles from "../admin.module.css";

const PAGE_SIZE = 50;

/** Plain words for each action, and a chip colour. */
const ACTIONS: Record<string, { label: string; tone?: "warn" | "danger" | "ok" | "staff" | "view" }> = {
  "auth.login": { label: "Signed in" },
  "auth.login_failed": { label: "Failed sign-in", tone: "warn" },
  "auth.logout": { label: "Signed out" },
  "auth.password_change": { label: "Changed their password" },
  "user.create": { label: "Created a staff account", tone: "staff" },
  "user.update": { label: "Changed a staff account", tone: "staff" },
  "user.reset_password": { label: "Reset a password", tone: "staff" },
  "branch.create": { label: "Added a branch", tone: "staff" },
  "branch.update": { label: "Changed a branch", tone: "staff" },
  "patient.create": { label: "Registered a patient" },
  "patient.view": { label: "Opened a patient", tone: "view" },
  "patient.update": { label: "Changed a patient's details" },
  "patient.erase": { label: "Erased a patient", tone: "danger" },
  "patient.export": { label: "Downloaded a patient's data", tone: "danger" },
  "report.create": { label: "Started a report" },
  "report.view": { label: "Opened a report", tone: "view" },
  "report.update": { label: "Saved a draft report" },
  "report.delete_draft": { label: "Deleted a draft report", tone: "danger" },
  "report.finalize": { label: "Finalised a report", tone: "ok" },
  "report.amend": { label: "Corrected a final report", tone: "ok" },
};

const FILTERS = [
  { label: "All actions", value: "" },
  { label: "Sign-ins", value: "auth.login" },
  { label: "Failed sign-ins", value: "auth.login_failed" },
  { label: "Opened a patient", value: "patient.view" },
  { label: "Opened a report", value: "report.view" },
  { label: "Finalised a report", value: "report.finalize" },
  { label: "Corrected a report", value: "report.amend" },
  { label: "Downloaded a patient's data", value: "patient.export" },
  { label: "Erased a patient", value: "patient.erase" },
];

export function AuditPage() {
  return (
    <AdminOnly>
      <Audit />
    </AdminOnly>
  );
}

function Audit() {
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const users = useLoad(() => api.users.list().then((r) => r.items), []);
  const log = useLoad(
    () => api.audit.list({ userId: userId || undefined, action: action || undefined, from: from || undefined, to: to || undefined, page, pageSize: PAGE_SIZE }),
    [userId, action, from, to, page],
  );
  const staffName = (id: string | null) => users.data?.find((u) => u.id === id)?.name;
  const filter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  // Group entries under their day, newest first.
  const days: { day: string; entries: AuditEntry[] }[] = [];
  for (const entry of log.data?.items ?? []) {
    const day = new Date(entry.at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    if (days[days.length - 1]?.day !== day) days.push({ day, entries: [] });
    days[days.length - 1].entries.push(entry);
  }

  return (
    <>
      <header className={styles.titleBlock}>
        <h1 className={styles.title}>Audit log</h1>
        <p className={styles.subtitle} style={{ maxWidth: 760 }}>
          Every sign-in, and every time a patient or report is opened, created, changed, finalised, exported or erased. No one
          can change an entry, and entries are kept for at least a year. Patients&apos; names and results are never written here.
        </p>
      </header>

      <div role="search" className={styles.filters}>
        <div className={styles.field} style={{ flex: "0 1 220px" }}>
          <label htmlFor="who" className={styles.label}>
            Staff member
          </label>
          <select id="who" className={styles.input} value={userId} onChange={(e) => filter(setUserId)(e.target.value)}>
            <option value="">Everyone</option>
            {(users.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.field} style={{ flex: "0 1 260px" }}>
          <label htmlFor="what" className={styles.label}>
            Action
          </label>
          <select id="what" className={styles.input} value={action} onChange={(e) => filter(setAction)(e.target.value)}>
            {FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor="from" className={styles.label}>
            From
          </label>
          <input id="from" type="date" className={styles.input} value={from} onChange={(e) => filter(setFrom)(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="to" className={styles.label}>
            To
          </label>
          <input id="to" type="date" className={styles.input} value={to} onChange={(e) => filter(setTo)(e.target.value)} />
        </div>
      </div>

      <ErrorNotice error={log.error} />
      {!log.data ? (
        <Loading />
      ) : days.length === 0 ? (
        <p className={styles.empty}>Nothing recorded for these filters.</p>
      ) : (
        days.map(({ day, entries }) => (
          <section key={day} className={styles.form} style={{ gap: 10 }}>
            <h2 className={styles.cardTitle} style={{ fontSize: 17 }}>
              {formatDay(day)}
            </h2>
            <div className={styles.tableWrap}>
              <table className={styles.table} style={{ minWidth: 820 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "9%" }}>Time</th>
                    <th scope="col" style={{ width: "17%" }}>Staff</th>
                    <th scope="col" style={{ width: "34%" }}>What happened</th>
                    <th scope="col" style={{ width: "26%" }}>Record</th>
                    <th scope="col" style={{ width: "14%" }}>IP address</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <AuditRow key={entry.id} entry={entry} staffName={staffName} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
      {log.data ? <Pager page={page} pageSize={PAGE_SIZE} total={log.data.total} onPage={setPage} noun="entries" /> : null}
    </>
  );
}

const TONE_CLASS = {
  warn: styles.chipDraft,
  danger: styles.chipDanger,
  ok: styles.chipFinal,
  staff: styles.chipFrontdesk,
  view: styles.chipAudiologist,
};
const TONE_ROW = { warn: "#fffaeb", danger: "#fff6f2" } as Record<string, string>;

function AuditRow({ entry, staffName }: { entry: AuditEntry; staffName: (id: string | null) => string | undefined }) {
  const action = ACTIONS[entry.action] ?? { label: entry.action };
  const details = entry.details ?? {};
  const background = action.tone ? TONE_ROW[action.tone] : undefined;
  const cell = background ? { background } : undefined;
  const reportNo = typeof details.reportNo === "string" ? details.reportNo : null;
  const extra =
    entry.action === "auth.login_failed" && typeof details.email === "string"
      ? `Wrong password for ${details.email}`
      : entry.action === "patient.erase" && typeof details.reason === "string"
        ? `Reason: ${details.reason}`
        : entry.action === "report.amend" && typeof details.version === "number"
          ? `Now version ${details.version}`
          : null;

  let record: ReactNode = <span className={styles.muted}>—</span>;
  if (entry.entity === "report" && entry.entityId) {
    record = (
      <Link href={`/admin/reports/view?id=${entry.entityId}`} style={{ fontWeight: 800 }}>
        {reportNo ?? `Report ${entry.entityId.slice(0, 8)}`}
      </Link>
    );
  } else if (entry.entity === "patient" && entry.entityId) {
    const label = `Patient ${entry.entityId.slice(0, 4)}…${entry.entityId.slice(-4)}`;
    record =
      entry.action === "patient.erase" ? (
        <span className={styles.muted}>{label} (erased)</span>
      ) : (
        <Link href={`/admin/patients/view?id=${entry.entityId}`} style={{ fontWeight: 800 }}>
          {label}
        </Link>
      );
  } else if (entry.entity === "user" && entry.entityId && !entry.action.startsWith("auth.")) {
    record = <span>Staff: {staffName(entry.entityId) ?? entry.entityId.slice(0, 8)}</span>;
  } else if (entry.entity === "branch") {
    record = <span>Branch{typeof details.code === "string" ? ` ${details.code}` : ""}</span>;
  }

  return (
    <tr>
      <td style={{ ...cell, fontVariantNumeric: "tabular-nums" }}>{formatTime(entry.at)}</td>
      <td style={cell}>{entry.userName ?? <span className={styles.muted}>Not signed in</span>}</td>
      <td style={cell}>
        <span className={styles.stack} style={{ gap: 4 }}>
          <span className={`${styles.chip} ${action.tone ? TONE_CLASS[action.tone] : ""}`}>{action.label}</span>
          {extra ? <span className={styles.small}>{extra}</span> : null}
        </span>
      </td>
      <td style={cell}>{record}</td>
      <td style={{ ...cell, fontVariantNumeric: "tabular-nums" }} className={styles.muted}>
        {entry.ip ?? "—"}
      </td>
    </tr>
  );
}
