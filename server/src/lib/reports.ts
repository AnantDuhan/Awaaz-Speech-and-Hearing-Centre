import {
  calculateHearingDegrees,
  describeHearingLoss,
  type LossType,
  type Thresholds,
} from "../shared/audiometry";
import type { ReportPayload } from "./validation";

/**
 * PTA and degree per ear, worked out exactly as the printed report does: the
 * audiologist's chosen degree if there is one, otherwise the one from the PTA.
 */
export function summarize(data: ReportPayload) {
  const pta = calculateHearingDegrees(data.thresholds as unknown as Thresholds);
  const band = (ear: "right" | "left") => {
    const result = pta[ear];
    return data.degree[ear] || (result.ok ? result.degree : null);
  };
  return {
    ptaRight: pta.right.ok ? pta.right.value : null,
    ptaLeft: pta.left.ok ? pta.left.value : null,
    bandRight: band("right"),
    bandLeft: band("left"),
    typeRight: data.lossType.right,
    typeLeft: data.lossType.left,
  };
}

/** The degree line as printed on the report, e.g. "Mild Mixed Hearing Loss". */
export const printedDegree = (band: string | null, type: string) =>
  band ? describeHearingLoss(band, type as LossType) : null;

/**
 * Report numbers in the report tool's format, AWZ-YYMMDD-HHMM in India time.
 * Two reports started in the same minute get -2, -3… (added by the caller).
 */
export function baseReportNo(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `AWZ-${two(ist.getUTCFullYear() % 100)}${two(ist.getUTCMonth() + 1)}${two(ist.getUTCDate())}-${two(
    ist.getUTCHours(),
  )}${two(ist.getUTCMinutes())}`;
}

/** Today's date in India as YYYY-MM-DD. */
export function todayInIndia(now = new Date()) {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
