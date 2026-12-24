"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { saveFile } from "@/components/report/reportFiles";
import { formatDb } from "@/lib/audiometry";
import { api, type Patient, type PatientReport } from "@/lib/staffApi";
import { formatDateTime, formatDay, initials, printedDegree, ptaText, sexAndAge } from "../format";
import { Icon } from "../icons";
import { useStaff } from "../StaffApp";
import { BackLink, ErrorNotice, Loading, StatusChip, useBranches, useLoad } from "../ui";
import styles from "../admin.module.css";

export function PatientPage() {
  const id = useSearchParams().get("id") ?? "";
  const loaded = useLoad(() => api.patients.get(id), [id]);
  const branches = useBranches();

  if (!id) return <ErrorNotice error={new Error("No patient was chosen.")} />;
  if (!loaded.data) return loaded.error ? <ErrorNotice error={loaded.error} /> : <Loading />;
  const { patient, reports } = loaded.data;
  const branch = branches.data?.find((b) => b.id === patient.homeBranchId);

  return (
    <>
      <BackLink href="/admin/patients">Patients</BackLink>
      <header className={styles.pageHead} style={{ marginTop: -8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 0 }}>
          <span className={`${styles.avatar} ${styles.avatarLarge}`} aria-hidden="true">
            {initials(patient.name)}
          </span>
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{patient.name}</h1>
            <div className={styles.meta}>
              <span className={styles.chip}>{sexAndAge(patient.sex, patient.dateOfBirth)}</span>
              {patient.crNo ? <span className={styles.chip}>{patient.crNo}</span> : null}
              {branch ? <span className={styles.chip}>{branch.name}</span> : null}
            </div>
          </div>
        </div>
        <div className={styles.actions}>
          <Link href={`/admin/patients/edit?id=${patient.id}`} className={`${styles.btn} ${styles.btnSecondary}`}>
            Edit details
          </Link>
          <Link href={`/admin/reports/new?patient=${patient.id}`} className={styles.btn}>
            <Icon name="plus" size={18} />
            New report
          </Link>
        </div>
      </header>

      <div className={styles.columns}>
        <div className={styles.side}>
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Details</h2>
            <dl className={styles.details}>
              <div>
                <dt>Mobile</dt>
                <dd>{patient.mobile ? <a href={`tel:${patient.mobile.replace(/[^\d+]/g, "")}`}>{patient.mobile}</a> : "—"}</dd>
              </div>
              <div>
                <dt>Date of birth</dt>
                <dd>{patient.dateOfBirth ? formatDay(patient.dateOfBirth) : "—"}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>{patient.address || "—"}</dd>
              </div>
              {patient.notes ? (
                <div>
                  <dt>Notes</dt>
                  <dd style={{ whiteSpace: "pre-line" }}>{patient.notes}</dd>
                </div>
              ) : null}
              <div>
                <dt>Registered</dt>
                <dd>{formatDay(patient.createdAt.slice(0, 10))}</dd>
              </div>
            </dl>
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Consent</h2>
            <p>
              Given by{" "}
              <strong>
                {patient.consentBy === "guardian"
                  ? `${patient.guardianName}${patient.guardianRelation ? ` (${patient.guardianRelation.toLowerCase()})` : ""}`
                  : "the patient"}
              </strong>{" "}
              on {formatDateTime(patient.consentAt)}, for privacy notice {patient.noticeVersion}.
            </p>
            {patient.consentBy === "guardian" ? (
              <p className={styles.cardNote}>When they turn 18, ask them to agree for themselves, and change it under Edit details.</p>
            ) : null}
          </section>

          <DataRequests patient={patient} />
        </div>

        <div className={styles.wide}>
          <HearingTrend reports={reports} />
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Reports</h2>
            {reports.length === 0 ? (
              <p className={styles.cardNote}>No reports yet.</p>
            ) : (
              <div className={styles.tablePlain}>
                <table className={styles.table} style={{ minWidth: 470 }}>
                  <thead>
                    <tr>
                      <th scope="col">Report</th>
                      <th scope="col">Test date</th>
                      <th scope="col">Right ear</th>
                      <th scope="col">Left ear</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((report) => (
                      <tr key={report.id}>
                        <td>
                          <span className={styles.stack} style={{ gap: 4 }}>
                            <Link
                              href={report.status === "draft" ? `/admin/reports/edit?id=${report.id}` : `/admin/reports/view?id=${report.id}`}
                              className={styles.nowrap}
                              style={{ fontWeight: 800 }}
                            >
                              {report.reportNo}
                            </Link>
                            <span className={styles.meta}>
                              <StatusChip status={report.status} />
                              {report.currentVersion > 1 ? <span className={styles.small}>amended, v{report.currentVersion}</span> : null}
                            </span>
                          </span>
                        </td>
                        <td className={styles.nowrap}>{formatDay(report.testDate)}</td>
                        <EarCell pta={report.ptaRight} band={report.bandRight} type={report.typeRight} />
                        <EarCell pta={report.ptaLeft} band={report.bandLeft} type={report.typeLeft} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function EarCell({ pta, band, type }: { pta: number | null; band: string | null; type: string }) {
  const degree = printedDegree(band, type);
  return (
    <td>
      <span className={styles.stack}>
        <strong>{ptaText(pta)}</strong>
        {degree ? <span className={styles.small}>{degree.replace(/ Hearing Loss$/, "")}</span> : null}
      </span>
    </td>
  );
}

/** PTA per ear over the patient's final reports, drawn audiogram-style (0 dB at the top). */
function HearingTrend({ reports }: { reports: PatientReport[] }) {
  // The API lists newest first (by test date, then when made); oldest first here.
  const points = [...reports].reverse().filter((r) => r.status === "final" && (r.ptaRight !== null || r.ptaLeft !== null));
  if (points.length < 2) {
    return (
      <section className={styles.card}>
        <h2 className={styles.cardTitle}>Hearing over time</h2>
        <p className={styles.cardNote}>A chart of the PTA for each ear appears here once there are two final reports.</p>
      </section>
    );
  }

  const values = points.flatMap((p) => [p.ptaRight, p.ptaLeft]).filter((v): v is number => v !== null);
  const top = Math.min(0, Math.floor(Math.min(...values) / 10) * 10);
  const bottom = Math.max(60, Math.ceil(Math.max(...values) / 10) * 10 + 10);
  const [x0, x1, y0, y1] = [60, 520, 20, 230];
  const x = (i: number) => (points.length === 1 ? (x0 + x1) / 2 : x0 + 30 + (i * (x1 - x0 - 60)) / (points.length - 1));
  const y = (v: number) => y0 + ((v - top) / (bottom - top)) * (y1 - y0);
  const bands = [
    { label: "Normal", max: 15, fill: "#edf8f2" },
    { label: "Minimal", max: 25, fill: "#f6f8fd" },
    { label: "Mild", max: 40, fill: "#eef2fa" },
    { label: "Moderate", max: 55, fill: "#e5ebf7" },
    { label: "Mod. severe", max: 70, fill: "#dce4f4" },
    { label: "Severe", max: 90, fill: "#d3dcf0" },
    { label: "Profound", max: 200, fill: "#c9d3ec" },
  ];
  const shaded: ((typeof bands)[number] & { from: number; to: number })[] = [];
  for (let i = 0, lower = -20; i < bands.length; lower = bands[i].max, i++) {
    const from = Math.max(lower, top);
    const to = Math.min(bands[i].max, bottom);
    if (to > from) shaded.push({ ...bands[i], from, to });
  }
  const line = (key: "ptaRight" | "ptaLeft") =>
    points
      .map((p, i) => (p[key] === null ? null : `${x(i)},${y(p[key] as number)}`))
      .filter(Boolean)
      .join(" ");
  const last = points[points.length - 1];
  const first = points[0];
  const summary = (key: "ptaRight" | "ptaLeft") =>
    first[key] !== null && last[key] !== null ? `${formatDb(first[key] as number)} → ${formatDb(last[key] as number)} dB HL` : "—";

  return (
    <section className={styles.card}>
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>Hearing over time</h2>
        <span className={styles.cardNote}>PTA at 500, 1000 and 2000 Hz, final reports</span>
      </div>
      <div className={styles.meta} style={{ gap: "8px 24px", color: "var(--ink)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="6" fill="#fff" stroke="#c81e1e" strokeWidth="2.5" />
          </svg>
          <strong>Right ear</strong> {summary("ptaRight")}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M4 4l10 10M14 4L4 14" stroke="#1d4ed8" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <strong>Left ear</strong> {summary("ptaLeft")}
        </span>
      </div>
      <svg
        viewBox="0 0 640 262"
        className={styles.trend}
        role="img"
        aria-label={`PTA by visit. Right ear: ${points.map((p) => (p.ptaRight === null ? "none" : formatDb(p.ptaRight))).join(", ")}. Left ear: ${points
          .map((p) => (p.ptaLeft === null ? "none" : formatDb(p.ptaLeft)))
          .join(", ")} dB HL.`}
      >
        {shaded.map((band) => (
          <g key={band.label}>
            <rect x={x0} y={y(band.from)} width={x1 - x0} height={y(band.to) - y(band.from)} fill={band.fill} />
            {y(band.to) - y(band.from) >= 14 ? (
              <text x={x1 + 8} y={(y(band.from) + y(band.to)) / 2 + 4} fontSize="12" fontWeight="700" fill="#4b4864">
                {band.label}
              </text>
            ) : null}
          </g>
        ))}
        {Array.from({ length: (bottom - top) / 20 + 1 }, (_, i) => top + i * 20).map((v) => (
          <text key={v} x={x0 - 8} y={y(v) + 4} fontSize="12" fontWeight="700" fill="#4b4864" textAnchor="end">
            {v}
          </text>
        ))}
        {points.map((p, i) => (
          <text key={p.id} x={x(i)} y={254} fontSize="12" fontWeight="700" fill="#4b4864" textAnchor="middle">
            {formatDay(p.testDate).replace(/ \d{4}$/, "")}
          </text>
        ))}
        <polyline points={line("ptaRight")} fill="none" stroke="#c81e1e" strokeWidth="3" strokeLinejoin="round" />
        <polyline points={line("ptaLeft")} fill="none" stroke="#1d4ed8" strokeWidth="3" strokeLinejoin="round" />
        {points.map((p, i) =>
          p.ptaRight === null ? null : <circle key={`r${p.id}`} cx={x(i)} cy={y(p.ptaRight)} r="7" fill="#fff" stroke="#c81e1e" strokeWidth="3" />,
        )}
        {points.map((p, i) =>
          p.ptaLeft === null ? null : (
            <path
              key={`l${p.id}`}
              d={`M${x(i) - 6} ${y(p.ptaLeft) - 6}l12 12M${x(i) + 6} ${y(p.ptaLeft) - 6}l-12 12`}
              stroke="#1d4ed8"
              strokeWidth="3"
              strokeLinecap="round"
            />
          ),
        )}
      </svg>
    </section>
  );
}

/** Admin only: a patient's right to see, and to have erased, what the clinic holds. */
function DataRequests({ patient }: { patient: Patient }) {
  const { user } = useStaff();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (user.role !== "admin") return null;

  const download = async () => {
    setError(null);
    try {
      const data = await api.patients.exportAll(patient.id);
      saveFile(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), `patient-${patient.id}.json`);
    } catch (problem) {
      setError(problem);
    }
  };

  const erase = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.patients.erase(patient.id, reason);
      router.replace("/admin/patients");
    } catch (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  return (
    <section className={`${styles.card} ${styles.dangerZone}`}>
      <h2 className={styles.cardTitle}>Patient&apos;s data requests</h2>
      <p className={styles.cardNote}>Admins only. Each one is recorded in the audit log.</p>
      <ErrorNotice error={error} />
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={download}>
        <Icon name="download" size={18} />
        Download everything we hold
      </button>
      {confirming ? (
        <div className={styles.form} style={{ gap: 10 }}>
          <label htmlFor="erase-reason" className={styles.label}>
            Why is this patient being erased?
          </label>
          <textarea
            id="erase-reason"
            className={styles.input}
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Withdrew consent"
          />
          <span className={styles.hint}>Kept in the audit log for at least a year, so don&apos;t write their name here.</span>
          <div className={styles.actions}>
            <button type="button" className={`${styles.btn} ${styles.btnDangerSolid}`} disabled={busy || reason.trim().length < 5} onClick={erase}>
              {busy ? "Erasing…" : "Erase for good"}
            </button>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={() => setConfirming(true)}>
          Erase patient and all reports
        </button>
      )}
      <p className={styles.small}>Erasing can&apos;t be undone.</p>
    </section>
  );
}
