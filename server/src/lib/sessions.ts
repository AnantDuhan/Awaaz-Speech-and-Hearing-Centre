import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions } from "express";
import { and, eq, gt, lt, ne } from "drizzle-orm";
import type { Config } from "../config";
import type { Db } from "../db/client";
import { sessions, users, type StaffRole } from "../db/schema";

export const SESSION_COOKIE = "aawaz_session";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  branchId: string | null;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  mfaEnrollmentRequired: boolean;
  mfaVerificationRequired: boolean;
};

const HOUR = 3_600_000;
const tokenId = (token: string) => createHash("sha256").update(token).digest("hex");

export function cookieOptions(config: Config): CookieOptions {
  return {
    httpOnly: true,
    secure: config.secureCookies,
    sameSite: "lax",
    path: "/api",
    maxAge: config.SESSION_IDLE_HOURS * HOUR,
  };
}

export async function createSession(
  db: Db,
  config: Config,
  userId: string,
  meta: { ip?: string; userAgent?: string; mfaVerified: boolean },
) {
  // Tidy up: sessions that have ended are no use to anyone.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    id: tokenId(token),
    userId,
    expiresAt: new Date(Date.now() + config.SESSION_IDLE_HOURS * HOUR),
    mfaVerified: meta.mfaVerified,
    ip: meta.ip ?? null,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
  });
  return token;
}

/**
 * The signed-in staff member for a cookie token, or null. Sessions end after
 * SESSION_IDLE_HOURS without use, and after SESSION_MAX_DAYS in any case.
 */
export async function findSession(db: Db, config: Config, token: string) {
  const id = tokenId(token);
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;

  const now = Date.now();
  const tooOld = now - row.session.createdAt.getTime() > config.SESSION_MAX_DAYS * 24 * HOUR;
  if (tooOld || !row.user.active) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  // Slide the idle timeout, writing at most every 5 minutes. The caller then
  // re-sends the cookie, so the browser keeps it for as long as the server does.
  const refreshed = now - row.session.lastSeenAt.getTime() > 5 * 60_000;
  if (refreshed) {
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(now), expiresAt: new Date(now + config.SESSION_IDLE_HOURS * HOUR) })
      .where(eq(sessions.id, id));
  }
  const user: SessionUser = {
    id: row.user.id,
    name: row.user.name,
    email: row.user.email,
    role: row.user.role,
    branchId: row.user.branchId,
    mustChangePassword: row.user.mustChangePassword,
    mfaEnabled: row.user.mfaEnabledAt !== null,
    mfaEnrollmentRequired: (row.user.role === "admin" || row.user.role === "audiologist") && row.user.mfaEnabledAt === null,
    mfaVerificationRequired:
      (row.user.role === "admin" || row.user.role === "audiologist") &&
      row.user.mfaEnabledAt !== null &&
      !row.session.mfaVerified,
  };
  return { id, user, refreshed };
}

export const destroySession = (db: Db, token: string) => db.delete(sessions).where(eq(sessions.id, tokenId(token)));

/** Signs a staff member out everywhere, except (optionally) the session they're using. */
export const destroyUserSessions = (db: Db, userId: string, keepSessionId?: string) =>
  db
    .delete(sessions)
    .where(keepSessionId ? and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId)) : eq(sessions.userId, userId));
