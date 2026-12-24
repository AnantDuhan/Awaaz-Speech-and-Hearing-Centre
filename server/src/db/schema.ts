import {
  bigserial,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { ReportPayload } from "../lib/validation";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/** admin: everything. audiologist: patients and reports, can sign off. frontdesk: patients and drafts. */
export const staffRole = pgEnum("staff_role", ["admin", "audiologist", "frontdesk"]);
export const reportStatus = pgEnum("report_status", ["draft", "final"]);
export const appointmentStatus = pgEnum("appointment_status", ["scheduled", "completed", "cancelled", "no_show"]);
export const privacyRequestType = pgEnum("privacy_request_type", ["access", "correction", "erasure", "complaint"]);
export const privacyRequestStatus = pgEnum("privacy_request_status", ["received", "in_progress", "completed", "declined"]);

export const branches = pgTable("branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** Always stored in lower case. */
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: staffRole("role").notNull(),
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  mfaSecretEncrypted: text("mfa_secret_encrypted"),
  mfaEnabledAt: timestamp("mfa_enabled_at", { withTimezone: true }),
  mfaLastCounter: integer("mfa_last_counter"),
  mfaRecoveryHashes: jsonb("mfa_recovery_hashes").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 of the cookie token. The token itself is never stored. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    mfaVerified: boolean("mfa_verified").notNull().default(false),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const patients = pgTable(
  "patients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Clinic registration number from the paper register (C.R. No.), if any. */
    crNo: text("cr_no")
      .notNull()
      .unique()
      .default(sql`'CR-' || lpad(nextval('patients_cr_no_seq')::text, 6, '0')`),
    name: text("name").notNull(),
    sex: text("sex").notNull().default(""),
    dateOfBirth: date("date_of_birth"),
    mobile: text("mobile").notNull().default(""),
    address: text("address").notNull().default(""),
    homeBranchId: uuid("home_branch_id").references(() => branches.id, { onDelete: "set null" }),
    guardianName: text("guardian_name").notNull().default(""),
    guardianRelation: text("guardian_relation").notNull().default(""),
    /** Who agreed to the privacy notice: the patient ("self") or a parent/guardian. */
    consentBy: text("consent_by").notNull(),
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull().defaultNow(),
    noticeVersion: text("notice_version").notNull(),
    notes: text("notes").notNull().default(""),
    retentionHold: boolean("retention_hold").notNull().default(false),
    retentionHoldReason: text("retention_hold_reason").notNull().default(""),
    retentionHoldAt: timestamp("retention_hold_at", { withTimezone: true }),
    retentionHoldBy: uuid("retention_hold_by").references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("patients_name_idx").on(t.name), index("patients_mobile_idx").on(t.mobile)],
);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(45),
    status: appointmentStatus("status").notNull().default("scheduled"),
    notes: text("notes").notNull().default(""),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("appointments_branch_starts_idx").on(t.branchId, t.startsAt), index("appointments_patient_idx").on(t.patientId)],
);

export const privacyRequests = pgTable(
  "privacy_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id").references(() => patients.id, { onDelete: "set null" }),
    type: privacyRequestType("type").notNull(),
    status: privacyRequestStatus("status").notNull().default("received"),
    requesterName: text("requester_name").notNull(),
    requesterContact: text("requester_contact").notNull().default(""),
    requesterRelation: text("requester_relation").notNull().default(""),
    description: text("description").notNull().default(""),
    resolutionNote: text("resolution_note").notNull().default(""),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("privacy_requests_status_idx").on(t.status, t.receivedAt), index("privacy_requests_patient_idx").on(t.patientId)],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportNo: text("report_no").notNull().unique(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    status: reportStatus("status").notNull().default("draft"),
    testDate: date("test_date").notNull(),
    currentVersion: integer("current_version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    finalizedBy: uuid("finalized_by").references(() => users.id, { onDelete: "set null" }),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  },
  (t) => [index("reports_patient_idx").on(t.patientId), index("reports_test_date_idx").on(t.testDate)],
);

/**
 * Every version of a report's content. A draft edits version 1 in place; once a
 * report is final it never changes, and a correction adds a new version with a reason.
 */
export const reportVersions = pgTable(
  "report_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    /** The report tool's data: patient details as printed, thresholds, degree, type, audiologist. */
    data: jsonb("data").$type<ReportPayload>().notNull(),
    // Worked out by the server from `data`, for lists and statistics.
    ptaRight: doublePrecision("pta_right"),
    ptaLeft: doublePrecision("pta_left"),
    bandRight: text("band_right"),
    bandLeft: text("band_left"),
    typeRight: text("type_right").notNull().default(""),
    typeLeft: text("type_left").notNull().default(""),
    /** Why this version was made (required for corrections to a final report). */
    reason: text("reason").notNull().default(""),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("report_versions_report_version_idx").on(t.reportId, t.version)],
);

/** Who did what and when. Never edited or deleted through the API; keep at least a year. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    // Keep these snapshots even after the staff account is removed.
    userId: uuid("user_id"),
    userName: text("user_name"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    ip: text("ip"),
    details: jsonb("details").$type<Record<string, unknown>>(),
  },
  (t) => [index("audit_at_idx").on(t.at), index("audit_entity_idx").on(t.entity, t.entityId)],
);

export type StaffRole = (typeof staffRole.enumValues)[number];
