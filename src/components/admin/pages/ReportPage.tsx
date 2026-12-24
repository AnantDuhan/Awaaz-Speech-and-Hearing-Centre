"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { ReportViewerLoader } from "@/components/report/ReportViewerLoader";
import { api } from "@/lib/staffApi";
import { canSignOff, formatDateTime, formatDay, ptaText } from "../format";
import { toToolData } from "../ReportEditor";
import { useStaff } from "../StaffApp";
import { BackLink, ErrorNotice, Loading, StatusChip, useLoad } from "../ui";
import styles from "../admin.module.css";

export function ReportPage() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const wanted = Number(params.get("v")) || 0;
  const { user } = useStaff();
  const loaded = useLoad(async () => {
    const [current, versions] = await Promise.all([api.reports.get(id), api.reports.versions(id)]);
    const shown =
      wanted && wanted !== current.report.currentVersion ? (await api.reports.version(id, wanted)).version : current.version;
    return { ...current, versions: versions.items, shown };
  }, [id, wanted]);
  const data = useMemo(
    () => (loaded.data ? toToolData(loaded.data.shown.data, loaded.data.report.reportNo, loaded.data.report.testDate) : null),
    [loaded.data],
  );

  if (!id) return <ErrorNotice error={new Error("No report was chosen.")} />;
  if (!loaded.data || !data) return loaded.error ? <ErrorNotice error={loaded.error} /> : <Loading />;
  const { report, patient, versions, shown } = loaded.data;
  const isCurrent = shown.version === report.currentVersion;

  return (
    <>
      <BackLink href={`/admin/patients/view?id=${patient.id}`}>{patient.name}</BackLink>
      <header className={styles.pageHead} style={{ marginTop: -8 }}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>{report.reportNo}</h1>
          <div className={styles.meta}>
            <StatusChip status={report.status} />
            {report.currentVersion > 1 ? (
              <span className={styles.chip}>
                Version {shown.version} of {report.currentVersion}
              </span>
            ) : null}
            <span>
              <Link href={`/admin/patients/view?id=${patient.id}`} style={{ fontWeight: 800 }}>
                {patient.name}
              </Link>{" "}
              · tested {formatDay(report.testDate)}
              {report.branchName ? ` at ${report.branchName}` : ""}
            </span>
          </div>
        </div>
        <div className={styles.actions}>
          {report.status === "draft" ? (
            <Link href={`/admin/reports/edit?id=${report.id}`} className={styles.btn}>
              Continue the draft
            </Link>
          ) : canSignOff(user.role) ? (
            <Link href={`/admin/reports/edit?id=${report.id}&amend=1`} className={`${styles.btn} ${styles.btnSecondary}`}>
              Correct this report
            </Link>
          ) : null}
        </div>
      </header>

      {!isCurrent ? (
        <div className={`${styles.notice} ${styles.noticeWarn}`}>
          You&apos;re looking at version {shown.version}, which has been corrected since.{" "}
          <Link href={`/admin/reports/view?id=${report.id}`}>See the current version</Link>
        </div>
      ) : null}

      <div className={styles.columns}>
        <section className={styles.wide} aria-label="The report as printed">
          <ReportViewerLoader data={data} />
        </section>

        <div className={styles.side}>
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Result</h2>
            <dl className={styles.details}>
              <div>
                <dt>Right ear</dt>
                <dd>
                  <strong>{ptaText(shown.ptaRight)}</strong> · {shown.degreeRight ?? "No degree yet"}
                </dd>
              </div>
              <div>
                <dt>Left ear</dt>
                <dd>
                  <strong>{ptaText(shown.ptaLeft)}</strong> · {shown.degreeLeft ?? "No degree yet"}
                </dd>
              </div>
              <div>
                <dt>{report.status === "final" ? "Finalised" : "Started"}</dt>
                <dd>
                  {report.status === "final"
                    ? `${formatDateTime(report.finalizedAt)}${report.finalizedByName ? ` by ${report.finalizedByName}` : ""}`
                    : `${formatDateTime(report.createdAt)}${report.createdByName ? ` by ${report.createdByName}` : ""}`}
                </dd>
              </div>
            </dl>
          </section>

          {versions.length > 1 ? (
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>Versions</h2>
              <ol className={styles.versions}>
                {versions.map((version) => (
                  <li key={version.version} className={`${styles.version} ${version.version === shown.version ? styles.versionCurrent : ""}`}>
                    <span className={styles.versionDot} aria-hidden="true" />
                    <span className={styles.stack} style={{ gap: 4 }}>
                      <span className={styles.strong}>
                        Version {version.version}
                        {version.version === report.currentVersion ? " · current" : ""}
                        {version.version === shown.version ? " · shown" : ""}
                      </span>
                      <span className={styles.small}>
                        {formatDateTime(version.createdAt)}
                        {version.createdBy ? ` · ${version.createdBy}` : ""}
                      </span>
                      {version.reason ? <span className={styles.quote}>“{version.reason}”</span> : null}
                      {version.version !== shown.version ? (
                        <Link href={`/admin/reports/view?id=${report.id}${version.version === report.currentVersion ? "" : `&v=${version.version}`}`} className={styles.small} style={{ fontWeight: 800 }}>
                          View version {version.version}
                        </Link>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
