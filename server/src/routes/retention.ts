import { Router } from "express";
import { asc, count, eq, max, sql } from "drizzle-orm";
import type { Ctx } from "../context";
import { appointments, branches, patients, reports } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, parse } from "../lib/http";
import { listRetention, retentionReview } from "../lib/validation";
import { idParam, page, requirePatient } from "./helpers";

const reportVisits = (db: Ctx["db"]) =>
  db
    .select({ patientId: reports.patientId, lastVisit: max(reports.testDate).as("last_report_visit") })
    .from(reports)
    .groupBy(reports.patientId)
    .as("report_visits");

const completedAppointments = (db: Ctx["db"]) =>
  db
    .select({
      patientId: appointments.patientId,
      lastVisit: max(sql`(${appointments.startsAt} AT TIME ZONE 'Asia/Kolkata')::date`).as("last_completed_visit"),
    })
    .from(appointments)
    .where(eq(appointments.status, "completed"))
    .groupBy(appointments.patientId)
    .as("appointment_visits");

export function retentionRouter({ db }: Ctx) {
  const router = Router();

  router.get("/due", async (req, res) => {
    const query = parse(listRetention, req.query);
    const reportsByPatient = reportVisits(db);
    const appointmentsByPatient = completedAppointments(db);
    const lastVisit = sql<string>`greatest(
      coalesce(${reportsByPatient.lastVisit}, ${patients.createdAt}::date),
      coalesce(${appointmentsByPatient.lastVisit}, ${patients.createdAt}::date)
    )`;
    const retentionDueOn = sql<string>`(${lastVisit} + interval '10 years')::date`;
    const due = sql`${retentionDueOn} <= current_date`;
    const itemsQuery = db
      .select({
        id: patients.id,
        crNo: patients.crNo,
        name: patients.name,
        homeBranchId: patients.homeBranchId,
        branchName: branches.name,
        lastVisit,
        retentionDueOn,
        retentionHold: patients.retentionHold,
        retentionHoldReason: patients.retentionHoldReason,
        retentionHoldAt: patients.retentionHoldAt,
      })
      .from(patients)
      .leftJoin(branches, eq(branches.id, patients.homeBranchId))
      .leftJoin(reportsByPatient, eq(reportsByPatient.patientId, patients.id))
      .leftJoin(appointmentsByPatient, eq(appointmentsByPatient.patientId, patients.id));
    const [items, [{ total }]] = await Promise.all([
      itemsQuery.where(due).orderBy(asc(retentionDueOn), asc(patients.name)).limit(page(query).limit).offset(page(query).offset),
      db
        .select({ total: count() })
        .from(patients)
        .leftJoin(reportsByPatient, eq(reportsByPatient.patientId, patients.id))
        .leftJoin(appointmentsByPatient, eq(appointmentsByPatient.patientId, patients.id))
        .where(due),
    ]);
    res.json({ items, page: query.page, pageSize: query.pageSize, total });
  });

  router.patch("/:id/hold", async (req, res) => {
    const body = parse(retentionReview, req.body);
    const patient = await requirePatient(db, idParam(req, "id", "Patient"));
    if (body.held && patient.retentionHold && patient.retentionHoldReason === body.reason) {
      throw new HttpError(409, "This patient already has that legal hold.");
    }
    if (!body.held && !patient.retentionHold) throw new HttpError(409, "This patient does not have an active legal hold.");
    const [updated] = await db
      .update(patients)
      .set({
        retentionHold: body.held,
        retentionHoldReason: body.held ? body.reason : "",
        retentionHoldAt: body.held ? new Date() : null,
        retentionHoldBy: body.held ? req.user!.id : null,
        updatedAt: new Date(),
      })
      .where(eq(patients.id, patient.id))
      .returning({
        id: patients.id,
        retentionHold: patients.retentionHold,
        retentionHoldReason: patients.retentionHoldReason,
        retentionHoldAt: patients.retentionHoldAt,
      });
    if (!updated) throw new HttpError(404, "Patient not found.");
    await audit(db, req, {
      action: body.held ? "retention.hold_add" : "retention.hold_release",
      entity: "patient",
      entityId: patient.id,
      details: { reason: body.reason },
    });
    res.json({ patient: updated });
  });

  return router;
}
