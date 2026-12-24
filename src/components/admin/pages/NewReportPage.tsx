"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { blankReport } from "@/components/report/HearingReportTool";
import { api, type Patient } from "@/lib/staffApi";
import { ageFromBirth, formatDay, sexAndAge } from "../format";
import { Icon } from "../icons";
import { ReportEditor } from "../ReportEditor";
import { BackLink, ErrorNotice, Loading, useDebounced, useLoad } from "../ui";
import styles from "../admin.module.css";

export function NewReportPage() {
  const patientId = useSearchParams().get("patient") ?? "";
  return patientId ? <ForPatient patientId={patientId} /> : <PickPatient />;
}

function ForPatient({ patientId }: { patientId: string }) {
  const loaded = useLoad(() => api.patients.get(patientId).then((r) => r.patient), [patientId]);
  if (!loaded.data) return loaded.error ? <ErrorNotice error={loaded.error} /> : <Loading />;
  return <Editor patient={loaded.data} />;
}

function Editor({ patient }: { patient: Patient }) {
  // The patient's details as they'll be printed. Staff can still change them for this report.
  const initialData = useMemo(() => {
    const report = blankReport();
    report.patient = {
      ...report.patient,
      name: patient.name.slice(0, 60),
      age: ageFromBirth(patient.dateOfBirth),
      sex: patient.sex,
      mobile: patient.mobile,
      address: patient.address.slice(0, 120),
    };
    return report;
  }, [patient]);

  return (
    <>
      <header className={styles.titleBlock}>
        <BackLink href={`/admin/patients/view?id=${patient.id}`}>{patient.name}</BackLink>
        <h1 className={styles.title}>New report</h1>
      </header>
      <ReportEditor mode="new" initialData={initialData} patient={{ id: patient.id, name: patient.name, crNo: patient.crNo }} />
    </>
  );
}

function PickPatient() {
  const [q, setQ] = useState("");
  const search = useDebounced(q.trim());
  const list = useLoad(() => api.patients.list({ q: search || undefined, pageSize: 12 }), [search]);

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <BackLink href="/admin/reports">Reports</BackLink>
          <h1 className={styles.title}>New report</h1>
          <p className={styles.subtitle}>Whose test is it? Every report belongs to a registered patient.</p>
        </div>
        <Link href="/admin/patients/new?then=report" className={`${styles.btn} ${styles.btnSecondary}`}>
          <Icon name="plus" size={18} />
          Register a new patient
        </Link>
      </header>

      <div className={styles.card}>
        <div className={styles.field}>
          <label htmlFor="q" className={styles.label}>
            Find the patient
          </label>
          <input
            id="q"
            type="search"
            className={styles.input}
            autoFocus
            placeholder="Name, C.R. No., or 3+ digits of the mobile"
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        <ErrorNotice error={list.error} />
        {!list.data ? (
          <Loading />
        ) : list.data.items.length === 0 ? (
          <p className={styles.cardNote}>
            No patient matches. <Link href="/admin/patients/new?then=report">Register them first</Link>, then the report opens.
          </p>
        ) : (
          <div className={styles.tablePlain}>
            <table className={styles.table} style={{ minWidth: 560 }}>
              <thead>
                <tr>
                  <th scope="col">Patient</th>
                  <th scope="col">C.R. No.</th>
                  <th scope="col">Mobile</th>
                  <th scope="col">Last visit</th>
                  <th scope="col">
                    <span className={styles.nowrap} style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
                      Choose
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((patient) => (
                  <tr key={patient.id}>
                    <td>
                      <span className={styles.stack}>
                        <strong>{patient.name}</strong>
                        <span className={styles.small}>{sexAndAge(patient.sex, patient.dateOfBirth)}</span>
                      </span>
                    </td>
                    <td>{patient.crNo ?? "—"}</td>
                    <td className={styles.nowrap}>{patient.mobile || "—"}</td>
                    <td className={styles.nowrap}>{formatDay(patient.lastTestDate)}</td>
                    <td className={styles.numeric}>
                      <Link href={`/admin/reports/new?patient=${patient.id}`} className={`${styles.btn} ${styles.btnSmall}`}>
                        Start report
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
