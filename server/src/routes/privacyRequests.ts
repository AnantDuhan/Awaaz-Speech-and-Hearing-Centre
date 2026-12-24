import { Router } from "express";
import { and, asc, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import type { Ctx } from "../context";
import { auditLog, patients, privacyRequests, reports } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, notFound, parse } from "../lib/http";
import { createPrivacyRequest, deletePatient, likePattern, listPrivacyRequests, updatePrivacyRequest } from "../lib/validation";
import { idParam, page, requirePatient } from "./helpers";

export function privacyRequestsRouter({ db }: Ctx) {
  const router = Router();

  router.get("/", async (req, res) => {
    const query = parse(listPrivacyRequests, req.query);
    const filters: SQL[] = [];
    if (query.status) filters.push(eq(privacyRequests.status, query.status));
    if (query.type) filters.push(eq(privacyRequests.type, query.type));
    if (query.q) {
      const pattern = likePattern(query.q);
      filters.push(
        or(
          ilike(privacyRequests.requesterName, pattern),
          ilike(privacyRequests.requesterContact, pattern),
          ilike(patients.name, pattern),
          ilike(patients.crNo, pattern),
        )!,
      );
    }
    const where = filters.length ? and(...filters) : undefined;
    const [items, [{ total }]] = await Promise.all([
      db
        .select({
          id: privacyRequests.id,
          patientId: privacyRequests.patientId,
          patientName: patients.name,
          patientCrNo: patients.crNo,
          type: privacyRequests.type,
          status: privacyRequests.status,
          requesterName: privacyRequests.requesterName,
          requesterContact: privacyRequests.requesterContact,
          requesterRelation: privacyRequests.requesterRelation,
          description: privacyRequests.description,
          resolutionNote: privacyRequests.resolutionNote,
          receivedAt: privacyRequests.receivedAt,
          resolvedAt: privacyRequests.resolvedAt,
          createdBy: privacyRequests.createdBy,
          updatedBy: privacyRequests.updatedBy,
        })
        .from(privacyRequests)
        .leftJoin(patients, eq(patients.id, privacyRequests.patientId))
        .where(where)
        .orderBy(asc(privacyRequests.status), desc(privacyRequests.receivedAt))
        .limit(page(query).limit)
        .offset(page(query).offset),
      db
        .select({ total: count() })
        .from(privacyRequests)
        .leftJoin(patients, eq(patients.id, privacyRequests.patientId))
        .where(where),
    ]);
    res.json({ items, page: query.page, pageSize: query.pageSize, total });
  });

  router.post("/", async (req, res) => {
    const body = parse(createPrivacyRequest, req.body);
    if (body.patientId) await requirePatient(db, body.patientId);
    const [created] = await db
      .insert(privacyRequests)
      .values({ ...body, patientId: body.patientId ?? null, createdBy: req.user!.id, updatedBy: req.user!.id })
      .returning();
    await audit(db, req, {
      action: "privacy_request.create",
      entity: "privacy_request",
      entityId: created.id,
      details: { type: created.type, patientId: created.patientId },
    });
    res.status(201).json({ request: created });
  });

  router.patch("/:id", async (req, res) => {
    const body = parse(updatePrivacyRequest, req.body);
    const id = idParam(req, "id", "Privacy request");
    const [request] = await db.select().from(privacyRequests).where(eq(privacyRequests.id, id)).limit(1);
    if (!request) throw notFound("Privacy request");

    const nextStatus = body.status ?? request.status;
    const resolutionNote = body.resolutionNote ?? request.resolutionNote;
    const resolved = nextStatus === "completed" || nextStatus === "declined";
    if (resolved && resolutionNote.trim().length < 5) {
      throw new HttpError(400, "Add a resolution note before completing or declining a request.");
    }
    if (request.type === "erasure" && request.patientId && nextStatus === "completed" && !body.erasePatient) {
      throw new HttpError(400, "Completing this erasure request also requires confirming patient-record deletion.");
    }
    if (body.erasePatient && (request.type !== "erasure" || nextStatus !== "completed" || !request.patientId)) {
      throw new HttpError(400, "Only a linked erasure request can erase a patient when completed.");
    }

    if (body.erasePatient) {
      const patient = await requirePatient(db, request.patientId!);
      if (patient.retentionHold) throw new HttpError(409, "This patient has an active legal hold. Release it before erasure.");
      const deleteInput = parse(deletePatient, { reason: resolutionNote });
      await db.transaction(async (tx) => {
        const [{ reportCount }] = await tx.select({ reportCount: count() }).from(reports).where(eq(reports.patientId, patient.id));
        const [deleted] = await tx
          .delete(patients)
          .where(and(eq(patients.id, patient.id), eq(patients.retentionHold, false)))
          .returning({ id: patients.id });
        if (!deleted) throw new HttpError(409, "This patient has an active legal hold. Release it before erasure.");
        const [updated] = await tx
          .update(privacyRequests)
          .set({
            status: "completed",
            patientId: null,
            resolutionNote: deleteInput.reason,
            resolvedAt: new Date(),
            updatedBy: req.user!.id,
            updatedAt: new Date(),
          })
          .where(eq(privacyRequests.id, request.id))
          .returning();
        await audit(tx, req, {
          action: "patient.erase",
          entity: "patient",
          entityId: patient.id,
          details: { reason: deleteInput.reason, reportsErased: reportCount, privacyRequestId: request.id },
        });
        await audit(tx, req, {
          action: "privacy_request.update",
          entity: "privacy_request",
          entityId: request.id,
          details: { status: updated.status, erasedPatient: true },
        });
      });
      res.json({ request: { ...request, patientId: null, status: "completed", resolutionNote, resolvedAt: new Date() } });
      return;
    }

    const updates = {
      ...(body.status === undefined ? {} : { status: body.status }),
      ...(body.resolutionNote === undefined ? {} : { resolutionNote: body.resolutionNote }),
    };
    const [updated] = await db
      .update(privacyRequests)
      .set({
        ...updates,
        status: nextStatus,
        resolutionNote,
        resolvedAt: resolved ? (request.resolvedAt ?? new Date()) : null,
        updatedBy: req.user!.id,
        updatedAt: new Date(),
      })
      .where(eq(privacyRequests.id, request.id))
      .returning();
    await audit(db, req, {
      action: "privacy_request.update",
      entity: "privacy_request",
      entityId: request.id,
      details: { status: updated.status },
    });
    res.json({ request: updated });
  });

  return router;
}
