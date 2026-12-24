import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { connect } from "../src/db/client";
import { branches, users, type StaffRole } from "../src/db/schema";
import { seedBranches } from "../src/db/seed";
import { totpCode } from "../src/lib/mfa";
import { hashPassword } from "../src/lib/passwords";
import type { ReportPayload } from "../src/lib/validation";

export const ORIGIN = "https://awaaz.test";
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");

/**
 * Each test file gets its own empty database: in memory (PGlite) by default, or a
 * throwaway database on a real Postgres server when TEST_DATABASE_URL is set.
 */
async function freshDatabase() {
  const server = process.env.TEST_DATABASE_URL;
  if (!server) return { url: "pglite://memory", drop: async () => {} };
  const name = `aawaz_test_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const run = async (statement: string) => {
    const client = new pg.Client({ connectionString: server });
    await client.connect();
    try {
      await client.query(statement);
    } finally {
      await client.end();
    }
  };
  await run(`CREATE DATABASE ${name}`);
  const url = new URL(server);
  url.pathname = `/${name}`;
  return { url: url.toString(), drop: () => run(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`) };
}

/** A fresh database with the branches, and helpers to add staff and sign in. */
export async function setup() {
  const fresh = await freshDatabase();
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: fresh.url,
    ALLOWED_ORIGINS: ORIGIN,
    MFA_ENCRYPTION_KEY: "a".repeat(64),
  });
  const database = await connect(config.DATABASE_URL, migrations);
  await database.migrate();
  await seedBranches(database.db);
  const branchRows = await database.db.select().from(branches).orderBy(branches.createdAt);
  const app = createApp({ db: database.db, config });

  let count = 0;
  const mfaStates = new Map<string, { secret: string; recoveryCodes: string[] }>();
  async function addUser(role: StaffRole, options: { mustChangePassword?: boolean; password?: string } = {}) {
    count++;
    const password = options.password ?? `test-password-${count}`;
    const [user] = await database.db
      .insert(users)
      .values({
        name: `Test ${role} ${count}`,
        email: `${role}${count}@awaaz.test`,
        role,
        branchId: branchRows[0].id,
        passwordHash: await hashPassword(password),
        mustChangePassword: options.mustChangePassword ?? false,
      })
      .returning();
    return { ...user, password };
  }

  async function signIn(user: { email: string; password: string }) {
    const agent = request.agent(app);
    let login = await agent.post("/api/auth/login").send({ email: user.email, password: user.password });
    if (login.status === 401 && login.body.error === "mfa_required") {
      const state = mfaStates.get(user.email);
      if (!state?.recoveryCodes.length) throw new Error(`No unused MFA recovery code is available for ${user.email}.`);
      login = await agent
        .post("/api/auth/login")
        .send({ email: user.email, password: user.password, mfaCode: state.recoveryCodes.shift() });
    }
    if (login.status !== 200) throw new Error(`Test sign-in failed: ${login.body.message ?? login.status}`);
    if (login.body.user.mfaEnrollmentRequired) {
      if (login.body.user.mustChangePassword) {
        const newPassword = `test-login-${randomUUID()}`;
        await agent
          .post("/api/auth/password")
          .send({ currentPassword: user.password, newPassword })
          .expect(204);
        user.password = newPassword;
      }
      const setup = await agent.post("/api/auth/mfa/setup").expect(200);
      const enabled = await agent
        .post("/api/auth/mfa/enable")
        .send({ code: totpCode(setup.body.secret) })
        .expect(200);
      mfaStates.set(user.email, { secret: setup.body.secret, recoveryCodes: enabled.body.recoveryCodes });
    }
    return agent;
  }

  /** Signs in a new staff member with the given role. */
  async function as(role: StaffRole) {
    return signIn(await addUser(role));
  }

  const close = async () => {
    await database.close();
    await fresh.drop();
  };
  return { app, db: database.db, kind: database.kind, branches: branchRows, addUser, signIn, as, close };
}

const points = (values: Record<number, string>) =>
  Object.fromEntries(Object.entries(values).map(([hz, value]) => [hz, { value, status: "" as const }]));

/**
 * Report content for a made-up patient. Right ear: 30/40/50 dB at 500/1k/2k Hz, so
 * PTA 40 (Mild). Left ear: 10/15/20, so PTA 15 (Normal Hearing Level).
 */
export function reportData(overrides: Partial<ReportPayload> = {}): ReportPayload {
  return {
    patient: { name: "Test Patient", age: "34", sex: "Female", doctorName: "", mobile: "9000000001", address: "Test Nagar" },
    scaleId: "clinic",
    degree: { right: "", left: "" },
    lossType: { right: "", left: "" },
    thresholds: {
      right: {
        ac: points({ 250: "25", 500: "30", 1000: "40", 2000: "50", 4000: "55" }),
        bc: points({ 500: "25", 1000: "35", 2000: "45" }),
      },
      left: { ac: points({ 250: "10", 500: "10", 1000: "15", 2000: "20", 4000: "25" }), bc: {} },
    },
    audiologist: { name: "Test Audiologist", qualification: "BASLP", registration: "TEST-0001" },
    ...overrides,
  };
}

export const newPatient = (overrides: Record<string, unknown> = {}) => ({
  name: "Test Patient",
  sex: "Female",
  mobile: "9000000001",
  address: "Test Nagar",
  consentBy: "self",
  ...overrides,
});
