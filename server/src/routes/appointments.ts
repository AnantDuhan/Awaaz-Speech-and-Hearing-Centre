import { Router } from "express";
import { aliasedTable, and, asc, count, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import type { Ctx } from "../context";
import { appointments, branches, patients, users } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, notFound, parse } from "../lib/http";
import { createAppointment, likePattern, listAppointments, listAssignees, updateAppointment } from "../lib/validation";
import { assertPatientBranch, branchForUser, idParam, page, requireBranch, requirePatient } from "./helpers";

const assignee = aliasedTable(users, "appointment_assignee");

export function appointmentsRouter({ db }: Ctx) {
  const router = Router();

  router.get("/assignees", async (req, res) => {
    const { branchId } = parse(listAssignees, req.query);
    branchForUser(req, branchId);
    const items = await db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(and(eq(users.branchId, branchId), eq(users.active, true)))
      .orderBy(asc(users.name));
    res.json({ items });
  });

  router.get("/", async (req, res) => {
    const query = parse(listAppointments, req.query);
    const branchId = branchForUser(req, query.branchId);
    const filters: SQL[] = [];
    if (query.q) filters.push(or(ilike(patients.name, likePattern(query.q)), ilike(patients.crNo, likePattern(query.q)))!);
    if (query.patientId) filters.push(eq(appointments.patientId, query.patientId));
    if (query.status) filters.push(eq(appointments.status, query.status));
    if (branchId) filters.push(eq(appointments.branchId, branchId));
    if (req.user!.role !== "admin") filters.push(eq(patients.homeBranchId, branchId!));
    if (query.from) filters.push(sql`(${appointments.startsAt} AT TIME ZONE 'Asia/Kolkata')::date >= ${query.from}::date`);
    if (query.to) filters.push(sql`(${appointments.startsAt} AT TIME ZONE 'Asia/Kolkata')::date <= ${query.to}::date`);
    const where = filters.length ? and(...filters) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          id: appointments.id,
          patientId: appointments.patientId,
          patientName: patients.name,
          patientCrNo: patients.crNo,
          branchId: appointments.branchId,
          branchName: branches.name,
          assignedTo: appointments.assignedTo,
          assignedName: assignee.name,
          startsAt: appointments.startsAt,
          durationMinutes: appointments.durationMinutes,
          status: appointments.status,
          notes: appointments.notes,
          completedAt: appointments.completedAt,
          createdAt: appointments.createdAt,
          updatedAt: appointments.updatedAt,
        })
        .from(appointments)
        .innerJoin(patients, eq(patients.id, appointments.patientId))
        .innerJoin(branches, eq(branches.id, appointments.branchId))
        .leftJoin(assignee, eq(assignee.id, appointments.assignedTo))
        .where(where)
        .orderBy(desc(appointments.startsAt), desc(appointments.createdAt))
        .limit(page(query).limit)
        .offset(page(query).offset),
      db
        .select({ total: count() })
        .from(appointments)
        .innerJoin(patients, eq(patients.id, appointments.patientId))
        .where(where),
    ]);
    res.json({ items: rows, page: query.page, pageSize: query.pageSize, total });
  });

  router.post("/", async (req, res) => {
    const body = parse(createAppointment, req.body);
    const patient = await requirePatient(db, body.patientId);
    assertPatientBranch(req, patient);
    const branchId = branchForUser(req, body.branchId ?? patient.homeBranchId ?? req.user!.branchId ?? null);
    if (!branchId) throw new HttpError(400, "Choose a branch for this appointment.");
    if (patient.homeBranchId !== branchId) {
      throw new HttpError(400, "The appointment branch must match the patient's home branch. Update the patient first if they have moved.");
    }
    const branch = await requireBranch(db, branchId);
    if (!branch.active) throw new HttpError(400, "Appointments can't be added to a closed branch.");
    if (body.assignedTo) await requireAssignee(db, body.assignedTo, branchId);
    const [created] = await db
      .insert(appointments)
      .values({
        patientId: patient.id,
        branchId,
        assignedTo: body.assignedTo ?? null,
        startsAt: new Date(body.startsAt),
        durationMinutes: body.durationMinutes,
        notes: body.notes,
        createdBy: req.user!.id,
      })
      .returning();
    await audit(db, req, {
      action: "appointment.create",
      entity: "appointment",
      entityId: created.id,
      details: { patientId: patient.id, branchId },
    });
    res.status(201).json({ appointment: created });
  });

  router.patch("/:id", async (req, res) => {
    const body = parse(updateAppointment, req.body);
    const id = idParam(req, "id", "Appointment");
    const [appointment] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    if (!appointment) throw notFound("Appointment");
    const patient = await requirePatient(db, appointment.patientId);
    assertPatientBranch(req, patient);
    if (req.user!.role !== "admin" && appointment.branchId !== branchForUser(req)) throw notFound("Appointment");
    if (body.assignedTo) await requireAssignee(db, body.assignedTo, appointment.branchId);
    const { startsAt, status, ...fields } = body;
    const nextStartsAt = startsAt === undefined ? appointment.startsAt : new Date(startsAt);
    if (status === "completed" && nextStartsAt > new Date()) {
      throw new HttpError(409, "A future appointment can't be marked completed.");
    }
    const completedAt =
      status === undefined
        ? undefined
        : status === "completed"
          ? (appointment.completedAt ?? new Date())
          : null;
    const [updated] = await db
      .update(appointments)
      .set({
        ...fields,
        ...(startsAt === undefined ? {} : { startsAt: nextStartsAt }),
        ...(status === undefined ? {} : { status, completedAt }),
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, appointment.id))
      .returning();
    await audit(db, req, {
      action: "appointment.update",
      entity: "appointment",
      entityId: appointment.id,
      details: { fields: Object.keys(body), status: updated.status },
    });
    res.json({ appointment: updated });
  });

  return router;
}

async function requireAssignee(db: Ctx["db"], id: string, branchId: string) {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, id), eq(users.branchId, branchId), eq(users.active, true)))
    .limit(1);
  if (!user) throw new HttpError(400, "Choose an active staff member assigned to this branch.");
}
