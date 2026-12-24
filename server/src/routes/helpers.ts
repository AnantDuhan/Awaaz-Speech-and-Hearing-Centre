import type { Request } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Executor } from "../db/client";
import { branches, patients, reports, users } from "../db/schema";
import { notFound } from "../lib/http";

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
export const publicUser = (user: UserRow) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  branchId: user.branchId,
  active: user.active,
  mustChangePassword: user.mustChangePassword,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
});

export const page = (input: { page: number; pageSize: number }) => ({
  limit: input.pageSize,
  offset: (input.page - 1) * input.pageSize,
});
