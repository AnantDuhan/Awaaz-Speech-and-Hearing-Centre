import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8787),
  /**
   * Postgres connection string in production (e.g. from Neon or Supabase).
   * "pglite://<folder>" runs an embedded Postgres in a local folder, and
   * "pglite://memory" keeps it in memory (tests).
   */
  DATABASE_URL: z.string().min(1).default("pglite://./.data/dev"),
  /** Sites allowed to send changes, comma-separated, e.g. https://awaaz-speech-hearing.netlify.app */
  ALLOWED_ORIGINS: z.string().default(""),
  /** Express "trust proxy" setting: how many proxies sit in front (Netlify + host = 2). */
  TRUST_PROXY: z.string().default("loopback"),
  SESSION_IDLE_HOURS: z.coerce.number().positive().default(12),
  SESSION_MAX_DAYS: z.coerce.number().positive().default(7),
  MFA_ENCRYPTION_KEY: z.preprocess((value) => (value === "" ? undefined : value), z.string().regex(/^[a-f\d]{64}$/i).optional()),
});

export type Config = z.infer<typeof schema> & {
  allowedOrigins: string[];
  secureCookies: boolean;
  trustProxy: boolean | number | string;
};

/** Version of the privacy notice patients are shown when they're registered. */
export const NOTICE_VERSION = "2026-12-v2";

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.parse(env);
  if (parsed.NODE_ENV === "production") {
    if (parsed.DATABASE_URL.startsWith("pglite:")) {
      throw new Error("Production needs a real Postgres database (DATABASE_URL=postgres://…), not the embedded one.");
    }
    if (!parsed.ALLOWED_ORIGINS.trim()) {
      throw new Error("Set ALLOWED_ORIGINS to the site's address, e.g. https://awaaz-speech-hearing.netlify.app");
    }
    if (!parsed.MFA_ENCRYPTION_KEY) {
      throw new Error("Set MFA_ENCRYPTION_KEY to 32 random bytes encoded as 64 hexadecimal characters.");
    }
  }
  const trust = parsed.TRUST_PROXY;
  return {
    ...parsed,
    allowedOrigins: parsed.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
    secureCookies: parsed.NODE_ENV === "production",
    trustProxy: /^\d+$/.test(trust) ? Number(trust) : trust === "true" ? true : trust === "false" ? false : trust,
  };
}
