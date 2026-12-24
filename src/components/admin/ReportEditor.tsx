"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { HearingReportLoader } from "@/components/report/HearingReportLoader";
import { ALL_FREQUENCIES, BC_FREQUENCIES, emptyThresholds, type Ear, type Conduction } from "@/lib/audiometry";
import type { ReportData } from "@/lib/renderReport";
import { api, toPayload, type Report, type ReportPayload } from "@/lib/staffApi";
import { canSignOff, formatTime } from "./format";
import { useStaff } from "./StaffApp";
import { ErrorNotice, StatusChip } from "./ui";
import styles from "./admin.module.css";

export type EditorMode = "new" | "draft" | "amend";
type PatientRef = { id: string; name: string; crNo: string | null };

/** Saved report content, filled out to everything the report tool expects. */
export function toToolData(payload: ReportPayload, reportNo: string, testDate: string): ReportData {
  const thresholds = emptyThresholds();
  for (const ear of ["right", "left"] as Ear[]) {
    for (const kind of ["ac", "bc"] as Conduction[]) {
      for (const hz of kind === "ac" ? ALL_FREQUENCIES : BC_FREQUENCIES) {
        const point = payload.thresholds?.[ear]?.[kind]?.[hz];
        if (point) thresholds[ear][kind][hz] = { value: point.value ?? "", status: point.status ?? "" };
      }
    }
  }
  return {
    reportNo,
    testDate,
    patient: {
      name: payload.patient?.name ?? "",
      age: payload.patient?.age ?? "",
      sex: payload.patient?.sex ?? "",
      doctorName: payload.patient?.doctorName ?? "",
      mobile: payload.patient?.mobile ?? "",
      address: payload.patient?.address ?? "",
    },
    scaleId: "clinic",
    degree: { right: payload.degree?.right ?? "", left: payload.degree?.left ?? "" },
    lossType: { right: payload.lossType?.right ?? "", left: payload.lossType?.left ?? "" },
    thresholds,
    audiologist: payload.audiologist,
  };
}

/**
 * The clinic's own report tool (the same form, preview, PDF and WhatsApp share
 * as /tools/hearing-report), with saving added for the staff area.
 */
export function ReportEditor({
  mode,
  initialData,
  patient,
  report,
  standalone = false,
}: {
  mode: EditorMode;
  initialData: ReportData;
  patient: PatientRef;
  report?: Report;
  standalone?: boolean;
}) {
  return (
    <HearingReportLoader
      initialData={initialData}
      renderActions={(data) => (
        <SaveBar
          mode={mode}
          data={data}
          patient={patient}
          report={report}
          standalone={standalone}
          initialSnapshot={mode === "new" ? null : JSON.stringify(initialData)}
        />
      )}
    />
  );
}

function SaveBar({
  mode,
  data,
  patient,
  report,
  standalone,
  initialSnapshot,
}: {
  mode: EditorMode;
  data: ReportData;
  patient: PatientRef;
  report?: Report;
  standalone: boolean;
  initialSnapshot: string | null;
}) {
  const { user } = useStaff();
  const router = useRouter();
  const [saved, setSaved] = useState(initialSnapshot);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "save" | "finalize" | "delete" | "amend">("");
  const [error, setError] = useState<unknown>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<"" | "finalize" | "delete">("");
  const current = JSON.stringify(data);
  const dirty = saved !== current;
  const signOff = canSignOff(user.role);
  const editHref = (id: string) =>
    standalone ? `/tools/hearing-report?report=${encodeURIComponent(id)}` : `/admin/reports/edit?id=${id}`;
  const viewHref = (id: string) =>
    standalone ? `/tools/hearing-report?report=${encodeURIComponent(id)}` : `/admin/reports/view?id=${id}`;

  // Leaving with unsaved changes asks first (closing the tab, reloading).
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const run = async (what: typeof busy, action: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy("");
    }
  };

  const create = () => api.reports.create({ patientId: patient.id, testDate: data.testDate, data: toPayload(data) });
  const update = async () => {
    await api.reports.update(report!.id, { testDate: data.testDate, data: toPayload(data) });
    setSaved(current);
    setSavedAt(new Date().toISOString());
  };

  const saveDraft = () =>
    run("save", async () => {
      if (mode === "new") {
        const { report: created } = await create();
        setSaved(current);
        router.replace(editHref(created.id));
      } else {
        await update();
      }
    });

  const finalize = () =>
    run("finalize", async () => {
      let id = report?.id;
      if (mode === "new") {
        id = (await create()).report.id;
        setSaved(current);
      } else if (dirty) {
        await update();
      }
      try {
        await api.reports.finalize(id!);
      } catch (problem) {
        // Saved as a draft, but not signed off: carry on from the draft.
        if (mode === "new") router.replace(editHref(id!));
        throw problem;
      }
      setSaved(current);
      router.push(viewHref(id!));
    });

  const remove = () =>
    run("delete", async () => {
      await api.reports.removeDraft(report!.id);
      setSaved(current);
      router.replace(standalone ? "/tools/hearing-report" : `/admin/patients/view?id=${patient.id}`);
    });

  const amend = () =>
    run("amend", async () => {
      await api.reports.amend(report!.id, { data: toPayload(data), reason: reason.trim(), testDate: data.testDate });
      setSaved(current);
      router.push(viewHref(report!.id));
    });

  const state =
    mode === "amend"
      ? dirty
        ? "Changed from the final version"
        : "No changes yet"
      : !saved
        ? "Not saved yet"
        : dirty
          ? "Unsaved changes"
          : savedAt
            ? `Saved at ${formatTime(savedAt)}`
            : "All changes saved";

  return (
    <div className={styles.card} style={{ gap: 12, borderColor: mode === "amend" ? "#f3dc87" : undefined }}>
      <div className={styles.cardHead}>
        <div className={styles.titleBlock} style={{ gap: 2 }}>
          <span className={styles.small}>Report for</span>
          {standalone ? (
            <span className={styles.strong} style={{ fontSize: 18 }}>
              {patient.name}
              {patient.crNo ? ` · ${patient.crNo}` : ""}
            </span>
          ) : (
            <Link href={`/admin/patients/view?id=${patient.id}`} className={styles.strong} style={{ fontSize: 18 }}>
              {patient.name}
              {patient.crNo ? ` · ${patient.crNo}` : ""}
            </Link>
          )}
        </div>
        <span className={styles.meta}>
          {mode === "new" ? <span className={styles.chip}>New</span> : null}
          {mode === "draft" ? <StatusChip status="draft" /> : null}
          {mode === "amend" ? <span className={`${styles.chip} ${styles.chipDraft}`}>Correcting a final report</span> : null}
          <span aria-live="polite">{state}</span>
        </span>
      </div>

      <ErrorNotice error={error} title="Not saved." />

      {mode === "amend" ? (
        <>
          <p className={styles.cardNote}>
            Make the corrections below. Saving adds version {report!.currentVersion + 1}; the earlier versions stay as they are.
          </p>
          <div className={styles.field}>
            <label htmlFor="reason" className={styles.label}>
              Why is it being corrected? <span className={styles.required}>*</span>
            </label>
            <textarea
              id="reason"
              className={styles.input}
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. Left 2 kHz was entered as 35; the result is 20"
            />
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.btn} disabled={busy !== "" || !dirty || reason.trim().length < 5} onClick={amend}>
              {busy === "amend" ? "Saving…" : `Save as version ${report!.currentVersion + 1}`}
            </button>
            <Link href={viewHref(report!.id)} className={`${styles.btn} ${styles.btnSecondary}`}>
              Cancel
            </Link>
          </div>
        </>
      ) : confirm === "finalize" ? (
        <div className={`${styles.notice} ${styles.noticeWarn}`}>
          <p style={{ marginBottom: 10 }}>
            <strong>Sign off this report?</strong> It&apos;s saved with your name and can&apos;t be changed after this. A mistake can only be corrected
            as a new version, with a reason.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.btn} disabled={busy !== ""} onClick={finalize}>
              {busy === "finalize" ? "Finalising…" : "Yes, finalise"}
            </button>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setConfirm("")}>
              Not yet
            </button>
          </div>
        </div>
      ) : confirm === "delete" ? (
        <div className={`${styles.notice} ${styles.noticeError}`}>
          <p style={{ marginBottom: 10 }}>
            <strong>Delete this draft?</strong> It&apos;s gone for good. The audit log keeps only that it was deleted.
          </p>
          <div className={styles.actions}>
            <button type="button" className={`${styles.btn} ${styles.btnDangerSolid}`} disabled={busy !== ""} onClick={remove}>
              {busy === "delete" ? "Deleting…" : "Delete draft"}
            </button>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setConfirm("")}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.actions}>
          <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy !== "" || (mode === "draft" && !dirty)} onClick={saveDraft}>
            {busy === "save" ? "Saving…" : "Save draft"}
          </button>
          {signOff ? (
            <button type="button" className={styles.btn} disabled={busy !== ""} onClick={() => setConfirm("finalize")}>
              Finalise
            </button>
          ) : null}
          {mode === "draft" ? (
            <button type="button" className={styles.linkButton} style={{ color: "#b42318" }} onClick={() => setConfirm("delete")}>
              Delete draft
            </button>
          ) : null}
        </div>
      )}
      {!signOff && mode !== "amend" ? <p className={styles.small}>An audiologist or admin signs the report off.</p> : null}
    </div>
  );
}
