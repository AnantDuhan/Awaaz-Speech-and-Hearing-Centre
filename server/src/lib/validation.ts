import { z } from "zod";
import { ALL_FREQUENCIES, BC_FREQUENCIES, DEGREE_BANDS, LOSS_TYPES, MAX_DB, MIN_DB } from "../shared/audiometry";

const text = (max: number) => z.string().trim().max(max);
const isoDate = z.iso.date();

/* ---------------- report content (the report tool's data) ---------------- */

const point = z
  .object({
    value: z.string().trim().max(5),
    status: z.enum(["", "masked", "nr", "masked-nr"]),
  })
  .refine((p) => p.value === "" || (Number.isFinite(Number(p.value)) && Number(p.value) >= MIN_DB && Number(p.value) <= MAX_DB), {
    message: `Thresholds must be numbers from ${MIN_DB} to ${MAX_DB} dB HL.`,
  });

const keys = (frequencies: number[]) => frequencies.map(String) as [string, ...string[]];
const side = z.object({
  ac: z.partialRecord(z.enum(keys(ALL_FREQUENCIES)), point),
  bc: z.partialRecord(z.enum(keys(BC_FREQUENCIES)), point),
});

const degreeChoice = z.union([z.literal(""), z.enum(DEGREE_BANDS.map((band) => band.label) as [string, ...string[]])], {
  error: `Pick a degree from the clinic's scale: ${DEGREE_BANDS.map((band) => band.label).join(", ")}, or leave it empty.`,
});
const lossType = z.enum(LOSS_TYPES, { error: "Type of hearing loss is Conductive, Mixed, Sensorineural, or empty." });

/** The content of one report version: what the report tool fills in and prints. */
export const reportPayload = z.object({
  patient: z.object({
    name: text(80).min(1, "Patient's name is required."),
    age: text(20).default(""),
    sex: text(20).default(""),
    doctorName: text(50).default(""),
    mobile: text(20).default(""),
    address: text(160).default(""),
  }),
  scaleId: z.literal("clinic").default("clinic"),
  degree: z.object({ right: degreeChoice, left: degreeChoice }),
  lossType: z.object({ right: lossType, left: lossType }),
  thresholds: z.object({ right: side, left: side }),
  audiologist: z.object({
    name: text(60).min(1),
    qualification: text(60).default(""),
    registration: text(40).default(""),
  }),
});
export type ReportPayload = z.infer<typeof reportPayload>;

const reportNo = z
  .string()
  .trim()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,29}$/, "Report numbers use capital letters, digits and dashes, like AWZ-261222-1657.");

export const createReport = z.object({
  patientId: z.uuid(),
  branchId: z.uuid().nullable().optional(),
  testDate: isoDate,
  reportNo: reportNo.optional(),
  data: reportPayload,
});

export const updateDraft = z
  .object({ branchId: z.uuid().nullable().optional(), testDate: isoDate.optional(), data: reportPayload.optional() })
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to change." });

export const amendReport = z.object({
  data: reportPayload,
  testDate: isoDate.optional(),
  reason: text(300).min(5, "Say briefly why the report is being corrected."),
});

export const listReports = z.object({
  q: text(80).optional(),
  patientId: z.uuid().optional(),
  branchId: z.uuid().optional(),
  status: z.enum(["draft", "final"]).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/* ---------------- patients ---------------- */

const patientFields = {
  name: text(80).min(1, "Patient's name is required."),
  sex: z.enum(["", "Male", "Female", "Other"]).default(""),
  dateOfBirth: isoDate.nullable().optional(),
  mobile: z
    .string()
    .trim()
    .regex(/^[0-9+\- ]{0,20}$/, "Mobile numbers use digits, spaces, + and - only.")
    .default(""),
  address: text(200).default(""),
  homeBranchId: z.uuid().nullable().optional(),
  guardianName: text(80).default(""),
  guardianRelation: text(40).default(""),
  consentBy: z.enum(["self", "guardian"]),
  notes: text(1000).default(""),
};

const guardianNamed = (body: { consentBy?: string; guardianName?: string }) =>
  body.consentBy !== "guardian" || Boolean(body.guardianName);
const guardianMessage = { message: "Add the parent or guardian's name when they give consent.", path: ["guardianName"] };

export const createPatient = z.object(patientFields).refine(guardianNamed, guardianMessage);
export const updatePatient = z
  .object(patientFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to change." });

export const listPatients = z.object({
  q: text(80).optional(),
  branchId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const deletePatient = z.object({ reason: text(300).min(5, "Say why the patient's data is being erased.") });

/* ---------------- appointments, privacy requests and retention ---------------- */

const appointmentTime = z.iso.datetime({ offset: true });
export const createAppointment = z.object({
  patientId: z.uuid(),
  branchId: z.uuid().optional(),
  assignedTo: z.uuid().nullable().optional(),
  startsAt: appointmentTime,
  durationMinutes: z.number().int().min(15).max(240).default(45),
  notes: text(1000).default(""),
});
export const updateAppointment = z
  .object({
    startsAt: appointmentTime.optional(),
    assignedTo: z.uuid().nullable().optional(),
    durationMinutes: z.number().int().min(15).max(240).optional(),
    status: z.enum(["scheduled", "completed", "cancelled", "no_show"]).optional(),
    notes: text(1000).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to change." });
export const listAppointments = z.object({
  q: text(80).optional(),
  branchId: z.uuid().optional(),
  patientId: z.uuid().optional(),
  status: z.enum(["scheduled", "completed", "cancelled", "no_show"]).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const listAssignees = z.object({ branchId: z.uuid() });
export const createPrivacyRequest = z.object({
  patientId: z.uuid().nullable().optional(),
  type: z.enum(["access", "correction", "erasure", "complaint"]),
  requesterName: text(80).min(1),
  requesterContact: text(120).default(""),
  requesterRelation: text(80).default(""),
  description: text(2000).default(""),
});
export const listPrivacyRequests = z.object({
  q: text(80).optional(),
  type: z.enum(["access", "correction", "erasure", "complaint"]).optional(),
  status: z.enum(["received", "in_progress", "completed", "declined"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const updatePrivacyRequest = z
  .object({
    status: z.enum(["received", "in_progress", "completed", "declined"]).optional(),
    resolutionNote: text(1000).optional(),
    erasePatient: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to change." });
export const retentionReview = z.object({
  held: z.boolean(),
  reason: text(300).min(5, "Give a reason for placing or releasing the legal hold."),
});
export const listRetention = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/* ---------------- staff, branches, sign-in ---------------- */

const password = z.string().min(10, "Passwords need at least 10 characters.").max(200);
const role = z.enum(["admin", "audiologist", "frontdesk"]);

export const login = z.object({
  email: z.string().trim().max(200),
  password: z.string().max(200),
  mfaCode: z.string().trim().max(32).optional(),
});
export const mfaCode = z.object({ code: z.string().trim().max(32) });
export const changePassword = z.object({ currentPassword: z.string().max(200), newPassword: password });

export const createUser = z.object({
  name: text(80).min(1),
  email: z.email().max(200),
  role,
  branchId: z.uuid().nullable().optional(),
  temporaryPassword: password,
});
export const updateUser = z
  .object({ name: text(80).min(1), role, branchId: z.uuid().nullable(), active: z.boolean() })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to change." });
export const resetPassword = z.object({ temporaryPassword: password });

export const branchInput = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Z]{2,6}$/, "Branch codes are 2–6 capital letters, like KSP."),
  name: text(80).min(1),
  address: text(200).default(""),
  active: z.boolean().default(true),
});
export const branchUpdate = branchInput.partial();

export const listAudit = z.object({
  userId: z.uuid().optional(),
  entity: text(40).optional(),
  entityId: text(80).optional(),
  action: text(60).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

/** Escapes % and _ so a search for "50%" doesn't match everything. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;
