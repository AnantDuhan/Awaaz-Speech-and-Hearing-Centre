"use client";

import { useEffect, useState } from "react";
import { LOGO_IMAGE } from "@/components/Logo";
import { site } from "@/content/site";
import { jpegToPdf } from "@/lib/pdf";
import { type ClinicInfo, drawReport, formatDate, type ReportData } from "@/lib/renderReport";

// Letterhead for the printed report, copied from the clinic's own audiogram form.
export const CLINIC: ClinicInfo = {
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

export type ReportAssets = { fontFamily: string; logoImage: HTMLImageElement };

/**
 * The site font and the clinic logo. The report waits for both, so it never
 * renders in a fallback font or without its letterhead picture.
 */
export function useReportAssets() {
  const [fontFamily] = useState(() => getComputedStyle(document.body).fontFamily || "system-ui, sans-serif");
  const [fontsReady, setFontsReady] = useState(false);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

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

  const assets: ReportAssets | null = fontsReady && logoImage ? { fontFamily, logoImage } : null;
  return { fontFamily, assets, logoFailed };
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

export const reportFileName = (data: ReportData, extension: string) =>
  `${fileSlug(data.patient.name)}-${data.testDate ? formatDate(data.testDate) : "undated"}.${extension}`;

/** Draws the A4 landscape report at 300 dpi and returns it as a PDF or JPEG file. */
export async function makeReportFile(data: ReportData, format: "pdf" | "jpg", assets: ReportAssets) {
  const canvas = document.createElement("canvas");
  drawReport(canvas, data, CLINIC, { scale: 2, fontFamily: assets.fontFamily }, assets.logoImage);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.9);
  });
  if (!blob) return null;
  if (format === "jpg") return new File([blob], reportFileName(data, "jpg"), { type: "image/jpeg" });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const pdf = jpegToPdf(bytes, canvas.width, canvas.height, {
    title: `Audiogram${data.patient.name.trim() ? ` — ${data.patient.name.trim()}` : ""}`,
    author: CLINIC.name,
  });
  return new File([pdf], reportFileName(data, "pdf"), { type: "application/pdf" });
}

/** Saves a file to the device's downloads. */
export function saveFile(file: File | Blob, name = file instanceof File ? file.name : "download") {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** True where the browser can share a PDF to other apps (phones: WhatsApp). */
export function canShareFiles() {
  try {
    return (
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [new File([""], "report.pdf", { type: "application/pdf" })] })
    );
  } catch {
    return false;
  }
}

export async function shareFile(file: File): Promise<"shared" | "cancelled" | "failed"> {
  try {
    await navigator.share({ files: [file], title: "Hearing test report" });
    return "shared";
  } catch (error) {
    return (error as DOMException)?.name === "AbortError" ? "cancelled" : "failed";
  }
}
