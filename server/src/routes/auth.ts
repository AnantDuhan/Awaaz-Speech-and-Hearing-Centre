import { Router } from "express";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Ctx } from "../context";
import { sessions, users } from "../db/schema";
import { audit } from "../lib/audit";
import { HttpError, parse } from "../lib/http";
import {
  createRecoveryCodes,
  createTotpSecret,
  decryptTotpSecret,
  encryptTotpSecret,
  hashRecoveryCode,
  totpSetupUri,
  verifyTotp,
} from "../lib/mfa";
import { dummyHash, hashPassword, verifyPassword } from "../lib/passwords";
import { cookieOptions, createSession, destroySession, destroyUserSessions, SESSION_COOKIE } from "../lib/sessions";
import { changePassword, login, mfaCode } from "../lib/validation";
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
  const mfaEnrollmentLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "")}|${req.user?.id ?? "anonymous"}`,
    handler: (_req, res) => {
      res.status(429).json({ error: "too_many_requests", message: "Too many authenticator setup attempts. Try again in 15 minutes." });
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

    const privileged = user.role === "admin" || user.role === "audiologist";
    let mfaVerified = !privileged || !user.mfaEnabledAt;
    if (privileged && user.mfaEnabledAt && !user.mustChangePassword) {
      if (!body.mfaCode) throw new HttpError(401, "Enter your authenticator or recovery code.", "mfa_required");
      mfaVerified = await consumeMfaCode(db, config, user, body.mfaCode);
      if (!mfaVerified) {
        await audit(db, req, {
          action: "auth.login_failed",
          entity: "user",
          entityId: user.id,
          actorId: null,
          details: { email, reason: "mfa" },
        });
        throw new HttpError(401, "The authenticator or recovery code is invalid.");
      }
    }

    const token = await createSession(db, config, user.id, {
      ip: req.ip,
      userAgent: req.get("user-agent"),
      mfaVerified,
    });
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await audit(db, req, { action: "auth.login", entity: "user", entityId: user.id, actorId: user.id, actorName: user.name });
    res.cookie(SESSION_COOKIE, token, cookieOptions(config));
    res.json({ user: publicUser(user, privileged && Boolean(user.mfaEnabledAt) && !mfaVerified) });
  });

  router.post("/logout", async (req, res) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === "string" && token) await destroySession(db, token);
    if (req.user) await audit(db, req, { action: "auth.logout", entity: "user", entityId: req.user.id });
    const { maxAge: _maxAge, ...options } = cookieOptions(config);
    res.clearCookie(SESSION_COOKIE, options);
    res.status(204).end();
  });

  router.get(
    "/me",
    requireAuth({ allowTemporaryPassword: true, allowMfaEnrollment: true, allowMfaVerification: true }),
    (req, res) => {
      res.json({ user: req.user });
    },
  );

  router.post(
    "/password",
    requireAuth({ allowTemporaryPassword: true, allowMfaEnrollment: true, allowMfaVerification: true }),
    async (req, res) => {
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
    },
  );

  router.post("/mfa/setup", requireAuth({ allowMfaEnrollment: true }), async (req, res) => {
    if (req.user!.role !== "admin" && req.user!.role !== "audiologist") {
      throw new HttpError(403, "Multi-factor authentication is not required for this role.");
    }
    const [user] = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!user) throw new HttpError(401, "Please sign in.");
    if (user.mfaEnabledAt) throw new HttpError(409, "Multi-factor authentication is already set up.");
    const key = config.MFA_ENCRYPTION_KEY;
    if (!key) throw new HttpError(503, "The server is not configured for multi-factor authentication.", "mfa_setup_unavailable");
    if (user.mfaSecretEncrypted) {
      const secret = decryptTotpSecret(user.mfaSecretEncrypted, key);
      res.json({ secret, setupUri: totpSetupUri(user.email, secret) });
      return;
    }
    const secret = createTotpSecret();
    await db
      .update(users)
      .set({ mfaSecretEncrypted: encryptTotpSecret(secret, key), updatedAt: new Date() })
      .where(eq(users.id, user.id));
    await audit(db, req, { action: "auth.mfa_setup_started", entity: "user", entityId: user.id });
    res.json({ secret, setupUri: totpSetupUri(user.email, secret) });
  });

  router.post("/mfa/enable", mfaEnrollmentLimiter, requireAuth({ allowMfaEnrollment: true }), async (req, res) => {
    const { code } = parse(mfaCode, req.body);
    const [user] = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!user?.mfaSecretEncrypted || !config.MFA_ENCRYPTION_KEY) {
      throw new HttpError(400, "Start authenticator setup before verifying a code.");
    }
    if (user.mfaEnabledAt) throw new HttpError(409, "Multi-factor authentication is already set up.");
    const counter = verifyTotp(decryptTotpSecret(user.mfaSecretEncrypted, config.MFA_ENCRYPTION_KEY), code);
    if (counter === null) throw new HttpError(400, "That code is not valid. Check the authenticator's time and try again.");
    const recovery = createRecoveryCodes();
    const [enabled] = await db
      .update(users)
      .set({
        mfaEnabledAt: new Date(),
        mfaLastCounter: counter,
        mfaRecoveryHashes: recovery.hashes,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, user.id), isNull(users.mfaEnabledAt), eq(users.mfaSecretEncrypted, user.mfaSecretEncrypted)))
      .returning({ id: users.id });
    if (!enabled) throw new HttpError(409, "Multi-factor authentication changed. Reload and try again.");
    await destroyUserSessions(db, user.id, req.sessionId);
    await db.update(sessions).set({ mfaVerified: true }).where(eq(sessions.id, req.sessionId!));
    await audit(db, req, { action: "auth.mfa_enabled", entity: "user", entityId: user.id });
    res.json({ recoveryCodes: recovery.codes });
  });

  router.post(
    "/mfa/verify",
    mfaEnrollmentLimiter,
    requireAuth({ allowMfaVerification: true }),
    async (req, res) => {
      const { code } = parse(mfaCode, req.body);
      if (!req.user!.mfaVerificationRequired) {
        throw new HttpError(409, "This session is not awaiting multi-factor verification.");
      }
      const [user] = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user || !user.mfaEnabledAt || (user.role !== "admin" && user.role !== "audiologist")) {
        throw new HttpError(409, "Multi-factor authentication is not awaiting verification.");
      }
      const accepted = await consumeMfaCode(db, config, user, code);
      if (!accepted) {
        await audit(db, req, {
          action: "auth.login_failed",
          entity: "user",
          entityId: user.id,
          actorId: null,
          details: { email: user.email, reason: "mfa" },
        });
        throw new HttpError(400, "The authenticator or recovery code is invalid.");
      }
      await db.update(sessions).set({ mfaVerified: true }).where(eq(sessions.id, req.sessionId!));
      await audit(db, req, { action: "auth.mfa_verified", entity: "user", entityId: user.id });
      res.status(204).end();
    },
  );

  return router;
}

async function consumeMfaCode(
  db: Ctx["db"],
  config: Ctx["config"],
  user: typeof users.$inferSelect,
  code: string,
) {
  if (/^\d{6}$/.test(code)) {
    if (!user.mfaSecretEncrypted || !config.MFA_ENCRYPTION_KEY) {
      throw new Error("An MFA-enabled account is missing its encrypted secret or encryption key.");
    }
    const counter = verifyTotp(decryptTotpSecret(user.mfaSecretEncrypted, config.MFA_ENCRYPTION_KEY), code);
    if (counter === null) return false;
    const [used] = await db
      .update(users)
      .set({ mfaLastCounter: counter })
      .where(and(eq(users.id, user.id), or(isNull(users.mfaLastCounter), lt(users.mfaLastCounter, counter))))
      .returning({ id: users.id });
    return Boolean(used);
  }

  const hash = hashRecoveryCode(code);
  if (!user.mfaRecoveryHashes.includes(hash)) return false;
  const [updated] = await db
    .update(users)
    .set({ mfaRecoveryHashes: user.mfaRecoveryHashes.filter((stored) => stored !== hash) })
    .where(and(eq(users.id, user.id), sql`${users.mfaRecoveryHashes} @> ${JSON.stringify([hash])}::jsonb`))
    .returning({ id: users.id });
  return Boolean(updated);
}
