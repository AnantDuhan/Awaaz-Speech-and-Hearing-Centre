import { Router } from "express";
import { and, count, eq, gte, isNotNull, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "../context";
import { branches, patients, reports, reportVersions } from "../db/schema";
import { parse } from "../lib/http";
import { todayInIndia } from "../lib/reports";
import { DEGREE_BANDS } from "../shared/audiometry";
import { branchForUser } from "./helpers";

const query = z.object({ branchId: z.uuid().optional() });

/** First day of the month `offset` months from the given YYYY-MM-DD, as YYYY-MM-DD. */
function monthStart(day: string, offset = 0) {
  const date = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}

export function statsRouter({ db }: Ctx) {
  const router = Router();

  router.get("/overview", async (req, res) => {
    const { branchId: requestedBranchId } = parse(query, req.query);
    const branchId = branchForUser(req, requestedBranchId);
    const today = todayInIndia();
    const thisMonth = monthStart(today);
    const lastMonth = monthStart(today, -1);
    const nextMonth = monthStart(today, 1);
    const yearAgo = monthStart(today, -11);
    const ninetyDaysAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);

    const inBranch: SQL | undefined = branchId ? eq(reports.branchId, branchId) : undefined;
    const reportCount = (...conditions: (SQL | undefined)[]) =>
      db
        .select({ n: count() })
        .from(reports)
        .where(and(inBranch, ...conditions))
        .then(([row]) => row.n);
    const month = sql<string>`to_char(${reports.testDate}, 'YYYY-MM')`;
    const current = and(eq(reportVersions.reportId, reports.id), eq(reportVersions.version, reports.currentVersion));
    const recentFinal = and(inBranch, eq(reports.status, "final"), gte(reports.testDate, ninetyDaysAgo));

    const [patientTotal, reportsThisMonth, reportsLastMonth, openDrafts, byBranch, monthly, rightBands, leftBands] =
      await Promise.all([
        db
          .select({ n: count() })
          .from(patients)
          .where(branchId ? eq(patients.homeBranchId, branchId) : undefined)
          .then(([row]) => row.n),
        reportCount(gte(reports.testDate, thisMonth), lt(reports.testDate, nextMonth)),
        reportCount(gte(reports.testDate, lastMonth), lt(reports.testDate, thisMonth)),
        reportCount(eq(reports.status, "draft")),
        db
          .select({ branchId: branches.id, branchName: branches.name, reports: count(reports.id) })
          .from(branches)
          .leftJoin(
            reports,
            and(eq(reports.branchId, branches.id), gte(reports.testDate, thisMonth), lt(reports.testDate, nextMonth)),
          )
          .where(branchId ? eq(branches.id, branchId) : undefined)
          .groupBy(branches.id, branches.name, branches.createdAt)
          .orderBy(branches.createdAt),
        db
          .select({ month, reports: count() })
          .from(reports)
          .where(and(inBranch, gte(reports.testDate, yearAgo), lt(reports.testDate, nextMonth)))
          .groupBy(month)
          .orderBy(month),
        db
          .select({ band: reportVersions.bandRight, ears: count() })
          .from(reports)
          .innerJoin(reportVersions, current)
          .where(and(recentFinal, isNotNull(reportVersions.bandRight)))
          .groupBy(reportVersions.bandRight),
        db
          .select({ band: reportVersions.bandLeft, ears: count() })
          .from(reports)
          .innerJoin(reportVersions, current)
          .where(and(recentFinal, isNotNull(reportVersions.bandLeft)))
          .groupBy(reportVersions.bandLeft),
      ]);

    // Every month of the last 12 and every band, including the empty ones, so charts don't skip.
    const months = Array.from({ length: 12 }, (_, i) => monthStart(today, i - 11).slice(0, 7));
    const perMonth = new Map(monthly.map((row) => [row.month, row.reports]));
    const ears = new Map<string, number>();
    for (const row of [...rightBands, ...leftBands]) ears.set(row.band!, (ears.get(row.band!) ?? 0) + row.ears);

    res.json({
      today,
      patients: patientTotal,
      reportsThisMonth,
      reportsLastMonth,
      openDrafts,
      byBranch,
      monthly: months.map((m) => ({ month: m, reports: perMonth.get(m) ?? 0 })),
      degreeBandsLast90Days: DEGREE_BANDS.map((band) => ({ band: band.label, ears: ears.get(band.label) ?? 0 })),
    });
  });

  return router;
}
