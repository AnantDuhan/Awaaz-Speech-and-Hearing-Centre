"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { api } from "@/lib/staffApi";
import { canSignOff } from "../format";
import { ReportEditor, toToolData } from "../ReportEditor";
import { useStaff } from "../StaffApp";
import { BackLink, ErrorNotice, Loading, useLoad } from "../ui";
import styles from "../admin.module.css";

export function EditReportPage() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const amend = params.get("amend") === "1";
  const { user } = useStaff();
  const loaded = useLoad(() => api.reports.get(id), [id]);
  const initialData = useMemo(
    () => (loaded.data ? toToolData(loaded.data.version.data, loaded.data.report.reportNo, loaded.data.report.testDate) : null),
    [loaded.data],
  );

  if (!id) return <ErrorNotice error={new Error("No report was chosen.")} />;
  if (!loaded.data || !initialData) return loaded.error ? <ErrorNotice error={loaded.error} /> : <Loading />;
  const { report, patient } = loaded.data;
  const final = report.status === "final";

  return (
    <>
      <header className={styles.titleBlock}>
        <BackLink href={final ? `/admin/reports/view?id=${report.id}` : `/admin/patients/view?id=${patient.id}`}>
          {final ? report.reportNo : patient.name}
        </BackLink>
        <h1 className={styles.title}>{final ? `Correct ${report.reportNo}` : report.reportNo}</h1>
      </header>
      {final && !(amend && canSignOff(user.role)) ? (
        <div className={`${styles.notice} ${styles.noticeWarn}`}>
          This report is final, so it can&apos;t be edited.{" "}
          {canSignOff(user.role) ? (
            <Link href={`/admin/reports/edit?id=${report.id}&amend=1`}>Correct it as a new version</Link>
          ) : (
            "An audiologist or admin can correct it as a new version."
          )}
        </div>
      ) : (
        <ReportEditor key={`${report.id}-${report.currentVersion}`} mode={final ? "amend" : "draft"} initialData={initialData} patient={patient} report={report} />
      )}
    </>
  );
}
