import { Router } from "express";
import { and, asc, count, eq, ne } from "drizzle-orm";
import type { Ctx } from "../context";
import { branches, users } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, isUniqueViolation, parse } from "../lib/http";
import { hashPassword } from "../lib/passwords";
import { destroyUserSessions } from "../lib/sessions";
import { createUser, resetPassword, updateUser } from "../lib/validation";
import { idParam, publicUser, requireBranch, requireUser } from "./helpers";

/** Staff accounts. Mounted behind requireRole("admin"). */
export function usersRouter({ db }: Ctx) {
  const router = Router();

  router.get("/", async (_req, res) => {
    const rows = await db
      .select({ user: users, branchName: branches.name })
      .from(users)
      .leftJoin(branches, eq(branches.id, users.branchId))
      .orderBy(asc(users.name));
    res.json({ items: rows.map((row) => ({ ...publicUser(row.user), branchName: row.branchName })) });
  });

  router.post("/", async (req, res) => {
    const body = parse(createUser, req.body);
    if (body.role !== "admin" && !body.branchId) {
      throw new HttpError(400, "Assign front desk and audiologist accounts to a branch.");
    }
    if (body.branchId) await requireBranch(db, body.branchId);
    try {
      const [created] = await db
        .insert(users)
        .values({
          name: body.name,
          email: body.email.toLowerCase(),
          role: body.role,
          branchId: body.branchId ?? null,
          passwordHash: await hashPassword(body.temporaryPassword),
          mustChangePassword: true,
        })
        .returning();
      await audit(db, req, { action: "user.create", entity: "user", entityId: created.id, details: { role: created.role } });
      res.status(201).json({ user: publicUser(created) });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "A staff member with this email already exists.");
      throw error;
    }
  });

  router.patch("/:id", async (req, res) => {
    const body = parse(updateUser, req.body);
    const target = await requireUser(db, idParam(req, "id", "Staff member"));
    const nextRole = body.role ?? target.role;
    const nextBranchId = body.branchId === undefined ? target.branchId : body.branchId;
    if (nextRole !== "admin" && !nextBranchId) {
      throw new HttpError(400, "Assign front desk and audiologist accounts to a branch.");
    }
    const losesAdmin = body.active === false || (body.role !== undefined && body.role !== "admin");

    if (target.id === req.user!.id && losesAdmin) {
      throw new HttpError(400, "You can't deactivate yourself or remove your own admin role.");
    }
    if (target.role === "admin" && losesAdmin) {
      const [{ others }] = await db
        .select({ others: count() })
        .from(users)
        .where(and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, target.id)));
      if (others === 0) throw new HttpError(400, "There must always be at least one active admin.");
    }
    if (body.branchId) await requireBranch(db, body.branchId);

    const [updated] = await db
      .update(users)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(users.id, target.id))
      .returning();
    if (body.active === false || (body.role !== undefined && body.role !== target.role)) {
      await destroyUserSessions(db, target.id);
    }
    await audit(db, req, { action: "user.update", entity: "user", entityId: target.id, details: { fields: Object.keys(body) } });
    res.json({ user: publicUser(updated) });
  });

  router.delete("/:id", async (req, res) => {
    const target = await requireUser(db, idParam(req, "id", "Staff member"));
    if (target.id === req.user!.id) throw new HttpError(400, "You can't delete your own staff account.");

    await db.transaction(async (tx) => {
      if (target.role === "admin" && target.active) {
        const [{ others }] = await tx
          .select({ others: count() })
          .from(users)
          .where(and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, target.id)));
        if (others === 0) throw new HttpError(400, "There must always be at least one active admin.");
      }

      await tx.delete(users).where(eq(users.id, target.id));
      await audit(tx, req, {
        action: "user.delete",
        entity: "user",
        entityId: target.id,
        details: { role: target.role },
      });
    });

    res.status(204).end();
  });

  router.post("/:id/reset-password", async (req, res) => {
    const body = parse(resetPassword, req.body);
    const target = await requireUser(db, idParam(req, "id", "Staff member"));
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(body.temporaryPassword), mustChangePassword: true, updatedAt: new Date() })
      .where(eq(users.id, target.id));
    await destroyUserSessions(db, target.id);
    await audit(db, req, { action: "user.reset_password", entity: "user", entityId: target.id });
    res.status(204).end();
  });

  router.post("/:id/reset-mfa", async (req, res) => {
    const target = await requireUser(db, idParam(req, "id", "Staff member"));
    if (target.id === req.user!.id) throw new HttpError(400, "Ask another admin to reset your multi-factor authentication.");
    if (target.role !== "admin" && target.role !== "audiologist") {
      throw new HttpError(400, "Multi-factor authentication is not required for this role.");
    }
    await db
      .update(users)
      .set({
        mfaSecretEncrypted: null,
        mfaEnabledAt: null,
        mfaLastCounter: null,
        mfaRecoveryHashes: [],
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id));
    await destroyUserSessions(db, target.id);
    await audit(db, req, { action: "user.mfa_reset", entity: "user", entityId: target.id });
    res.status(204).end();
  });

  return router;
}
