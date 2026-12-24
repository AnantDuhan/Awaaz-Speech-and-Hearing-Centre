"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, type ReportListItem, type ReportStatus } from "@/lib/staffApi";
import { formatDay, ptaText } from "../format";
import { Icon } from "../icons";
import { useStaff } from "../StaffApp";
import { BranchSelect, ErrorNotice, Loading, Pager, StatusChip, useBranches, useDebounced, useLoad } from "../ui";
import styles from "../admin.module.css";

const PAGE_SIZE = 20;
const STATUSES: { value: "" | ReportStatus; label: string }[] = [
  { value: "", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "final", label: "Final" },
];

export function ReportsPage() {
  const { user } = useStaff();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | ReportStatus>(() => {
    const value = params.get("status");
    return value === "draft" || value === "final" ? value : "";
  });
  const [branchId, setBranchId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q.trim());
  const branches = useBranches();
  const list = useLoad(
    () =>
      api.reports.list({
        q: search || undefined,
        status: status || undefined,
        branchId: branchId || undefined,
        from: from || undefined,
        to: to || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    [search, status, branchId, from, to, page],
  );
  const filter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Reports</h1>
          <p className={styles.subtitle}>Newest test date first</p>
        </div>
        <Link href="/admin/reports/new" className={styles.btn}>
          <Icon name="plus" size={18} />
          New report
        </Link>
      </header>

      <div role="search" className={styles.form} style={{ gap: 12 }}>
        <div className={styles.filters}>
          <div className={`${styles.field} ${styles.filterGrow}`}>
            <label htmlFor="q" className={styles.label}>
              Search
            </label>
            <input
              id="q"
              type="search"
              className={styles.input}
              placeholder="Report number or patient's name"
              value={q}
              onChange={(event) => filter(setQ)(event.target.value)}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.label} id="status-label">
              Status
            </span>
            <div className={styles.pills} role="group" aria-labelledby="status-label">
              {STATUSES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={styles.pill}
                  aria-pressed={status === option.value}
                  onClick={() => filter(setStatus)(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className={styles.filters}>
          {user.role === "admin" ? (
            <div className={styles.field} style={{ flex: "0 1 220px" }}>
              <label htmlFor="branch" className={styles.label}>
                Branch
              </label>
              <BranchSelect id="branch" value={branchId} onChange={filter(setBranchId)} branches={branches.data} allLabel="All branches" />
            </div>
          ) : null}
          <div className={styles.field}>
            <label htmlFor="from" className={styles.label}>
              Tested from
            </label>
            <input id="from" type="date" className={styles.input} value={from} onChange={(event) => filter(setFrom)(event.target.value)} />
          </div>
          <div className={styles.field}>
            <label htmlFor="to" className={styles.label}>
              to
            </label>
            <input id="to" type="date" className={styles.input} value={to} onChange={(event) => filter(setTo)(event.target.value)} />
          </div>
        </div>
      </div>

      <ErrorNotice error={list.error} />
      {!list.data ? (
        <Loading />
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table} style={{ minWidth: 920 }}>
              <thead>
                <tr>
                  <th scope="col">Report</th>
                  <th scope="col">Patient</th>
                  <th scope="col">Test date</th>
                  <th scope="col">Right ear</th>
                  <th scope="col">Left ear</th>
                  <th scope="col">Branch</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className={styles.empty}>
                      No reports match.
                    </td>
                  </tr>
                ) : (
                  list.data.items.map((report) => (
                    <ReportRow
                      key={report.id}
                      report={report}
                      onDeleted={() => {
                        if (page > 1 && list.data?.items.length === 1) setPage(page - 1);
                        else list.reload();
                      }}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} noun="reports" />
        </>
      )}
    </>
  );
}

function ReportRow({
  report,
  onDeleted,
}: {
  report: ReportListItem;
  onDeleted: () => void;
}) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.reports.removeDraft(report.id);
      setConfirmingDelete(false);
      onDeleted();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <tr>
        <td className={styles.nowrap}>
          <Link
            href={report.status === "draft" ? `/admin/reports/edit?id=${report.id}` : `/admin/reports/view?id=${report.id}`}
            className={styles.strong}
          >
            {report.reportNo}
          </Link>
        </td>
        <td>
          <Link href={`/admin/patients/view?id=${report.patientId}`} style={{ fontWeight: 700, color: "var(--ink)" }}>
            {report.patientName}
          </Link>
        </td>
        <td className={styles.nowrap}>{formatDay(report.testDate)}</td>
        <td>
          <span className={styles.stack}>
            <strong>{report.ptaRight === null ? "Not complete" : ptaText(report.ptaRight)}</strong>
            {report.degreeRight ? <span className={styles.small}>{report.degreeRight.replace(/ Hearing Loss$/, "")}</span> : null}
          </span>
        </td>
        <td>
          <span className={styles.stack}>
            <strong>{report.ptaLeft === null ? "Not complete" : ptaText(report.ptaLeft)}</strong>
            {report.degreeLeft ? <span className={styles.small}>{report.degreeLeft.replace(/ Hearing Loss$/, "")}</span> : null}
          </span>
        </td>
        <td>{report.branchName ?? "—"}</td>
        <td>
          <span className={styles.stack} style={{ gap: 4 }}>
            <StatusChip status={report.status} />
            {report.currentVersion > 1 ? <span className={styles.small}>v{report.currentVersion}</span> : null}
          </span>
        </td>
        <td>
          {report.status === "draft" ? (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnDanger} ${styles.btnSmall}`}
              aria-label={`Delete draft ${report.reportNo}`}
              aria-expanded={confirmingDelete}
              title={`Delete draft ${report.reportNo}`}
              disabled={busy}
              onClick={() => {
                setError(null);
                setConfirmingDelete(true);
              }}
            >
              <Icon name="trash" size={18} />
            </button>
          ) : null}
        </td>
      </tr>
      {confirmingDelete ? (
        <tr>
          <td colSpan={8} style={{ borderTop: 0, paddingTop: 0 }}>
            <div id={`delete-${report.id}`} className={`${styles.notice} ${styles.noticeError}`}>
              <p>
                <strong>Delete draft {report.reportNo}?</strong> This can&apos;t be undone. The audit log will record the deletion.
              </p>
              <ErrorNotice error={error} title="The report wasn't deleted." />
              <div className={styles.actions}>
                <button type="button" className={`${styles.btn} ${styles.btnDangerSolid} ${styles.btnSmall}`} disabled={busy} onClick={remove}>
                  {busy ? "Deleting…" : "Delete draft"}
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                  disabled={busy}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Keep report
                </button>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
