import { Router } from "express";
import { and, count, desc, eq, gte, lt, type SQL } from "drizzle-orm";
import type { Ctx } from "../context";
import { auditLog } from "../db/schema";
import { parse } from "../lib/http";
import { listAudit } from "../lib/validation";
import { page } from "./helpers";

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Read-only view of the audit log. Mounted behind requireRole("admin"). */
export function auditRouter({ db }: Ctx) {
  const router = Router();

  router.get("/", async (req, res) => {
    const query = parse(listAudit, req.query);
    const filters: SQL[] = [];
    if (query.userId) filters.push(eq(auditLog.userId, query.userId));
    if (query.entity) filters.push(eq(auditLog.entity, query.entity));
    if (query.entityId) filters.push(eq(auditLog.entityId, query.entityId));
    if (query.action) filters.push(eq(auditLog.action, query.action));
    // Dates are India dates: from 00:00 IST on `from` up to the end of `to`.
    if (query.from) filters.push(gte(auditLog.at, new Date(`${query.from}T00:00:00+05:30`)));
    if (query.to) filters.push(lt(auditLog.at, new Date(`${nextDay(query.to)}T00:00:00+05:30`)));
    const where = filters.length ? and(...filters) : undefined;

    const [items, [{ total }]] = await Promise.all([
      db
        .select({
          id: auditLog.id,
          at: auditLog.at,
          action: auditLog.action,
          entity: auditLog.entity,
          entityId: auditLog.entityId,
          ip: auditLog.ip,
          details: auditLog.details,
          userId: auditLog.userId,
          userName: auditLog.userName,
        })
        .from(auditLog)
        .where(where)
        .orderBy(desc(auditLog.at), desc(auditLog.id))
        .limit(page(query).limit)
        .offset(page(query).offset),
      db.select({ total: count() }).from(auditLog).where(where),
    ]);
    res.json({ items, page: query.page, pageSize: query.pageSize, total });
  });

  return router;
}
