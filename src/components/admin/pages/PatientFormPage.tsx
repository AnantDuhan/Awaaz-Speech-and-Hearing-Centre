"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, type Patient, type PatientInput } from "@/lib/staffApi";
import { fullAddress, links, site } from "@/content/site";
import { ageFromBirth } from "../format";
import { useStaff } from "../StaffApp";
import { BackLink, BranchSelect, ErrorNotice, Field, fieldErrors, Loading, useBranches, useLoad } from "../ui";
import styles from "../admin.module.css";

/** The notice version the server records; keep in step with NOTICE_VERSION in server/src/config.ts. */
const NOTICE_VERSION = "2026-12-v2";
const RELATIONS = ["Mother", "Father", "Grandparent", "Spouse", "Other guardian"];

export function PatientFormPage({ editing = false, standalone = false }: { editing?: boolean; standalone?: boolean }) {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const loaded = useLoad(() => (editing && id ? api.patients.get(id).then((r) => r.patient) : Promise.resolve(null)), [editing, id]);

  if (editing && !id) return <ErrorNotice error={new Error("No patient was chosen.")} />;
  if (editing && !loaded.data) return loaded.error ? <ErrorNotice error={loaded.error} /> : <Loading />;
  return (
    <PatientForm
      key={loaded.data?.id ?? "new"}
      existing={loaded.data ?? null}
      thenReport={params.get("then") === "report"}
      standalone={standalone}
    />
  );
}

function PatientForm({
  existing,
  thenReport,
  standalone,
}: {
  existing: Patient | null;
  thenReport: boolean;
  standalone: boolean;
}) {
  const router = useRouter();
  const { user } = useStaff();
  const branches = useBranches();
  const [form, setForm] = useState<PatientInput>(() => ({
    name: existing?.name ?? "",
    sex: (existing?.sex as PatientInput["sex"]) ?? "",
    dateOfBirth: existing?.dateOfBirth ?? "",
    mobile: existing?.mobile ?? "",
    address: existing?.address ?? "",
    homeBranchId: existing?.homeBranchId ?? user.branchId ?? "",
    consentBy: existing?.consentBy ?? "self",
    guardianName: existing?.guardianName ?? "",
    guardianRelation: existing?.guardianRelation ?? "",
    notes: existing?.notes ?? "",
  }));
  const [explained, setExplained] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof PatientInput>(key: K, value: PatientInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const errors = fieldErrors(error);
  const consentChanged = !existing || existing.consentBy !== form.consentBy;
  const age = ageFromBirth(form.dateOfBirth || null);
  const cancelHref = standalone ? "/tools/hearing-report" : existing ? `/admin/patients/view?id=${existing.id}` : "/admin/patients";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const body: PatientInput = {
      ...form,
      dateOfBirth: form.dateOfBirth || null,
      homeBranchId: form.homeBranchId || null,
    };
    try {
      if (existing) {
        await api.patients.update(existing.id, body);
        router.push(`/admin/patients/view?id=${existing.id}`);
      } else {
        const { patient } = await api.patients.create(body);
        if (standalone) {
          router.replace(`/tools/hearing-report?patient=${encodeURIComponent(patient.id)}`);
        } else {
          router.push(thenReport ? `/admin/reports/new?patient=${patient.id}` : `/admin/patients/view?id=${patient.id}`);
        }
      }
    } catch (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  return (
    <>
      <header className={styles.titleBlock}>
        {existing ? (
          <BackLink href={`/admin/patients/view?id=${existing.id}`}>{existing.name}</BackLink>
        ) : standalone ? (
          <BackLink href="/tools/hearing-report">Find a patient</BackLink>
        ) : (
          <BackLink href="/admin/patients">Patients</BackLink>
        )}
        <h1 className={styles.title}>{existing ? "Edit patient" : "Register a patient"}</h1>
      </header>

      <div className={styles.columns}>
        <form className={`${styles.card} ${styles.wide}`} onSubmit={submit} style={{ gap: 26 }}>
          <ErrorNotice error={error} title="Not saved." />
          <fieldset className={styles.form} style={{ margin: 0, padding: 0, border: 0, gap: 18 }}>
            <legend className={styles.cardTitle} style={{ padding: "0 0 10px" }}>
              Patient
            </legend>
            <Field label="Full name" htmlFor="name" required error={errors.name}>
              <input id="name" required maxLength={80} className={styles.input} value={form.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <div className={styles.fields}>
              <fieldset style={{ margin: 0, padding: 0, border: 0 }} className={styles.field}>
                <legend className={styles.label} style={{ paddingBottom: 6 }}>
                  Sex
                </legend>
                <div className={styles.choices}>
                  {(["Male", "Female", "Other"] as const).map((sex) => (
                    <label key={sex} className={styles.choice} style={{ minHeight: 40, padding: "0 12px" }}>
                      <input type="radio" name="sex" checked={form.sex === sex} onChange={() => set("sex", sex)} />
                      {sex}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Date of birth" htmlFor="dob" optional hint={age ? `Age on reports: ${/^\d+$/.test(age) ? `${age} years` : age}` : "Age is worked out from this on every report."} error={errors.dateOfBirth}>
                <input id="dob" type="date" className={styles.input} value={form.dateOfBirth ?? ""} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set("dateOfBirth", e.target.value)} />
              </Field>
              <Field label="Mobile" htmlFor="mobile" error={errors.mobile}>
                <input id="mobile" type="tel" inputMode="tel" maxLength={20} className={styles.input} value={form.mobile} onChange={(e) => set("mobile", e.target.value)} />
              </Field>
              {existing ? (
                <Field label="C.R. No." htmlFor="cr">
                  <input id="cr" className={styles.input} value={existing.crNo} readOnly />
                </Field>
              ) : (
                <p className={styles.hint}>A unique C.R. No. will be assigned automatically when you register.</p>
              )}
            </div>
            <div className={styles.fields}>
              <Field label="Address" htmlFor="address" error={errors.address}>
                <input id="address" maxLength={120} className={styles.input} value={form.address} onChange={(e) => set("address", e.target.value)} />
              </Field>
              <Field label="Home branch" htmlFor="branch">
                <BranchSelect
                  id="branch"
                  value={form.homeBranchId ?? ""}
                  onChange={(value) => set("homeBranchId", value)}
                  branches={branches.data}
                  allLabel={user.role === "admin" ? "—" : undefined}
                  required={user.role !== "admin"}
                />
              </Field>
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Consent</legend>
            <div className={styles.field}>
              <span className={styles.label} id="who">
                Who agreed to the privacy notice? <span className={styles.required}>*</span>
              </span>
              <div className={styles.choices} role="radiogroup" aria-labelledby="who">
                <label className={styles.choice}>
                  <input type="radio" name="consent" checked={form.consentBy === "self"} onChange={() => set("consentBy", "self")} />
                  The patient
                </label>
                <label className={styles.choice}>
                  <input type="radio" name="consent" checked={form.consentBy === "guardian"} onChange={() => set("consentBy", "guardian")} />
                  A parent or guardian
                </label>
              </div>
              <span className={styles.hint}>Under 18? A parent or guardian agrees for them.</span>
            </div>
            {form.consentBy === "guardian" ? (
              <div className={styles.fields}>
                <Field label="Parent or guardian's name" htmlFor="gname" required error={errors.guardianName}>
                  <input id="gname" required maxLength={80} className={styles.input} value={form.guardianName} onChange={(e) => set("guardianName", e.target.value)} />
                </Field>
                <Field label="Relation" htmlFor="relation">
                  <select id="relation" className={styles.input} value={form.guardianRelation} onChange={(e) => set("guardianRelation", e.target.value)}>
                    <option value="">—</option>
                    {RELATIONS.map((relation) => (
                      <option key={relation}>{relation}</option>
                    ))}
                  </select>
                </Field>
              </div>
            ) : null}
            {consentChanged ? (
              <label className={styles.check}>
                <input type="checkbox" required checked={explained} onChange={(e) => setExplained(e.target.checked)} />
                <span>
                  I explained the privacy notice (version {NOTICE_VERSION}) and they agreed.{" "}
                  <span className={styles.muted}>The date and version are saved with the patient.</span>
                </span>
              </label>
            ) : (
              <p className={styles.small}>
                Consent was given on {new Date(existing!.consentAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{" "}
                for privacy notice {existing!.noticeVersion}.
              </p>
            )}
          </fieldset>

          <Field label="Notes" htmlFor="notes" optional error={errors.notes}>
            <textarea id="notes" rows={3} maxLength={1000} className={styles.input} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Anything staff should know, e.g. wears a hearing aid in the right ear" />
          </Field>

          <div className={styles.actions} style={{ justifyContent: "flex-end" }}>
            <Link href={cancelHref} className={`${styles.btn} ${styles.btnSecondary}`}>
              Cancel
            </Link>
            <button type="submit" className={styles.btn} disabled={busy}>
              {busy ? "Saving…" : existing ? "Save changes" : thenReport || standalone ? "Register and start the report" : "Register patient"}
            </button>
          </div>
        </form>

        <aside className={styles.side}>
          <div className={styles.card} style={{ background: "var(--navy)", color: "var(--on-navy)", borderColor: "var(--navy)" }}>
            <span className={styles.chip} style={{ background: "var(--highlight)", color: "var(--navy)" }}>
              Privacy notice · version {NOTICE_VERSION}
            </span>
            <h2 className={styles.cardTitle} style={{ color: "var(--on-navy)" }}>
              Please read this to the patient
            </h2>
            <p style={{ color: "var(--on-navy-link)", fontSize: 15 }}>
              <strong>{site.name}</strong> is responsible for the personal information described here. We are at {fullAddress}.
              You can contact our Privacy Contact at <a href={links.email} style={{ color: "var(--highlight)" }}>{site.email}</a> or{" "}
              <a href={links.call} style={{ color: "var(--highlight)" }}>{site.phone.display}</a>.
            </p>
            <h3 style={{ color: "var(--on-navy)", fontSize: 16, margin: "2px 0 -6px" }}>What we collect and why</h3>
            <p style={{ color: "var(--on-navy-link)", fontSize: 15 }}>
              We collect your name, sex, date of birth, mobile number, address and clinic registration number; a parent or guardian&apos;s
              name and relationship when applicable; and information about your hearing tests, results, reports and relevant care notes.
              We also record consent details and limited staff access history.
            </p>
            <p style={{ color: "var(--on-navy-link)", fontSize: 15 }}>
              We use this information to register and identify you, provide hearing assessment and care, prepare and give you or your
              authorised parent or guardian reports, contact you about your care, respond to requests, and meet record-keeping duties.
              We ask you or your parent or guardian to agree before we register you. We do not sell patient information or use it for
              advertising.
            </p>
            <h3 style={{ color: "var(--on-navy)", fontSize: 16, margin: "2px 0 -6px" }}>Who can see it</h3>
            <p style={{ color: "var(--on-navy-link)", fontSize: 15 }}>
              Access is limited to staff who need it for their work. Hosting and database providers process information to run and store
              the clinic&apos;s records. We otherwise share it only with you or your authorised guardian when providing a report, or when
              required by law.
            </p>
            <h3 style={{ color: "var(--on-navy)", fontSize: 16, margin: "2px 0 -6px" }}>How long we keep it</h3>
            <p style={{ color: "var(--on-navy-link)", fontSize: 15 }}>
              We keep clinical records for 10 years after your last visit, then securely delete them unless a longer period is required
              by law or needed for an ongoing legal matter. A limited access and action log is kept for at least one year.
            </p>
            <h3 style={{ color: "var(--on-navy)", fontSize: 16, margin: "2px 0 -6px" }}>Your choices and rights</h3>
            <p style={{ color: "var(--on-navy-link)", fontSize: 15 }}>
              You may ask to access a summary or copy of your information, correct or update it, or have it erased when we no longer need
              to keep it. You may withdraw consent, raise a complaint, or nominate someone to exercise your rights where the law allows.
              Withdrawal does not undo earlier processing and may affect the care or reports we can provide; information we must keep by
              law may still be retained.
            </p>
            <p style={{ color: "var(--on-navy-link)", fontSize: 15 }}>
              To make a request or complaint, contact us by email, phone or at any branch. We may verify your identity or a guardian&apos;s
              authority before acting. If we do not resolve your complaint, you may approach the Data Protection Board of India as
              permitted by law.
            </p>
            <p style={{ color: "#a9b6d6", fontSize: 13 }}>
              If you are under 18, a parent or guardian provides consent for you. We explain the notice before recording consent.
            </p>
          </div>
          {existing ? null : (
            <div className={styles.card}>
              <h2 className={styles.cardTitle} style={{ fontSize: 16 }}>
                Already registered?
              </h2>
              <p className={styles.cardNote}>Search by name or mobile first. Two records for one person split their report history.</p>
              <Link href={standalone ? "/tools/hearing-report" : "/admin/patients"} className={styles.small} style={{ fontWeight: 800 }}>
                Search patients
              </Link>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
