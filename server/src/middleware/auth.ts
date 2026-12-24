import type { RequestHandler } from "express";
import type { Config } from "../config";
import type { Db } from "../db/client";
import type { StaffRole } from "../db/schema";
import { HttpError } from "../lib/http";
import { cookieOptions, findSession, SESSION_COOKIE, type SessionUser } from "../lib/sessions";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
      sessionId?: string;
    }
  }
}

/** Reads the session cookie and sets req.user when it's valid. Never rejects by itself. */
export function loadSession(ctx: { db: Db; config: Config }): RequestHandler {
  return async (req, res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === "string" && token) {
      const found = await findSession(ctx.db, ctx.config, token);
      if (found) {
        req.user = found.user;
        req.sessionId = found.id;
        if (found.refreshed) res.cookie(SESSION_COOKIE, token, cookieOptions(ctx.config));
      } else {
        const { maxAge: _maxAge, ...options } = cookieOptions(ctx.config);
        res.clearCookie(SESSION_COOKIE, options);
      }
    }
    next();
  };
}

/**
 * Requires a signed-in staff member. Someone with a temporary password can only
 * see who they are, change the password, or sign out.
 */
export function requireAuth(
  options: { allowTemporaryPassword?: boolean; allowMfaEnrollment?: boolean; allowMfaVerification?: boolean } = {},
): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new HttpError(401, "Please sign in.");
    if (req.user.mustChangePassword && !options.allowTemporaryPassword) {
      throw new HttpError(403, "Change your temporary password first.", "password_change_required");
    }
    if (req.user.mfaEnrollmentRequired && !options.allowMfaEnrollment) {
      throw new HttpError(403, "Set up multi-factor authentication before continuing.", "mfa_setup_required");
    }
    if (req.user.mfaVerificationRequired && !options.allowMfaVerification) {
      throw new HttpError(403, "Verify multi-factor authentication before continuing.", "mfa_verification_required");
    }
    next();
  };
}

export function requireRole(...roles: StaffRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new HttpError(401, "Please sign in.");
    if (!roles.includes(req.user.role)) throw new HttpError(403, "Your role can't do this.");
    next();
  };
}
