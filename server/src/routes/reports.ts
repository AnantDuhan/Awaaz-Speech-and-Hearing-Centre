import { Router } from "express";
import { aliasedTable, and, count, desc, eq, gte, ilike, like, lte, or, type SQL } from "drizzle-orm";
import type { Ctx } from "../context";
import type { Executor } from "../db/client";
import { branches, patients, reports, reportVersions, users } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, isUniqueViolation, notFound, parse } from "../lib/http";
import { baseReportNo, printedDegree, summarize } from "../lib/reports";
import { amendReport, createReport, likePattern, listReports, updateDraft } from "../lib/validation";
import { requireRole } from "../middleware/auth";
import {
  assertPatientBranch,
  branchForUser,
  idParam,
  page,
  requireBranch,
  requirePatient,
  requireReportForUser,
} from "./helpers";

const creator = aliasedTable(users, "creator");
const finalizer = aliasedTable(users, "finalizer");

/** The next free number for this minute: AWZ-261224-1030, then AWZ-261224-1030-2, … */
async function nextReportNo(db: Executor, base: string) {
  const taken = new Set(
    (
      await db
        .select({ reportNo: reports.reportNo })
        .from(reports)
        .where(or(eq(reports.reportNo, base), like(reports.reportNo, `${base}-%`)))
    ).map((row) => row.reportNo),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

const withDegrees = <T extends { bandRight: string | null; bandLeft: string | null; typeRight: string; typeLeft: string }>(
  row: T,
) => ({
  ...row,
  degreeRight: printedDegree(row.bandRight, row.typeRight),
  degreeLeft: printedDegree(row.bandLeft, row.typeLeft),
});

export function reportsRouter({ db }: Ctx) {
  const router = Router();

  router.get("/", async (req, res) => {
    const query = parse(listReports, req.query);
    const branchId = branchForUser(req, query.branchId);
    const filters: SQL[] = [];
    if (query.q) filters.push(or(ilike(reports.reportNo, likePattern(query.q)), ilike(patients.name, likePattern(query.q)))!);
    if (query.patientId) filters.push(eq(reports.patientId, query.patientId));
    if (req.user!.role === "admin") {
      if (branchId) filters.push(eq(reports.branchId, branchId));
    } else {
      filters.push(eq(reports.branchId, branchId!));
      filters.push(eq(patients.homeBranchId, branchId!));
    }
    if (query.status) filters.push(eq(reports.status, query.status));
    if (query.from) filters.push(gte(reports.testDate, query.from));
    if (query.to) filters.push(lte(reports.testDate, query.to));
    const where = filters.length ? and(...filters) : undefined;
    const current = and(eq(reportVersions.reportId, reports.id), eq(reportVersions.version, reports.currentVersion));

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          id: reports.id,
          reportNo: reports.reportNo,
          status: reports.status,
          testDate: reports.testDate,
          currentVersion: reports.currentVersion,
          patientId: patients.id,
          patientName: patients.name,
          branchId: reports.branchId,
          branchName: branches.name,
          ptaRight: reportVersions.ptaRight,
          ptaLeft: reportVersions.ptaLeft,
          bandRight: reportVersions.bandRight,
          bandLeft: reportVersions.bandLeft,
          typeRight: reportVersions.typeRight,
          typeLeft: reportVersions.typeLeft,
          createdBy: creator.name,
          updatedAt: reports.updatedAt,
        })
        .from(reports)
        .innerJoin(patients, eq(patients.id, reports.patientId))
        .innerJoin(reportVersions, current)
        .leftJoin(branches, eq(branches.id, reports.branchId))
        .leftJoin(creator, eq(creator.id, reports.createdBy))
        .where(where)
        .orderBy(desc(reports.testDate), desc(reports.createdAt))
        .limit(page(query).limit)
        .offset(page(query).offset),
      db
        .select({ total: count() })
        .from(reports)
        .innerJoin(patients, eq(patients.id, reports.patientId))
        .where(where),
    ]);
    res.json({ items: rows.map(withDegrees), page: query.page, pageSize: query.pageSize, total });
  });

  /** Saves a new report as a draft (version 1). The server works out PTA and degree. */
  router.post("/", async (req, res) => {
    const body = parse(createReport, req.body);
    const patient = await requirePatient(db, body.patientId);
    assertPatientBranch(req, patient);
    const branchId = branchForUser(req, body.branchId ?? req.user!.branchId ?? patient.homeBranchId ?? null);
    if (branchId) await requireBranch(db, branchId);

    for (let attempt = 0; ; attempt++) {
      try {
        const report = await db.transaction(async (tx) => {
          const reportNo = body.reportNo ?? (await nextReportNo(tx, baseReportNo()));
          const [created] = await tx
            .insert(reports)
            .values({ reportNo, patientId: patient.id, branchId, testDate: body.testDate, createdBy: req.user!.id })
            .returning();
          await tx.insert(reportVersions).values({
            reportId: created.id,
            version: 1,
            data: body.data,
            ...summarize(body.data),
            createdBy: req.user!.id,
          });
          await audit(tx, req, {
            action: "report.create",
            entity: "report",
            entityId: created.id,
            details: { reportNo, patientId: patient.id },
          });
          return created;
        });
        res.status(201).json({ report });
        return;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        if (body.reportNo) throw new HttpError(409, `Report number ${body.reportNo} is already used.`);
        // Someone else took the same number at the same moment: pick the next one.
        if (attempt >= 3) throw error;
      }
    }
  });

  router.get("/:id", async (req, res) => {
    const id = idParam(req, "id", "Report");
    await requireReportForUser(db, req, id);
    const [row] = await db
      .select({
        report: reports,
        version: reportVersions,
        patient: { id: patients.id, name: patients.name, crNo: patients.crNo },
        branchName: branches.name,
        createdBy: creator.name,
        finalizedBy: finalizer.name,
      })
      .from(reports)
      .innerJoin(patients, eq(patients.id, reports.patientId))
      .innerJoin(reportVersions, and(eq(reportVersions.reportId, reports.id), eq(reportVersions.version, reports.currentVersion)))
      .leftJoin(branches, eq(branches.id, reports.branchId))
      .leftJoin(creator, eq(creator.id, reports.createdBy))
      .leftJoin(finalizer, eq(finalizer.id, reports.finalizedBy))
      .where(eq(reports.id, id))
      .limit(1);
    if (!row) throw notFound("Report");
    await audit(db, req, {
      action: "report.view",
      entity: "report",
      entityId: id,
      details: { reportNo: row.report.reportNo, version: row.version.version },
    });
    res.json({
      report: {
        ...row.report,
        createdByName: row.createdBy,
        finalizedByName: row.finalizedBy,
        branchName: row.branchName,
      },
      patient: row.patient,
      version: withDegrees(row.version),
    });
  });

  router.patch("/:id", async (req, res) => {
    const body = parse(updateDraft, req.body);
    const report = await requireReportForUser(db, req, idParam(req, "id", "Report"));
    if (report.status !== "draft") {
      throw new HttpError(409, "This report has been finalised. Use “Amend” to correct it, with a reason.");
    }
    if (body.branchId !== undefined && req.user!.role !== "admin" && body.branchId !== branchForUser(req)) {
      throw new HttpError(403, "Only an admin can move a report to another branch.");
    }
    if (body.branchId) await requireBranch(db, body.branchId);
    await db.transaction(async (tx) => {
      const { data, ...fields } = body;
      await tx.update(reports).set({ ...fields, updatedAt: new Date() }).where(eq(reports.id, report.id));
      if (data) {
        await tx
          .update(reportVersions)
          .set({ data, ...summarize(data), createdBy: req.user!.id, createdAt: new Date() })
          .where(and(eq(reportVersions.reportId, report.id), eq(reportVersions.version, report.currentVersion)));
      }
      await audit(tx, req, {
        action: "report.update",
        entity: "report",
        entityId: report.id,
        details: { reportNo: report.reportNo, fields: Object.keys(body) },
      });
    });
    res.json({ report: await requireReportForUser(db, req, report.id) });
  });

  router.delete("/:id", async (req, res) => {
    const report = await requireReportForUser(db, req, idParam(req, "id", "Report"));
    if (report.status !== "draft") throw new HttpError(409, "Only drafts can be deleted. A final report stays on record.");
    await db.transaction(async (tx) => {
      await tx.delete(reports).where(eq(reports.id, report.id));
      await audit(tx, req, { action: "report.delete_draft", entity: "report", entityId: report.id, details: { reportNo: report.reportNo } });
    });
    res.status(204).end();
  });

  /** Signs the report off. From here on it can't change, only be amended. */
  router.post("/:id/finalize", requireRole("audiologist", "admin"), async (req, res) => {
    const report = await requireReportForUser(db, req, idParam(req, "id", "Report"));
    if (report.status !== "draft") throw new HttpError(409, "This report is already final.");
    const [updated] = await db
      .update(reports)
      .set({ status: "final", finalizedBy: req.user!.id, finalizedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(reports.id, report.id), eq(reports.status, "draft")))
      .returning();
    if (!updated) throw new HttpError(409, "This report is already final.");
    await audit(db, req, { action: "report.finalize", entity: "report", entityId: report.id, details: { reportNo: report.reportNo } });
    res.json({ report: updated });
  });

  /** Corrects a final report: adds the next version with a reason; earlier versions stay readable. */
  router.post("/:id/amend", requireRole("audiologist", "admin"), async (req, res) => {
    const body = parse(amendReport, req.body);
    const report = await requireReportForUser(db, req, idParam(req, "id", "Report"));
    if (report.status !== "final") throw new HttpError(409, "Drafts are edited directly; only final reports are amended.");
    const version = report.currentVersion + 1;
    try {
      const updated = await db.transaction(async (tx) => {
        await tx.insert(reportVersions).values({
          reportId: report.id,
          version,
          data: body.data,
          ...summarize(body.data),
          reason: body.reason,
          createdBy: req.user!.id,
        });
        const [row] = await tx
          .update(reports)
          .set({ currentVersion: version, testDate: body.testDate ?? report.testDate, updatedAt: new Date() })
          .where(and(eq(reports.id, report.id), eq(reports.currentVersion, report.currentVersion)))
          .returning();
        if (!row) throw new HttpError(409, "Someone else amended this report just now. Reload it and try again.");
        await audit(tx, req, {
          action: "report.amend",
          entity: "report",
          entityId: report.id,
          details: { reportNo: report.reportNo, version },
        });
        return row;
      });
      res.status(201).json({ report: updated });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "Someone else amended this report just now. Reload it and try again.");
      throw error;
    }
  });

  router.get("/:id/versions", async (req, res) => {
    const report = await requireReportForUser(db, req, idParam(req, "id", "Report"));
    const rows = await db
      .select({
        version: reportVersions.version,
        reason: reportVersions.reason,
        createdAt: reportVersions.createdAt,
        createdBy: users.name,
        ptaRight: reportVersions.ptaRight,
        ptaLeft: reportVersions.ptaLeft,
        bandRight: reportVersions.bandRight,
        bandLeft: reportVersions.bandLeft,
        typeRight: reportVersions.typeRight,
        typeLeft: reportVersions.typeLeft,
      })
      .from(reportVersions)
      .leftJoin(users, eq(users.id, reportVersions.createdBy))
      .where(eq(reportVersions.reportId, report.id))
      .orderBy(desc(reportVersions.version));
    res.json({ items: rows.map(withDegrees) });
  });

  router.get("/:id/versions/:version", async (req, res) => {
    const report = await requireReportForUser(db, req, idParam(req, "id", "Report"));
    const version = Number(req.params.version);
    if (!Number.isInteger(version) || version < 1) throw notFound("Version");
    const [row] = await db
      .select()
      .from(reportVersions)
      .where(and(eq(reportVersions.reportId, report.id), eq(reportVersions.version, version)))
      .limit(1);
    if (!row) throw notFound("Version");
    await audit(db, req, {
      action: "report.view",
      entity: "report",
      entityId: report.id,
      details: { reportNo: report.reportNo, version },
    });
    res.json({ report, version: withDegrees(row) });
  });

  return router;
}
