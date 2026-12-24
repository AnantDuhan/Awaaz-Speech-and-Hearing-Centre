import type { ErrorRequestHandler } from "express";
import { ZodError, type ZodType } from "zod";

/** An error with an HTTP status and a message that is safe to show staff. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = codeFor(status),
  ) {
    super(message);
  }
}

function codeFor(status: number) {
  return (
    { 400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 409: "conflict", 429: "too_many_requests" }[
      status
    ] ?? "error"
  );
}

export const notFound = (what: string) => new HttpError(404, `${what} not found.`);

/** Parses input with a zod schema; a mismatch becomes a 400 listing what's wrong. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  return schema.parse(input);
}

/** True when a database error (or its cause) is a unique-constraint violation. */
export function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    if (typeof e === "object" && "code" in e && (e as { code?: unknown }).code === "23505") return true;
    e = typeof e === "object" && "cause" in e ? (e as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: "validation",
      message: "Some details are missing or not valid.",
      issues: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.code, message: error.message });
    return;
  }
  if (error?.type === "entity.parse.failed") {
    res.status(400).json({ error: "bad_request", message: "The request body isn't valid JSON." });
    return;
  }
  if (error?.type === "entity.too.large") {
    res.status(413).json({ error: "too_large", message: "The request is too large." });
    return;
  }
  // Unexpected: log the details server-side only. Messages never include patient data.
  console.error("Unexpected error:", error);
  res.status(500).json({ error: "server_error", message: "Something went wrong on the server." });
};
