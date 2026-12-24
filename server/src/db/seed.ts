import { eq } from "drizzle-orm";
import { hashPassword } from "../lib/passwords";
import type { Db } from "./client";
import { branches, users } from "./schema";

/** The clinic's branches, as printed on the report letterhead. */
export const CLINIC_BRANCHES = [
  { code: "KSP", name: "Kashipur (Main Branch)", address: "Old Avas Vikas, Kashipur (U.S. Nagar), Uttarakhand" },
  { code: "JSP", name: "Jaspur", address: "Jaspur (U.S. Nagar), Uttarakhand" },
  { code: "BZP", name: "Bazpur", address: "Bazpur (U.S. Nagar), Uttarakhand" },
  { code: "RMN", name: "Ramnagar", address: "Ramnagar (Nainital), Uttarakhand" },
];

/** Adds any missing branches, in order. Returns the codes added. */
export async function seedBranches(db: Db) {
  const added: string[] = [];
  for (const branch of CLINIC_BRANCHES) {
    const rows = await db.insert(branches).values(branch).onConflictDoNothing({ target: branches.code }).returning();
    if (rows.length) added.push(branch.code);
  }
  return added;
}

/** Creates the first admin if there's no admin yet. Returns false if one already exists. */
export async function seedFirstAdmin(db: Db, admin: { name: string; email: string; password: string }) {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  if (existing) return false;
  const [main] = await db.select({ id: branches.id }).from(branches).where(eq(branches.code, "KSP")).limit(1);
  await db.insert(users).values({
    name: admin.name,
    email: admin.email.toLowerCase(),
    role: "admin",
    branchId: main?.id ?? null,
    passwordHash: await hashPassword(admin.password),
    mustChangePassword: true,
  });
  return true;
}
