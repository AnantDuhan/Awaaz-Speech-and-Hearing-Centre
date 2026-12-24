"use client";

import { useEffect, useRef, useState } from "react";
import { drawReport, type ReportData } from "@/lib/renderReport";
import styles from "./HearingReportTool.module.css";
import { canShareFiles, CLINIC, makeReportFile, saveFile, shareFile, useReportAssets } from "./reportFiles";

/** A saved report, drawn exactly as printed, with the same PDF, JPEG and share buttons as the tool. */
export function ReportViewer({ data }: { data: ReportData }) {
  const { assets, logoFailed } = useReportAssets();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("");
  const [canShare] = useState(canShareFiles);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!assets || !canvas) return;
    drawReport(canvas, data, CLINIC, { scale: 1, fontFamily: assets.fontFamily }, assets.logoImage);
  }, [assets, data]);

  const download = async (format: "pdf" | "jpg") => {
    const file = assets ? await makeReportFile(data, format, assets) : null;
    if (!file) {
      setStatus("Sorry, the report couldn't be created in this browser.");
      return;
    }
    saveFile(file);
    setStatus(`Saved ${file.name}`);
  };

  const share = async () => {
    const file = assets ? await makeReportFile(data, "pdf", assets) : null;
    if (!file) return;
    const result = await shareFile(file);
    if (result === "shared") setStatus("Shared.");
    else if (result === "failed") setStatus("Sharing didn't work — download the PDF instead.");
  };

  return (
    <div className={styles.previewColumn} style={{ position: "static" }}>
      <div className={styles.actions}>
        <button type="button" className={`${styles.secondary}`} style={{ borderColor: "var(--navy)" }} disabled={!assets} onClick={() => download("pdf")}>
          Download PDF
        </button>
        {canShare ? (
          <button type="button" className={styles.secondary} disabled={!assets} onClick={share}>
            Share PDF
          </button>
        ) : null}
        <button type="button" className={styles.linkButton} disabled={!assets} onClick={() => download("jpg")}>
          JPEG image
        </button>
      </div>
      <p className={styles.statusMessage} aria-live="polite">
        {logoFailed ? "The clinic logo couldn't be loaded. Reload the page." : status}
      </p>
      <canvas ref={canvasRef} className={styles.preview} role="img" aria-label="The saved report, as printed" />
    </div>
  );
}
