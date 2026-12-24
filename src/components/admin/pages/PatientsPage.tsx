"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/staffApi";
import { formatDay, sexAndAge } from "../format";
import { Icon } from "../icons";
import { useStaff } from "../StaffApp";
import { BranchSelect, ErrorNotice, Loading, Pager, useBranches, useDebounced, useLoad } from "../ui";
import styles from "../admin.module.css";

const PAGE_SIZE = 20;

export function PatientsPage() {
  const { user } = useStaff();
  const [q, setQ] = useState("");
  const [branchId, setBranchId] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q.trim());
  const branches = useBranches();
  const list = useLoad(
    () => api.patients.list({ q: search || undefined, branchId: branchId || undefined, page, pageSize: PAGE_SIZE }),
    [search, branchId, page],
  );

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Patients</h1>
          <p className={styles.subtitle}>
            {list.data
              ? `${list.data.total.toLocaleString("en-IN")} patient${list.data.total === 1 ? "" : "s"}, newest visit first`
              : " "}
          </p>
        </div>
        <Link href="/admin/patients/new" className={styles.btn}>
          <Icon name="plus" size={18} />
          Register patient
        </Link>
      </header>

      <div role="search" className={styles.filters}>
        <div className={`${styles.field} ${styles.filterGrow}`}>
          <label htmlFor="q" className={styles.label}>
            Search
          </label>
          <input
            id="q"
            type="search"
            className={styles.input}
            placeholder="Name, C.R. No., or 3+ digits of the mobile"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
          />
        </div>
        {user.role === "admin" ? (
          <div className={styles.field} style={{ flex: "0 1 230px" }}>
            <label htmlFor="branch" className={styles.label}>
              Home branch
            </label>
            <BranchSelect
              id="branch"
              value={branchId}
              onChange={(value) => {
                setBranchId(value);
                setPage(1);
              }}
              branches={branches.data}
              allLabel="All branches"
            />
          </div>
        ) : null}
      </div>

      <p className={styles.small} style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name="lock" size={16} />
        Mobile numbers are partly hidden in this list. Open a patient to see the full number.
      </p>

      <ErrorNotice error={list.error} />
      {!list.data ? (
        <Loading />
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table} style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "28%" }}>Patient</th>
                  <th scope="col">C.R. No.</th>
                  <th scope="col">Mobile</th>
                  <th scope="col">Home branch</th>
                  <th scope="col">Last visit</th>
                  <th scope="col" className={styles.numeric}>Reports</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.empty}>
                      {search ? "No patient matches that search." : "No patients yet. Register the first one."}
                    </td>
                  </tr>
                ) : (
                  list.data.items.map((patient) => (
                    <tr key={patient.id}>
                      <th scope="row">
                        <span className={styles.stack}>
                          <Link href={`/admin/patients/view?id=${patient.id}`} className={styles.strong}>
                            {patient.name}
                          </Link>
                          <span className={styles.small}>{sexAndAge(patient.sex, patient.dateOfBirth)}</span>
                        </span>
                      </th>
                      <td className={patient.crNo ? undefined : styles.muted}>{patient.crNo ?? "None"}</td>
                      <td className={styles.nowrap} style={{ fontVariantNumeric: "tabular-nums" }}>
                        {patient.mobile || "—"}
                      </td>
                      <td>{patient.branchName ?? "—"}</td>
                      <td className={styles.nowrap}>{formatDay(patient.lastTestDate)}</td>
                      <td className={`${styles.numeric} ${styles.strong}`}>{patient.reportCount}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} noun="patients" />
        </>
      )}
    </>
  );
}
