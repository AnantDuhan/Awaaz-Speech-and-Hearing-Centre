import { Router } from "express";
import { and, count, desc, eq, ilike, max, or, sql, type SQL } from "drizzle-orm";
import { NOTICE_VERSION } from "../config";
import type { Ctx } from "../context";
import { auditLog, branches, patients, reports, reportVersions, users } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, isUniqueViolation, parse } from "../lib/http";
import { nextPatientCrNo } from "../lib/patientCrNo";
import { createPatient, deletePatient, likePattern, listPatients, updatePatient } from "../lib/validation";
import { requireRole } from "../middleware/auth";
import { assertPatientBranch, branchForUser, idParam, page, requireBranch, requirePatient } from "./helpers";

/** "9876543210" → "98••••••10": enough to recognise a number in a list, not to call it. */
export const maskMobile = (mobile: string) => {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length < 6) return mobile ? "••••" : "";
  return `${digits.slice(0, 2)}${"•".repeat(digits.length - 4)}${digits.slice(-2)}`;
};

const DUPLICATE_CR = "Another patient already has this C.R. No.";

export function patientsRouter({ db }: Ctx) {
  const router = Router();

  router.get("/", async (req, res) => {
    const query = parse(listPatients, req.query);
    const branchId = branchForUser(req, query.branchId);
    const filters: SQL[] = [];
    if (query.q) {
      const pattern = likePattern(query.q);
      const digits = query.q.replace(/\D/g, "");
      filters.push(
        or(
          ilike(patients.name, pattern),
          ilike(patients.crNo, pattern),
          ...(digits.length >= 3 ? [ilike(patients.mobile, likePattern(digits))] : []),
        )!,
      );
    }
    if (branchId) filters.push(eq(patients.homeBranchId, branchId));
    const where = filters.length ? and(...filters) : undefined;
    const visitWhere = req.user!.role === "admin" ? undefined : eq(reports.branchId, branchId!);

    const visits = db
      .select({
        patientId: reports.patientId,
        reportCount: count().as("report_count"),
        lastTestDate: max(reports.testDate).as("last_test_date"),
      })
      .from(reports)
      .where(visitWhere)
      .groupBy(reports.patientId)
      .as("visits");

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          patient: patients,
          branchName: branches.name,
          reportCount: visits.reportCount,
          lastTestDate: visits.lastTestDate,
        })
        .from(patients)
        .leftJoin(branches, eq(branches.id, patients.homeBranchId))
        .leftJoin(visits, eq(visits.patientId, patients.id))
        .where(where)
        .orderBy(desc(sql`coalesce(${visits.lastTestDate}, ${patients.createdAt}::date)`), desc(patients.createdAt))
        .limit(page(query).limit)
        .offset(page(query).offset),
      db.select({ total: count() }).from(patients).where(where),
    ]);

    res.json({
      items: rows.map(({ patient, branchName, reportCount, lastTestDate }) => ({
        id: patient.id,
        crNo: patient.crNo,
        name: patient.name,
        sex: patient.sex,
        dateOfBirth: patient.dateOfBirth,
        mobile: maskMobile(patient.mobile),
        homeBranchId: patient.homeBranchId,
        branchName,
        reportCount: Number(reportCount ?? 0),
        lastTestDate: lastTestDate ?? null,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    });
  });

  router.post("/", async (req, res) => {
    const body = parse(createPatient, req.body);
    const homeBranchId = branchForUser(req, body.homeBranchId ?? req.user!.branchId ?? null);
    if (homeBranchId) await requireBranch(db, homeBranchId);
    try {
      const created = await db.transaction(async (tx) => {
        const crNo = await nextPatientCrNo(tx);
        const [patient] = await tx
          .insert(patients)
          .values({
            ...body,
            crNo,
            homeBranchId,
            dateOfBirth: body.dateOfBirth ?? null,
            consentAt: new Date(),
            noticeVersion: NOTICE_VERSION,
            createdBy: req.user!.id,
          })
          .returning();
        return patient;
      });
      await audit(db, req, { action: "patient.create", entity: "patient", entityId: created.id });
      res.status(201).json({ patient: created });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, DUPLICATE_CR);
      throw error;
    }
  });

  router.get("/:id", async (req, res) => {
    const patient = await requirePatient(db, idParam(req, "id", "Patient"));
    assertPatientBranch(req, patient);
    const reportScope = req.user!.role === "admin" ? undefined : eq(reports.branchId, branchForUser(req)!);
    const history = await db
      .select({
        id: reports.id,
        reportNo: reports.reportNo,
        status: reports.status,
        testDate: reports.testDate,
        branchId: reports.branchId,
        currentVersion: reports.currentVersion,
        ptaRight: reportVersions.ptaRight,
        ptaLeft: reportVersions.ptaLeft,
        bandRight: reportVersions.bandRight,
        bandLeft: reportVersions.bandLeft,
        typeRight: reportVersions.typeRight,
        typeLeft: reportVersions.typeLeft,
      })
      .from(reports)
      .innerJoin(
        reportVersions,
        and(eq(reportVersions.reportId, reports.id), eq(reportVersions.version, reports.currentVersion)),
      )
      .where(reportScope ? and(eq(reports.patientId, patient.id), reportScope) : eq(reports.patientId, patient.id))
      .orderBy(desc(reports.testDate), desc(reports.createdAt));
    await audit(db, req, { action: "patient.view", entity: "patient", entityId: patient.id });
    res.json({ patient, reports: history });
  });

  router.patch("/:id", async (req, res) => {
    const body = parse(updatePatient, req.body);
    const patient = await requirePatient(db, idParam(req, "id", "Patient"));
    assertPatientBranch(req, patient);
    const consentBy = body.consentBy ?? patient.consentBy;
    const guardianName = body.guardianName ?? patient.guardianName;
    if (consentBy === "guardian" && !guardianName) {
      throw new HttpError(400, "Add the parent or guardian's name when they give consent.");
    }
    if (body.homeBranchId !== undefined && req.user!.role !== "admin" && body.homeBranchId !== branchForUser(req)) {
      throw new HttpError(403, "Only an admin can move a patient to another branch.");
    }
    if (body.homeBranchId) await requireBranch(db, body.homeBranchId);
    // A change in who consented is re-dated, but existing patients keep the notice version they saw.
    const consent =
      body.consentBy && body.consentBy !== patient.consentBy ? { consentAt: new Date() } : {};
    try {
      const [updated] = await db
        .update(patients)
        .set({ ...body, ...consent, updatedAt: new Date() })
        .where(eq(patients.id, patient.id))
        .returning();
      await audit(db, req, {
        action: "patient.update",
        entity: "patient",
        entityId: patient.id,
        details: { fields: Object.keys(body) },
      });
      res.json({ patient: updated });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, DUPLICATE_CR);
      throw error;
    }
  });

  /**
   * Erases a patient and all their reports, e.g. when they withdraw consent.
   * The audit log keeps only that it happened, by whom, and why.
   */
  router.delete("/:id", requireRole("admin"), async (req, res) => {
    const body = parse(deletePatient, req.body ?? {});
    const patient = await requirePatient(db, idParam(req, "id", "Patient"));
    if (patient.retentionHold) throw new HttpError(409, "This patient has an active legal hold. Release it before erasure.");
    await db.transaction(async (tx) => {
      const [{ reportCount }] = await tx
        .select({ reportCount: count() })
        .from(reports)
        .where(eq(reports.patientId, patient.id));
      const [deleted] = await tx
        .delete(patients)
        .where(and(eq(patients.id, patient.id), eq(patients.retentionHold, false)))
        .returning({ id: patients.id });
      if (!deleted) throw new HttpError(409, "This patient has an active legal hold. Release it before erasure.");
      await audit(tx, req, {
        action: "patient.erase",
        entity: "patient",
        entityId: patient.id,
        details: { reason: body.reason, reportsErased: reportCount },
      });
    });
    res.status(204).end();
  });

  /** Everything held about one patient, for an access request under the DPDP Act. */
  router.get("/:id/export", requireRole("admin"), async (req, res) => {
    const patient = await requirePatient(db, idParam(req, "id", "Patient"));
    const reportRows = await db.select().from(reports).where(eq(reports.patientId, patient.id)).orderBy(reports.testDate);
    const versions = reportRows.length
      ? await db
          .select({
            reportId: reportVersions.reportId,
            version: reportVersions.version,
            data: reportVersions.data,
            reason: reportVersions.reason,
            createdAt: reportVersions.createdAt,
            createdBy: users.name,
          })
          .from(reportVersions)
          .innerJoin(reports, eq(reports.id, reportVersions.reportId))
          .leftJoin(users, eq(users.id, reportVersions.createdBy))
          .where(eq(reports.patientId, patient.id))
          .orderBy(reportVersions.reportId, reportVersions.version)
      : [];
    const access = await db
      .select({ at: auditLog.at, action: auditLog.action, by: users.name })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.userId))
      .where(and(eq(auditLog.entity, "patient"), eq(auditLog.entityId, patient.id)))
      .orderBy(auditLog.at);

    await audit(db, req, { action: "patient.export", entity: "patient", entityId: patient.id });
    res.attachment(`patient-${patient.id}.json`);
    res.json({
      exportedAt: new Date().toISOString(),
      patient,
      reports: reportRows.map((report) => ({
        ...report,
        versions: versions.filter((version) => version.reportId === report.id),
      })),
      accessHistory: access,
    });
  });

  return router;
}
