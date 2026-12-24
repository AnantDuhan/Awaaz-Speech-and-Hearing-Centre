import type { Request } from "express";
import type { Executor } from "../db/client";
import { auditLog } from "../db/schema";

export type AuditEntry = {
  action: string;
  entity: string;
  entityId?: string | null;
  /** Never put patient names or test results here: ids, report numbers and field names only. */
  details?: Record<string, unknown>;
  /** Who did it, when that isn't the signed-in user (e.g. at the moment of signing in). */
  actorId?: string | null;
  actorName?: string | null;
};

export async function audit(db: Executor, req: Request, entry: AuditEntry) {
  const userId = entry.actorId !== undefined ? entry.actorId : (req.user?.id ?? null);
  const userName =
    entry.actorName !== undefined ? entry.actorName : entry.actorId === undefined ? (req.user?.name ?? null) : null;
  await db.insert(auditLog).values({
    userId,
    userName,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    ip: req.ip ?? null,
    details: entry.details ?? null,
  });
}
