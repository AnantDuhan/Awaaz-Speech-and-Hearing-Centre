"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, onSessionEnded, type PatientListItem, type SessionUser } from "@/lib/staffApi";
import { blankReport } from "@/components/report/HearingReportTool";
import { ReportViewer } from "@/components/report/ReportViewer";
import { ageFromBirth, canSignOff, formatDateTime, formatDay, ptaText, ROLE_LABEL } from "./format";
import { PatientFormPage } from "./pages/PatientFormPage";
import { PasswordPage } from "./pages/PasswordPage";
import { MfaSetupPage } from "./pages/MfaSetupPage";
import { SignInPage } from "./pages/SignInPage";
import { ReportEditor, toToolData } from "./ReportEditor";
import { StaffSessionProvider, useStaff, type StaffSession } from "./StaffApp";
import { BackLink, ErrorNotice, Loading, StatusChip, useDebounced, useLoad } from "./ui";
import styles from "./admin.module.css";

type AuthState = "loading" | "ready" | "error";

export function StaffHearingReport() {
  return (
    <div className={styles.embedded}>
      <StaffHearingReportInner />
    </div>
  );
}

function StaffHearingReportInner() {
  const router = useRouter();
  const params = useSearchParams();
  const query = params.toString();
  const returnHref = `/tools/hearing-report${query ? `?${query}` : ""}`;
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [authError, setAuthError] = useState<unknown>(null);
  const requestId = useRef(0);

  const requestSession = useCallback((currentRequest: number) => {
    api.auth.me().then(
      ({ user: currentUser }) => {
        if (currentRequest !== requestId.current) return;
        setUser(currentUser);
        setAuthState("ready");
      },
      (problem: unknown) => {
        if (currentRequest !== requestId.current) return;
        if (problem instanceof ApiError && problem.status === 401) {
          setUser(null);
          setAuthState("ready");
        } else {
          setAuthError(problem);
          setAuthState("error");
        }
      },
    );
  }, []);

  const loadSession = useCallback(() => {
    const currentRequest = ++requestId.current;
    setAuthState("loading");
    setAuthError(null);
    requestSession(currentRequest);
  }, [requestSession]);

  useEffect(() => {
    const currentRequest = ++requestId.current;
    requestSession(currentRequest);
  }, [requestSession]);

  useEffect(
    () =>
      onSessionEnded(() => {
        requestId.current++;
        setUser(null);
        setAuthState("ready");
      }),
    [],
  );

  const completeSignIn = useCallback((signedInUser: SessionUser) => {
    requestId.current++;
    setUser(signedInUser);
    setAuthState("ready");
  }, []);

  const signOut = useCallback(async () => {
    await api.auth.logout().catch(() => undefined);
    requestId.current++;
    setUser(null);
    setAuthState("ready");
    router.replace("/tools/hearing-report");
  }, [router]);

  if (authState === "loading") return <Loading what="Checking staff sign-in…" />;
  if (authState === "error") {
    return (
      <div className={styles.card}>
        <h2 className={styles.cardTitle}>The report tool can&apos;t reach the staff server</h2>
        <ErrorNotice error={authError} />
        <button type="button" className={styles.btn} onClick={loadSession}>
          Try again
        </button>
      </div>
    );
  }
  if (!user) return <SignInPage onSignedIn={completeSignIn} />;

  const session: StaffSession = { user, setUser, signOut };
  return (
    <StaffSessionProvider session={session}>
      {user.mustChangePassword ? (
        <PasswordPage returnHref={returnHref} />
      ) : user.mfaEnrollmentRequired || user.mfaVerificationRequired ? (
        <MfaSetupPage />
      ) : user.role !== "admin" && !user.branchId ? (
        <BranchRequired />
      ) : (
        <ReportWorkspace />
      )}
    </StaffSessionProvider>
  );
}

function BranchRequired() {
  const { signOut } = useStaff();
  return (
    <div className={styles.card}>
      <h2 className={styles.cardTitle}>Branch assignment required</h2>
      <p className={styles.cardNote}>Ask an admin to assign your account to a branch before accessing patient records.</p>
      <button type="button" className={styles.btn} onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}

function ReportWorkspace() {
  const { user, signOut } = useStaff();
  const router = useRouter();
  const params = useSearchParams();
  const reportId = params.get("report") ?? "";
  const patientId = params.get("patient") ?? "";
  const register = params.get("register") === "1";
  const amend = params.get("amend") === "1";

  return (
    <>
      <header className={`${styles.pageHead} ${styles.embeddedHead}`}>
        <p className={styles.subtitle}>
          Signed in as <strong>{user.name}</strong> · {ROLE_LABEL[user.role]}
        </p>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => void signOut()}>
          Sign out
        </button>
      </header>
      <p className={`${styles.notice} ${styles.noticeWarn}`}>
        Patient and test details are loaded from and saved to the clinic server. Access is recorded; sign out when finished on a shared device.
      </p>
      {reportId ? (
        <SavedReport key={`${reportId}-${amend}`} id={reportId} amend={amend} />
      ) : patientId ? (
        <NewPatientReport key={patientId} id={patientId} />
      ) : register ? (
        <PatientFormPage standalone />
      ) : (
        <PatientPicker
          onSelect={(id) => router.push(`/tools/hearing-report?patient=${encodeURIComponent(id)}`)}
          onRegister={() => router.push("/tools/hearing-report?register=1")}
        />
      )}
    </>
  );
}

function PatientPicker({ onSelect, onRegister }: { onSelect: (id: string) => void; onRegister: () => void }) {
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim());
  const list = useLoad(
    () =>
      search
        ? api.patients.list({ q: search, pageSize: 12 })
        : Promise.resolve({ items: [] as PatientListItem[], page: 1, pageSize: 12, total: 0 }),
    [search],
  );

  return (
    <section className={styles.card}>
      <div className={styles.titleBlock}>
        <h3 className={styles.cardTitle}>Find a registered patient</h3>
        <p className={styles.cardNote}>Search by name, C.R. No., or at least three digits of the mobile number.</p>
      </div>
      <div className={styles.field}>
        <label htmlFor="report-patient-search" className={styles.label}>
          Patient search
        </label>
        <input
          id="report-patient-search"
          type="search"
          className={styles.input}
          autoFocus
          placeholder="Name, C.R. No., or mobile"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <ErrorNotice error={list.error} />
      {!search ? (
        <p className={styles.cardNote}>Enter a patient name or C.R. No. to search the clinic records.</p>
      ) : !list.data ? (
        <Loading what="Searching clinic records…" />
      ) : list.data.items.length === 0 ? (
        <p className={styles.cardNote}>No matching patient. Confirm the search details, then register the patient if needed.</p>
      ) : (
        <div className={styles.tablePlain}>
          <table className={styles.table} style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th scope="col">Patient</th>
                <th scope="col">C.R. No.</th>
                <th scope="col">Mobile</th>
                <th scope="col">Last visit</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((patient) => (
                <tr key={patient.id}>
                  <td>{patient.name}</td>
                  <td>{patient.crNo}</td>
                  <td className={styles.nowrap}>{patient.mobile || "—"}</td>
                  <td className={styles.nowrap}>{formatDay(patient.lastTestDate)}</td>
                  <td className={styles.numeric}>
                    <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => onSelect(patient.id)}>
                      Choose patient
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={styles.actions} style={{ justifyContent: "flex-start", marginTop: 16 }}>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onRegister}>
          Register a new patient
        </button>
      </div>
      <p className={styles.small}>Search first to avoid creating a duplicate patient record.</p>
      {list.data && list.data.total > list.data.items.length ? (
        <p className={styles.small}>Showing the first {list.data.items.length} matches. Refine the search to find the right patient.</p>
      ) : null}
    </section>
  );
}

function NewPatientReport({ id }: { id: string }) {
  const router = useRouter();
  const loaded = useLoad(() => api.patients.get(id), [id]);
  const initialData = useMemo(() => {
    if (!loaded.data) return null;
    const patient = loaded.data.patient;
    const data = blankReport();
    data.patient = {
      ...data.patient,
      name: patient.name.slice(0, 60),
      age: ageFromBirth(patient.dateOfBirth),
      sex: patient.sex,
      mobile: patient.mobile,
      address: patient.address.slice(0, 120),
    };
    return data;
  }, [loaded.data]);

  if (!loaded.data || !initialData) return loaded.error ? <ErrorNotice error={loaded.error} /> : <Loading />;
  const { patient, reports } = loaded.data;

  return (
    <>
      <BackLink href="/tools/hearing-report">Find another patient</BackLink>
      <h3 className={styles.cardTitle} style={{ marginTop: 12 }}>
        New report for {patient.name} · {patient.crNo}
      </h3>
      <section className={styles.card}>
        <h4 className={styles.cardTitle}>Existing reports</h4>
        {reports.length === 0 ? (
          <p className={styles.cardNote}>This patient has no saved reports yet.</p>
        ) : (
          <div className={styles.tablePlain}>
            <table className={styles.table} style={{ minWidth: 540 }}>
              <thead>
                <tr>
                  <th scope="col">Report</th>
                  <th scope="col">Test date</th>
                  <th scope="col">Right ear</th>
                  <th scope="col">Left ear</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((previous) => (
                  <tr key={previous.id}>
                    <td>{previous.reportNo}</td>
                    <td className={styles.nowrap}>{formatDay(previous.testDate)}</td>
                    <td>{previous.ptaRight === null ? "Not complete" : ptaText(previous.ptaRight)}</td>
                    <td>{previous.ptaLeft === null ? "Not complete" : ptaText(previous.ptaLeft)}</td>
                    <td>
                      <span className={styles.stack}>
                        <StatusChip status={previous.status} />
                        {previous.currentVersion > 1 ? <span className={styles.small}>v{previous.currentVersion}</span> : null}
                      </span>
                    </td>
                    <td>
                      <Link
                        href={`/tools/hearing-report?report=${encodeURIComponent(previous.id)}`}
                        className={`${styles.btn} ${styles.btnSmall}`}
                      >
                        Open report
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ReportEditor
        mode="new"
        initialData={initialData}
        patient={{ id: patient.id, name: patient.name, crNo: patient.crNo }}
        standalone
      />
      <button type="button" className={styles.linkButton} onClick={() => router.replace("/tools/hearing-report")}>
        Cancel and choose another patient
      </button>
    </>
  );
}

function SavedReport({ id, amend }: { id: string; amend: boolean }) {
  const { user } = useStaff();
  const router = useRouter();
  const loaded = useLoad(() => api.reports.get(id), [id]);
  const data = useMemo(
    () => (loaded.data ? toToolData(loaded.data.version.data, loaded.data.report.reportNo, loaded.data.report.testDate) : null),
    [loaded.data],
  );

  if (!loaded.data || !data) return loaded.error ? <ErrorNotice error={loaded.error} /> : <Loading />;
  const { report, patient, version } = loaded.data;

  return (
    <>
      <BackLink href="/tools/hearing-report">Find another patient</BackLink>
      <header className={styles.pageHead} style={{ marginTop: 12 }}>
        <div className={styles.titleBlock}>
          <h3 className={styles.title}>{report.reportNo}</h3>
          <div className={styles.meta}>
            <StatusChip status={report.status} />
            {report.currentVersion > 1 ? <span className={styles.chip}>Version {report.currentVersion}</span> : null}
            <span>
              {patient.name} · {patient.crNo} · tested {formatDay(report.testDate)}
            </span>
          </div>
        </div>
        {report.status === "final" && canSignOff(user.role) && !amend ? (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => router.push(`/tools/hearing-report?report=${encodeURIComponent(report.id)}&amend=1`)}
          >
            Correct report
          </button>
        ) : null}
      </header>
      {report.currentVersion > 1 && version.reason && !amend ? (
        <p className={styles.notice} role="status">
          <strong>Corrected in version {version.version}</strong> on {formatDateTime(version.createdAt)}: {version.reason}
        </p>
      ) : null}
      {report.status === "draft" ? (
        <ReportEditor
          key={`${report.id}-${report.currentVersion}`}
          mode="draft"
          initialData={data}
          patient={patient}
          report={report}
          standalone
        />
      ) : report.status === "final" && amend && canSignOff(user.role) ? (
        <ReportEditor
          key={`${report.id}-${report.currentVersion}-amend`}
          mode="amend"
          initialData={data}
          patient={patient}
          report={report}
          standalone
        />
      ) : (
        <ReportViewer data={data} />
      )}
      <p className={styles.small}>This report is loaded from the clinic server.</p>
    </>
  );
}
