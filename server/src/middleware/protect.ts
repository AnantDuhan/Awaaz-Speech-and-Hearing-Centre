import type { RequestHandler } from "express";
import { HttpError } from "../lib/http";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Refuses changes sent from other websites (cross-site request forgery). The
 * session cookie is SameSite=Lax as well; this is the second lock.
 */
export function sameSiteOnly(allowedOrigins: string[]): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method) || allowedOrigins.length === 0) return next();
    const origin = req.get("origin");
    if (origin && !allowedOrigins.includes(origin)) {
      throw new HttpError(403, "This request came from another website.");
    }
    next();
  };
}

/** API responses hold health data: browsers and proxies must not keep copies. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
};

/** Logs method, path, status and time. Never query strings or bodies: they can hold patient names. */
export const requestLog: RequestHandler = (req, res, next) => {
  const start = performance.now();
  res.on("finish", () => {
    const path = req.originalUrl.split("?")[0];
    console.log(`${req.method} ${path} ${res.statusCode} ${Math.round(performance.now() - start)}ms`);
  });
  next();
};
