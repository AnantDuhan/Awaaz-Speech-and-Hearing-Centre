"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/staffApi";
import { formatDateTime } from "../format";
import { useStaff } from "../StaffApp";
import { BranchSelect, ErrorNotice, Loading, useBranches, useLoad } from "../ui";
import styles from "../admin.module.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BAND_COLORS = ["#cfe0f8", "#a9c8f3", "#7eabea", "#4f86dc", "#2c62c4", "#1b3f91", "#0b1b3a"];
const shortBand = (band: string) => band.replace(/ Hearing (Loss|Level)$/, "").replace(/^Normal$/, "Normal Hearing Level");

function greeting() {
  const hour = Number(new Date().toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export function DashboardPage() {
  const { user } = useStaff();
  const [branchId, setBranchId] = useState("");
  const branches = useBranches();
  const stats = useLoad(() => api.stats.overview(branchId || undefined), [branchId]);
  const drafts = useLoad(() => api.reports.list({ status: "draft", branchId: branchId || undefined, pageSize: 6 }), [branchId]);

  const s = stats.data;
  const monthMax = Math.max(1, ...(s?.monthly.map((m) => m.reports) ?? [1]));
  const branchMax = Math.max(1, ...(s?.byBranch.map((b) => b.reports) ?? [1]));
  const bandMax = Math.max(1, ...(s?.degreeBandsLast90Days.map((b) => b.ears) ?? [1]));
  const ears = s?.degreeBandsLast90Days.reduce((sum, b) => sum + b.ears, 0) ?? 0;
  const change = s ? s.reportsThisMonth - s.reportsLastMonth : 0;
  const todayText = s
    ? new Date(`${s.today}T12:00:00+05:30`).toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "";

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>
            {greeting()}, {user.name.split(" ")[0]}
          </h1>
          <p className={styles.subtitle}>{todayText || " "}</p>
        </div>
        <div className={styles.actions} style={{ alignItems: "flex-end" }}>
          {user.role === "admin" ? (
            <div className={styles.field} style={{ minWidth: 200 }}>
              <label htmlFor="branch" className={styles.label}>
                Branch
              </label>
              <BranchSelect id="branch" value={branchId} onChange={setBranchId} branches={branches.data} allLabel="All branches" />
            </div>
          ) : null}
          <Link href="/admin/patients/new" className={`${styles.btn} ${styles.btnSecondary}`}>
            Register patient
          </Link>
        </div>
      </header>

      <ErrorNotice error={stats.error} />
      {!s ? (
        <Loading />
      ) : (
        <>
          <section aria-label="At a glance" className={styles.kpis}>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Patients on record</span>
              <span className={styles.kpiValue}>{s.patients.toLocaleString("en-IN")}</span>
              <span className={styles.small}>{branchId ? "Registered at this branch" : "Across all branches"}</span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Reports this month</span>
              <span className={styles.kpiValue}>{s.reportsThisMonth}</span>
              <span className={styles.small}>
                {s.reportsLastMonth} last month
                {change !== 0 ? ` · ${change > 0 ? "up" : "down"} ${Math.abs(change)}` : ""}
              </span>
            </div>
            <div className={`${styles.kpi} ${styles.kpiDrafts}`}>
              <span className={styles.kpiLabel} style={{ color: "#5c4a00" }}>
                Drafts to finish
              </span>
              <span className={styles.kpiValue}>{s.openDrafts}</span>
              <Link href="/admin/reports?status=draft" className={styles.small} style={{ color: "var(--navy)", fontWeight: 800 }}>
                Review drafts
              </Link>
            </div>
          </section>

          <section className={styles.grid}>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>Reports per month</h2>
              <div
                className={styles.monthBars}
                role="img"
                aria-label={`Reports per month: ${s.monthly.map((m) => `${MONTHS[Number(m.month.slice(5)) - 1]} ${m.reports}`).join(", ")}`}
              >
                {s.monthly.map((m, index) => (
                  <div key={m.month} className={`${styles.monthBar} ${index === s.monthly.length - 1 ? styles.monthBarCurrent : ""}`}>
                    <span>{m.reports}</span>
                    <span style={{ height: `${Math.round((m.reports / monthMax) * 160)}px` }} />
                  </div>
                ))}
              </div>
              <div className={styles.monthLabels} aria-hidden="true">
                {s.monthly.map((m) => (
                  <span key={m.month}>{MONTHS[Number(m.month.slice(5)) - 1]}</span>
                ))}
              </div>
            </div>

            <div className={styles.card}>
              <h2 className={styles.cardTitle}>This month by branch</h2>
              <div className={styles.barRows}>
                {s.byBranch.map((b) => (
                  <div key={b.branchId} className={styles.barRow}>
                    <span>{b.branchName}</span>
                    <span className={styles.barTrack}>
                      {b.reports > 0 ? (
                        <span className={styles.barFill} style={{ display: "block", width: `${(b.reports / branchMax) * 100}%` }} />
                      ) : null}
                    </span>
                    <span className={styles.barCount}>{b.reports}</span>
                  </div>
                ))}
              </div>
              <p className={styles.cardNote}>Counted by test date. Drafts are included.</p>
            </div>
          </section>

          <section className={styles.grid}>
            <div className={styles.card}>
              <div className={styles.titleBlock} style={{ gap: 2 }}>
                <h2 className={styles.cardTitle}>Degree of hearing loss</h2>
                <p className={styles.cardNote}>Last 90 days, final reports, each ear counted once ({ears} ears)</p>
              </div>
              <div className={styles.barRows}>
                {s.degreeBandsLast90Days.map((b, index) => (
                  <div key={b.band} className={styles.barRow}>
                    <span>{shortBand(b.band)}</span>
                    <span className={styles.barTrack} style={{ background: "none" }}>
                      {b.ears > 0 ? (
                        <span className={styles.barFill} style={{ display: "block", width: `${(b.ears / bandMax) * 100}%`, background: BAND_COLORS[index] }} />
                      ) : null}
                    </span>
                    <span className={styles.barCount}>{b.ears}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.card}>
              <div className={styles.cardHead}>
                <h2 className={styles.cardTitle}>Drafts to finish</h2>
                <Link href="/admin/reports?status=draft" className={styles.small} style={{ fontWeight: 800 }}>
                  All drafts
                </Link>
              </div>
              <ErrorNotice error={drafts.error} />
              {drafts.data && drafts.data.items.length === 0 ? (
                <p className={styles.cardNote}>No drafts waiting. Every report has been signed off.</p>
              ) : (
                <div className={styles.tablePlain}>
                  <table className={styles.table} style={{ minWidth: 380 }}>
                    <thead>
                      <tr>
                        <th scope="col">Report</th>
                        <th scope="col">Patient</th>
                        <th scope="col">Last saved</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(drafts.data?.items ?? []).map((report) => (
                        <tr key={report.id}>
                          <td className={styles.nowrap}>
                            <Link href={`/admin/reports/edit?id=${report.id}`} style={{ fontWeight: 800 }}>
                              {report.reportNo}
                            </Link>
                          </td>
                          <td>{report.patientName}</td>
                          <td>
                            <span className={styles.stack}>
                              <span>{formatDateTime(report.updatedAt)}</span>
                              {report.createdBy ? <span className={styles.small}>by {report.createdBy}</span> : null}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className={styles.cardNote}>An audiologist signs each one off before the patient is given the report.</p>
            </div>
          </section>
        </>
      )}
    </>
  );
}
