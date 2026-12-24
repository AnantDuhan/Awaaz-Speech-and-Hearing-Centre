import { Router } from "express";
import { eq } from "drizzle-orm";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Ctx } from "../context";
import { users } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, parse } from "../lib/http";
import { dummyHash, hashPassword, verifyPassword } from "../lib/passwords";
import { cookieOptions, createSession, destroySession, destroyUserSessions, SESSION_COOKIE } from "../lib/sessions";
import { changePassword, login } from "../lib/validation";
import { requireAuth } from "../middleware/auth";
import { publicUser } from "./helpers";

export function authRouter({ db, config }: Ctx) {
  const router = Router();

  // 10 attempts per 15 minutes for each address + email pair.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "")}|${String(req.body?.email ?? "").trim().toLowerCase()}`,
    handler: (_req, res) => {
      res.status(429).json({ error: "too_many_requests", message: "Too many sign-in attempts. Try again in 15 minutes." });
    },
  });

  router.post("/login", loginLimiter, async (req, res) => {
    const body = parse(login, req.body);
    const email = body.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    // Check a password either way, so unknown emails take as long as wrong passwords.
    const valid = user?.active
      ? await verifyPassword(user.passwordHash, body.password)
      : (await verifyPassword(await dummyHash(), body.password), false);

    if (!user || !valid) {
      await audit(db, req, {
        action: "auth.login_failed",
        entity: "user",
        entityId: user?.id ?? null,
        actorId: null,
        details: { email },
      });
      throw new HttpError(401, "Email or password is wrong.");
    }

    const token = await createSession(db, config, user.id, { ip: req.ip, userAgent: req.get("user-agent") });
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await audit(db, req, { action: "auth.login", entity: "user", entityId: user.id, actorId: user.id, actorName: user.name });
    res.cookie(SESSION_COOKIE, token, cookieOptions(config));
    res.json({ user: publicUser(user) });
  });

  router.post("/logout", async (req, res) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === "string" && token) await destroySession(db, token);
    if (req.user) await audit(db, req, { action: "auth.logout", entity: "user", entityId: req.user.id });
    const { maxAge: _maxAge, ...options } = cookieOptions(config);
    res.clearCookie(SESSION_COOKIE, options);
    res.status(204).end();
  });

  router.get("/me", requireAuth({ allowTemporaryPassword: true }), (req, res) => {
    res.json({ user: req.user });
  });

  router.post("/password", requireAuth({ allowTemporaryPassword: true }), async (req, res) => {
    const body = parse(changePassword, req.body);
    const [user] = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!user || !(await verifyPassword(user.passwordHash, body.currentPassword))) {
      throw new HttpError(400, "Your current password is wrong.");
    }
    if (body.currentPassword === body.newPassword) {
      throw new HttpError(400, "Choose a new password that's different from the old one.");
    }
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(body.newPassword), mustChangePassword: false, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    // Sign out every other device that used the old password.
    await destroyUserSessions(db, user.id, req.sessionId);
    await audit(db, req, { action: "auth.password_change", entity: "user", entityId: user.id });
    res.status(204).end();
  });

  return router;
}
