"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { site, team } from "@/content/site";
import {
  ALL_FREQUENCIES,
  BC_FREQUENCIES,
  type Conduction,
  type Ear,
  DEGREE_BANDS,
  describeHearingLoss,
  LOSS_TYPES,
  type LossType,
  emptyThresholds,
  formatDb,
  isInvalid,
  MAX_DB,
  MIN_DB,
  type PointStatus,
  pureToneAverage,
  SCALES,
  type Scale,
  STATUS_OPTIONS,
  type Thresholds,
} from "@/lib/audiometry";
import { jpegToPdf } from "@/lib/pdf";
import { type ClinicInfo, drawReport, formatDate, type ReportData } from "@/lib/renderReport";
import { LOGO_IMAGE } from "@/components/Logo";
import ui from "@/styles/ui.module.css";
import styles from "./HearingReportTool.module.css";

// Letterhead for the printed report, copied from the clinic's own audiogram form.
const CLINIC: ClinicInfo = {
  name: "Aawaz Speech & Hearing Centre",
  role: "Audiologist & Speech Therapist",
  branches: [
    { label: "Main Branch", address: "Old Avas Vikas, Kashipur (U.S. Nagar), Uttarakhand" },
    { label: "Jaspur Branch", address: "Jaspur (U.S. Nagar), Uttarakhand" },
    { label: "Bazpur Branch", address: "Bazpur (U.S. Nagar), Uttarakhand" },
    { label: "Ramnagar Branch", address: "Ramnagar (Nainital), Uttarakhand" },
  ],
  phone: site.phone.display,
  email: "aawazksp@yahoo.com",
};
const REPORT_PREFIX = "AWZ";
const EARS: Ear[] = ["left", "right"];
const EAR_LABEL: Record<Ear, string> = { right: "Right ear", left: "Left ear" };
const KIND_LABEL: Record<Conduction, string> = { ac: "air conduction", bc: "bone conduction" };

const isPlaceholder = (value: string) => /\[.*\]/.test(value);
/** "Moderately Severe Hearing Loss" → "Moderately Severe", for the narrow dropdown. */
const shortDegree = (label: string) => label.replace(/ Hearing (Loss|Level)$/, "");

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * AWZ-YYMMDD-HHMM: the date and the time the report was started. Two reports
 * started in the same minute get the same number, so staff can edit it.
 */
function newReportNo() {
  const now = new Date();
  const date = today().replace(/-/g, "").slice(2);
  const time = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  return `${REPORT_PREFIX}-${date}-${time}`;
}

function blankReport(): ReportData {
  const member = team.find((person) => !isPlaceholder(person.name));
  const real = (value: string | undefined) => (value && !isPlaceholder(value) ? value : "");
  const audiologistName = "Pushpak Kumar";
  return {
    reportNo: newReportNo(),
    testDate: today(),
    // The audiologist is fixed (see below); "Doctor Name" is typed in per report.
    patient: { name: "", age: "", sex: "", doctorName: "", mobile: "", address: "" },
    scaleId: "clinic",
    degree: { right: "", left: "" },
    lossType: { right: "", left: "" },
    thresholds: emptyThresholds(),
    audiologist: {
      name: audiologistName,
      qualification: real(member?.qualification),
      registration: "A81403",
    },
  };
}

function setPoints(
  thresholds: Thresholds,
  ear: Ear,
  kind: Conduction,
  values: Record<number, number | [number, PointStatus]>,
) {
  for (const [hz, entry] of Object.entries(values)) {
    const [db, status] = Array.isArray(entry) ? entry : [entry, "" as PointStatus];
    thresholds[ear][kind][Number(hz)] = { value: String(db), status };
  }
}

/** Clearly fictional data, so the doctor can see a filled-in report. */
function exampleReport(): ReportData {
  const report = blankReport();
  report.patient = {
    name: "Sample Patient",
    age: "45",
    sex: "Male",
    doctorName: "Dr. Sample",
    mobile: "9876543210",
    address: "Sample address",
  };
  const t = report.thresholds;
  setPoints(t, "right", "ac", { 250: 40, 500: 40, 1000: 45, 2000: 45, 4000: 50, 8000: 55 });
  setPoints(t, "right", "bc", { 250: 10, 500: [15, "masked"], 1000: [15, "masked"], 2000: [20, "masked"], 4000: 25 });
  setPoints(t, "left", "ac", { 250: 15, 500: 15, 1000: 20, 2000: 20, 4000: 25, 8000: 30 });
  setPoints(t, "left", "bc", { 500: 10, 1000: 15, 2000: 15, 4000: 20 });
  return report;
}

/** Keeps letters from any script (so Hindi names survive), drops everything else. */
function fileSlug(text: string) {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "") || "patient"
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      {children}
      {hint ? <span className={styles.hint}>{hint}</span> : null}
    </label>
  );
}

export function HearingReportTool() {
  const [data, setData] = useState<ReportData>(blankReport);
  const [fontFamily] = useState(
    () => getComputedStyle(document.body).fontFamily || "system-ui, sans-serif",
  );
  const [fontsReady, setFontsReady] = useState(false);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [status, setStatus] = useState("");
  const [canShare] = useState(() => {
    try {
      return (
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [new File([""], "report.pdf", { type: "application/pdf" })] })
      );
    } catch {
      return false;
    }
  });
  const previewRef = useRef<HTMLCanvasElement>(null);

  const update = (change: (draft: ReportData) => void) =>
    setData((previous) => {
      const next = structuredClone(previous);
      change(next);
      return next;
    });

  // Wait for the site font so the report doesn't render in a fallback font.
  useEffect(() => {
    let cancelled = false;
    Promise.all([600, 700, 800, 900].map((weight) => document.fonts.load(`${weight} 16px ${fontFamily}`)))
      .then(() => document.fonts.ready)
      .catch(() => undefined)
      .then(() => {
        if (!cancelled) setFontsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fontFamily]);

  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled) setLogoImage(image);
    };
    image.onerror = () => {
      if (!cancelled) setLogoFailed(true);
    };
    image.src = LOGO_IMAGE.src;
    return () => {
      cancelled = true;
    };
  }, []);

  // Redraw the preview after every change.
  useEffect(() => {
    if (!fontsReady || !logoImage) return;
    const frame = requestAnimationFrame(() => {
      const canvas = previewRef.current;
      if (!canvas) return;
      drawReport(canvas, data, CLINIC, { scale: 1, fontFamily }, logoImage);
    });
    return () => cancelAnimationFrame(frame);
  }, [data, fontsReady, fontFamily, logoImage]);

  const scale: Scale = SCALES[data.scaleId];
  const pta = {
    right: pureToneAverage(data.thresholds, "right", scale),
    left: pureToneAverage(data.thresholds, "left", scale),
  };

  // 125 Hz isn't tested at the clinic, so it has no input; it stays on the graph's
  // frequency axis (its left edge), as on the printed form.
  const frequencies = ALL_FREQUENCIES.filter((hz) => hz !== 125);

  const invalidCount = EARS.reduce(
    (count, ear) =>
      count +
      Object.values(data.thresholds[ear].ac).filter(isInvalid).length +
      Object.values(data.thresholds[ear].bc).filter(isInvalid).length,
    0,
  );

  /** Draws the A4 landscape report at 300 dpi and returns it as a JPEG. */
  const renderJpeg = async () => {
    if (!logoImage) return null;
    const canvas = document.createElement("canvas");
    drawReport(canvas, data, CLINIC, { scale: 2, fontFamily }, logoImage);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", 0.9);
    });
    return blob ? { blob, width: canvas.width, height: canvas.height } : null;
  };

  const fileName = (extension: string) =>
    `${fileSlug(data.patient.name)}-${data.testDate ? formatDate(data.testDate) : "undated"}.${extension}`;

  const makeFile = async (format: "pdf" | "jpg") => {
    const image = await renderJpeg();
    if (!image) return null;
    if (format === "jpg") return new File([image.blob], fileName("jpg"), { type: "image/jpeg" });
    const bytes = new Uint8Array(await image.blob.arrayBuffer());
    const pdf = jpegToPdf(bytes, image.width, image.height, {
      title: `Audiogram${data.patient.name.trim() ? ` — ${data.patient.name.trim()}` : ""}`,
      author: CLINIC.name,
    });
    return new File([pdf], fileName("pdf"), { type: "application/pdf" });
  };

  const download = async (format: "pdf" | "jpg") => {
    const file = await makeFile(format);
    if (!file) {
      setStatus("Sorry, the report couldn't be created in this browser.");
      return;
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatus(`Saved ${file.name}`);
  };

  const share = async () => {
    const file = await makeFile("pdf");
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: "Hearing test report" });
      setStatus("Shared.");
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") setStatus("Sharing didn't work — download the PDF instead.");
    }
  };

  const startNew = () => {
    if (window.confirm("Clear this report and start a new one?")) {
      setData(blankReport());
      setStatus("Started a new report.");
    }
  };

  const ptaSummary = (ear: Ear) => {
    const result = pta[ear];
    return result.ok ? `${formatDb(result.value)} dB HL` : `not calculated yet (${result.reason})`;
  };

  return (
    <div className={styles.layout}>
      <div className={styles.form}>
        <p className={styles.privacy} role="note">
          <strong>Private by design:</strong> nothing you type is saved or sent anywhere. The report is
          drawn in this browser and disappears when you close the page. Downloaded images are saved
          on this device.
        </p>

        <div className={styles.toolbar}>
          <button type="button" className={styles.secondary} onClick={() => setData(exampleReport())}>
            Load example
          </button>
          <button type="button" className={styles.secondary} onClick={startNew}>
            Start a new report
          </button>
        </div>

        <fieldset className={styles.section}>
          <legend className={styles.legend}>Patient</legend>
          <div className={styles.grid}>
            <Field label="Patient name">
              <input
                className={styles.input}
                value={data.patient.name}
                maxLength={60}
                autoComplete="off"
                onChange={(e) => update((d) => void (d.patient.name = e.target.value))}
              />
            </Field>
            <Field label="Age" hint="Years, or e.g. “18 months”">
              <input
                className={styles.input}
                value={data.patient.age}
                maxLength={20}
                autoComplete="off"
                onChange={(e) => update((d) => void (d.patient.age = e.target.value))}
              />
            </Field>
            <Field label="Sex">
              <select
                className={styles.input}
                value={data.patient.sex}
                onChange={(e) => update((d) => void (d.patient.sex = e.target.value))}
              >
                <option value="">—</option>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </Field>
            <Field label="Date of test">
              <input
                className={styles.input}
                type="date"
                value={data.testDate}
                onChange={(e) => update((d) => void (d.testDate = e.target.value))}
              />
            </Field>
            <Field label="Doctor name" hint="Optional. Printed next to the audiologist's name.">
              <input
                className={styles.input}
                value={data.patient.doctorName}
                maxLength={50}
                autoComplete="off"
                onChange={(e) => update((d) => void (d.patient.doctorName = e.target.value))}
              />
            </Field>
          </div>
          <div className={styles.grid}>
            <Field label="Mobile number">
              <input className={styles.input} type="tel" value={data.patient.mobile} maxLength={20} autoComplete="tel" onChange={(e) => update((d) => void (d.patient.mobile = e.target.value))} />
            </Field>
            <Field label="Address">
              <input className={styles.input} value={data.patient.address} maxLength={120} autoComplete="street-address" onChange={(e) => update((d) => void (d.patient.address = e.target.value))} />
            </Field>
          </div>
        </fieldset>

        <fieldset className={styles.section}>
          <legend className={styles.legend}>Pure-tone thresholds (dB HL)</legend>
          <p className={styles.help}>
            Type each threshold ({MIN_DB} to {MAX_DB}). Use the small menu for masking (M), no
            response (NR) or both. Leave untested frequencies empty.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className={ui.srOnly}>Pure-tone thresholds for each ear in dB HL</caption>
              <thead>
                <tr>
                  <th scope="col">Hz</th>
                  <th scope="col" className={styles.left}>Left AC</th>
                  <th scope="col" className={styles.left}>Left BC</th>
                  <th scope="col" className={styles.right}>Right AC</th>
                  <th scope="col" className={styles.right}>Right BC</th>
                </tr>
              </thead>
              <tbody>
                {frequencies.map((hz) => (
                  <tr key={hz}>
                    <th scope="row">{hz}</th>
                    {(["left", "right"] as Ear[]).flatMap((ear) =>
                      (["ac", "bc"] as Conduction[]).map((kind) => {
                        if (kind === "bc" && !BC_FREQUENCIES.includes(hz)) {
                          return (
                            <td key={`${ear}-${kind}`} className={styles.na}>
                              <span aria-label="Not tested">—</span>
                            </td>
                          );
                        }
                        const point = data.thresholds[ear][kind][hz];
                        const name = `${EAR_LABEL[ear]} ${KIND_LABEL[kind]} at ${hz} Hz`;
                        return (
                          <td key={`${ear}-${kind}`}>
                            <div className={styles.cell}>
                              <input
                                type="number"
                                inputMode="numeric"
                                step={5}
                                min={MIN_DB}
                                max={MAX_DB}
                                className={styles.number}
                                value={point.value}
                                aria-label={`${name}, dB HL`}
                                aria-invalid={isInvalid(point)}
                                onChange={(e) =>
                                  update((d) => void (d.thresholds[ear][kind][hz].value = e.target.value))
                                }
                              />
                              <select
                                className={styles.statusSelect}
                                value={point.status}
                                aria-label={`${name}, response`}
                                onChange={(e) =>
                                  update(
                                    (d) =>
                                      void (d.thresholds[ear][kind][hz].status = e.target.value as PointStatus),
                                  )
                                }
                              >
                                {STATUS_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value} title={option.description}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        );
                      }),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {invalidCount > 0 ? (
            <p className={styles.warning} role="alert">
              {invalidCount} value{invalidCount === 1 ? " is" : "s are"} outside {MIN_DB} to {MAX_DB} dB HL
              and won&apos;t be plotted.
            </p>
          ) : null}

          <p className={styles.help}>
            Pure-tone average (PTA) = the average of the air-conduction thresholds at{" "}
            {scale.frequencies.join(", ").replace(/, (\d+)$/, " and $1")} Hz.
          </p>
          <div className={styles.pta}>
            {EARS.map((ear) => {
              const result = pta[ear];
              const degree = data.degree[ear] || (result.ok ? result.degree : "");
              const typeApplies = / Hearing Loss$/.test(degree);
              return (
                <div key={ear}>
                  <p className={`${styles.ptaEar} ${ear === "right" ? styles.right : styles.left}`}>
                    {EAR_LABEL[ear]}
                  </p>
                  <p className={styles.ptaValue} aria-live="polite">
                    PTA: {ptaSummary(ear)}
                  </p>
                  <div className={styles.degreeType}>
                    <Field label="Degree">
                      <select
                        className={styles.input}
                        value={data.degree[ear]}
                        onChange={(e) => update((d) => void (d.degree[ear] = e.target.value))}
                      >
                        {/* Short names here so they fit beside Type; the full wording is shown below and printed. */}
                        <option value="">{result.ok ? `From PTA: ${shortDegree(result.degree)}` : "Choose…"}</option>
                        {DEGREE_BANDS.map((band) => (
                          <option key={band.label} value={band.label}>
                            {band.range} dB · {shortDegree(band.label)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Type">
                      <select
                        className={styles.input}
                        value={data.lossType[ear]}
                        disabled={degree !== "" && !typeApplies}
                        title={degree !== "" && !typeApplies ? "No type for normal hearing" : undefined}
                        onChange={(e) => update((d) => void (d.lossType[ear] = e.target.value as LossType))}
                      >
                        {LOSS_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type || "—"}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <p className={styles.degreeResult} aria-live="polite">
                    Degree &amp; Type of Hearing Loss:{" "}
                    <strong>{degree ? describeHearingLoss(degree, data.lossType[ear]) : "—"}</strong>
                  </p>
                </div>
              );
            })}
          </div>
        </fieldset>

        <fieldset className={styles.section}>
          <legend className={styles.legend}>Audiologist and report</legend>
          <div className={styles.grid}>
            <Field label="Name">
              <input
                className={styles.input}
                value="Pushpak Kumar"
                readOnly
                maxLength={50}
              />
            </Field>
            <Field label="Qualification">
              <input
                className={styles.input}
                value={data.audiologist.qualification}
                maxLength={50}
                onChange={(e) => update((d) => void (d.audiologist.qualification = e.target.value))}
              />
            </Field>
            <Field label="Registration no.">
              <input
                className={styles.input}
                value="A81403"
                readOnly
                maxLength={30}
              />
            </Field>
            <Field label="Report no.">
              <input
                className={styles.input}
                value={data.reportNo}
                maxLength={30}
                onChange={(e) => update((d) => void (d.reportNo = e.target.value))}
              />
            </Field>
          </div>
        </fieldset>
      </div>

      <aside className={styles.previewColumn} aria-labelledby="preview-title">
        <div className={styles.previewHead}>
          <h2 id="preview-title">Report preview</h2>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSmall} ${ui.btnAccent} ${styles.action}`}
              disabled={!fontsReady || !logoImage}
              onClick={() => download("pdf")}
            >
              Download PDF
            </button>
            {canShare ? (
              <button
                type="button"
                className={`${ui.btn} ${ui.btnSmall} ${styles.action} ${styles.actionOutline}`}
                disabled={!fontsReady || !logoImage}
                onClick={share}
              >
                Share PDF
              </button>
            ) : null}
          </div>
          <p className={styles.altDownload}>
            Need a picture instead?{" "}
            <button
              type="button"
              className={styles.linkButton}
              disabled={!fontsReady || !logoImage}
              onClick={() => download("jpg")}
            >
              Download as JPEG image
            </button>
          </p>
          <p className={styles.statusMessage} aria-live="polite">
            {logoFailed
              ? "The clinic logo couldn't be loaded. Reload the page before creating a report."
              : status}
          </p>

        </div>
        <canvas
          ref={previewRef}
          className={styles.preview}
          role="img"
          aria-label="Preview of the hearing test report"
        />
      </aside>
    </div>
  );
}
