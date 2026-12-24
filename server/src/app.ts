import cookieParser from "cookie-parser";
import express, { type RequestHandler } from "express";
import helmet from "helmet";
import { sql } from "drizzle-orm";
import type { Ctx } from "./context";
import { errorHandler, HttpError } from "./lib/http";
import { loadSession, requireAuth, requireRole } from "./middleware/auth";
import { noStore, requestLog, sameSiteOnly } from "./middleware/protect";
import { auditRouter } from "./routes/audit";
import { appointmentsRouter } from "./routes/appointments";
import { authRouter } from "./routes/auth";
import { branchesRouter } from "./routes/branches";
import { patientsRouter } from "./routes/patients";
import { privacyRequestsRouter } from "./routes/privacyRequests";
import { retentionRouter } from "./routes/retention";
import { reportsRouter } from "./routes/reports";
import { statsRouter } from "./routes/stats";
import { usersRouter } from "./routes/users";

/** Requests that carry a body must send JSON. Forms from other sites can't. */
const jsonOnly: RequestHandler = (req, _res, next) => {
  const hasBody = Number(req.get("content-length") ?? 0) > 0 || req.get("transfer-encoding") !== undefined;
  if (hasBody && !req.is("application/json")) throw new HttpError(415, "Send the request as JSON.", "unsupported_media_type");
  next();
};

export function createApp(ctx: Ctx) {
  const { config } = ctx;
  const app = express();
  app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");

  if (config.NODE_ENV !== "test") app.use(requestLog);
  app.use(helmet());
  app.use("/api", noStore);
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());

  app.get("/api/live", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/health", async (_req, res) => {
    await ctx.db.execute(sql`select 1`);
    res.json({ ok: true });
  });

  app.use("/api", jsonOnly, sameSiteOnly(config.allowedOrigins), loadSession(ctx));
  app.use("/api/auth", authRouter(ctx));

  const staff = requireAuth();
  app.use("/api/branches", staff, branchesRouter(ctx));
  app.use("/api/appointments", staff, appointmentsRouter(ctx));
  app.use("/api/patients", staff, patientsRouter(ctx));
  app.use("/api/reports", staff, reportsRouter(ctx));
  app.use("/api/stats", staff, statsRouter(ctx));
  app.use("/api/users", staff, requireRole("admin"), usersRouter(ctx));
  app.use("/api/audit", staff, requireRole("admin"), auditRouter(ctx));
  app.use("/api/privacy-requests", staff, requireRole("admin"), privacyRequestsRouter(ctx));
  app.use("/api/retention", staff, requireRole("admin"), retentionRouter(ctx));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found", message: "There's no such API address." });
  });

  app.use(errorHandler);
  return app;
}
