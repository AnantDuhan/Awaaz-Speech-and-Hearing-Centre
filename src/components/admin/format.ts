import { describeHearingLoss, formatDb, type LossType } from "@/lib/audiometry";
import type { Role } from "@/lib/staffApi";

const INDIA = "Asia/Kolkata";

/** "2026-12-24" → "24 Dec 2026". */
export function formatDay(isoDate: string | null | undefined) {
  if (!isoDate) return "—";
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A timestamp in India time: "24 Dec 2026, 10:42". */
export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: INDIA,
  });
}

/** Just the time in India: "10:42". */
export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: INDIA });
}

/** Today's date in India as YYYY-MM-DD. */
export function todayInIndia() {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

/** Age from a date of birth, as the report prints it: "7" (years), or "18 months" under two. */
export function ageFromBirth(dateOfBirth: string | null, on = todayInIndia()) {
  if (!dateOfBirth) return "";
  const [by, bm, bd] = dateOfBirth.split("-").map(Number);
  const [ty, tm, td] = on.split("-").map(Number);
  let months = (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0);
  if (months < 0) months = 0;
  return months < 24 ? `${months} month${months === 1 ? "" : "s"}` : String(Math.floor(months / 12));
}

/** "Male · 7 years" for lists. */
export function sexAndAge(sex: string, dateOfBirth: string | null) {
  const age = ageFromBirth(dateOfBirth);
  const ageText = age && /^\d+$/.test(age) ? `${age} years` : age;
  return [sex, ageText].filter(Boolean).join(" · ") || "—";
}

/** The degree line as printed, from the server's band and type. */
export const printedDegree = (band: string | null, type: string) =>
  band ? describeHearingLoss(band, type as LossType) : null;

export const ptaText = (pta: number | null) => (pta === null ? "—" : `${formatDb(pta)} dB`);

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", audiologist: "Audiologist", frontdesk: "Front desk" };

export const canSignOff = (role: Role) => role === "admin" || role === "audiologist";

/** Initials for the round name badges: "Ishaan Verma" → "IV". */
export function initials(name: string) {
  const parts = name.replace(/^(mr|mrs|ms|miss|dr|mohd)\.?\s+/i, "").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

const WORDS = [
  "tulsi", "river", "kite", "mango", "lotus", "cedar", "pearl", "amber", "maple", "falcon", "jasmine", "monsoon",
  "garden", "lantern", "meadow", "pebble", "saffron", "silver", "sunrise", "thunder", "valley", "willow", "harbor",
  "orchid", "comet", "breeze", "canyon", "ember", "glacier", "island", "jungle", "nectar",
];

/** A temporary password that's easy to read out: "tulsi-river-48-kite". */
export function temporaryPassword() {
  const random = new Uint32Array(4);
  crypto.getRandomValues(random);
  const word = (n: number) => WORDS[n % WORDS.length];
  return `${word(random[0])}-${word(random[1])}-${String(random[2] % 90 + 10)}-${word(random[3])}`;
}
