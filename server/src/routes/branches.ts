import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import type { Ctx } from "../context";
import { branches } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, isUniqueViolation, parse } from "../lib/http";
import { branchInput, branchUpdate } from "../lib/validation";
import { requireRole } from "../middleware/auth";
import { branchForUser, idParam, requireBranch } from "./helpers";

export function branchesRouter({ db }: Ctx) {
  const router = Router();

  router.get("/", async (req, res) => {
    const branchId = branchForUser(req);
    res.json({
      items: await db
        .select()
        .from(branches)
        .where(branchId ? eq(branches.id, branchId) : undefined)
        .orderBy(asc(branches.createdAt)),
    });
  });

  router.post("/", requireRole("admin"), async (req, res) => {
    const body = parse(branchInput, req.body);
    try {
      const [created] = await db.insert(branches).values(body).returning();
      await audit(db, req, { action: "branch.create", entity: "branch", entityId: created.id, details: { code: created.code } });
      res.status(201).json({ branch: created });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "Another branch already uses this code.");
      throw error;
    }
  });

  router.patch("/:id", requireRole("admin"), async (req, res) => {
    const body = parse(branchUpdate, req.body);
    const branch = await requireBranch(db, idParam(req, "id", "Branch"));
    try {
      const [updated] = await db.update(branches).set(body).where(eq(branches.id, branch.id)).returning();
      await audit(db, req, { action: "branch.update", entity: "branch", entityId: branch.id, details: { fields: Object.keys(body) } });
      res.json({ branch: updated });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "Another branch already uses this code.");
      throw error;
    }
  });

  return router;
}
