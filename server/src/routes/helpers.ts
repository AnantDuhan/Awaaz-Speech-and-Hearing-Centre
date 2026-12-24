import type { Request } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Executor } from "../db/client";
import { branches, patients, reports, users } from "../db/schema";
import { HttpError, notFound } from "../lib/http";

/** The :id route parameter; anything that isn't a UUID is simply "not found". */
export function idParam(req: Request, name = "id", what = "Record") {
  const value = req.params[name];
  if (!z.uuid().safeParse(value).success) throw notFound(what);
  return value as string;
}

export async function requireBranch(db: Executor, id: string) {
  const [row] = await db.select().from(branches).where(eq(branches.id, id)).limit(1);
  if (!row) throw notFound("Branch");
  return row;
}

export async function requirePatient(db: Executor, id: string) {
  const [row] = await db.select().from(patients).where(eq(patients.id, id)).limit(1);
  if (!row) throw notFound("Patient");
  return row;
}

/** Admins may choose any branch; other staff are bound to their assigned branch. */
export function branchForUser(req: Request, requestedBranchId?: string | null) {
  const user = req.user!;
  if (user.role === "admin") return requestedBranchId ?? null;
  if (!user.branchId) {
    throw new HttpError(403, "Ask an admin to assign you to a branch before accessing patient records.", "branch_assignment_required");
  }
  if (requestedBranchId && requestedBranchId !== user.branchId) {
    throw new HttpError(403, "Your account can only access its assigned branch.", "branch_access_denied");
  }
  return user.branchId;
}

export function assertPatientBranch(req: Request, patient: { homeBranchId: string | null }) {
  if (req.user!.role === "admin") return;
  const branchId = branchForUser(req);
  if (patient.homeBranchId !== branchId) throw notFound("Patient");
}

export function assertReportBranch(req: Request, report: { branchId: string | null }) {
  if (req.user!.role === "admin") return;
  const branchId = branchForUser(req);
  if (report.branchId !== branchId) throw notFound("Report");
}

export async function requireReportForUser(db: Executor, req: Request, id: string) {
  const report = await requireReport(db, id);
  assertReportBranch(req, report);
  const patient = await requirePatient(db, report.patientId);
  assertPatientBranch(req, patient);
  return report;
}

export async function requireReport(db: Executor, id: string) {
  const [row] = await db.select().from(reports).where(eq(reports.id, id)).limit(1);
  if (!row) throw notFound("Report");
  return row;
}

export async function requireUser(db: Executor, id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!row) throw notFound("Staff member");
  return row;
}

type UserRow = typeof users.$inferSelect;
/** A staff member as the API shows them: never the password hash. */
export const publicUser = (user: UserRow, mfaVerificationRequired?: boolean) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  branchId: user.branchId,
  active: user.active,
  mustChangePassword: user.mustChangePassword,
  mfaEnabled: user.mfaEnabledAt !== null,
  mfaEnrollmentRequired: (user.role === "admin" || user.role === "audiologist") && user.mfaEnabledAt === null,
  ...(mfaVerificationRequired === undefined ? {} : { mfaVerificationRequired }),
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
});

export const page = (input: { page: number; pageSize: number }) => ({
  limit: input.pageSize,
  offset: (input.page - 1) * input.pageSize,
});
