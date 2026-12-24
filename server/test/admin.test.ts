import request from "supertest";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayInIndia } from "../src/lib/reports";
import { newPatient, reportData, setup } from "./helpers";

let t: Awaited<ReturnType<typeof setup>>;
let admin: Awaited<ReturnType<typeof t.as>>;
let adminUser: Awaited<ReturnType<typeof t.addUser>>;

beforeAll(async () => {
  t = await setup();
  adminUser = await t.addUser("admin");
  admin = await t.signIn(adminUser);
});
afterAll(() => t.close());

describe("staff accounts", () => {
  it("are for admins only", async () => {
    const frontdesk = await t.as("frontdesk");
    const audiologist = await t.as("audiologist");
    await frontdesk.get("/api/users").expect(403);
    await audiologist.get("/api/users").expect(403);
    await audiologist.get("/api/audit").expect(403);
  });

  it("are created with a temporary password that must be changed", async () => {
    const res = await admin
      .post("/api/users")
      .send({ name: "New Staff", email: "New.Staff@Awaaz.test", role: "frontdesk", branchId: t.branches[0].id, temporaryPassword: "temporary-123" })
      .expect(201);
    expect(res.body.user).toMatchObject({ email: "new.staff@awaaz.test", mustChangePassword: true });
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/);
    await admin
      .post("/api/users")
      .send({ name: "Copy", email: "new.staff@awaaz.test", role: "frontdesk", branchId: t.branches[0].id, temporaryPassword: "temporary-123" })
      .expect(409);

    const agent = request.agent(t.app);
    await agent.post("/api/auth/login").send({ email: "new.staff@awaaz.test", password: "temporary-123" }).expect(200);
    await agent.get("/api/reports").expect(403);

    const list = await admin.get("/api/users").expect(200);
    expect(list.body.items.find((u: { email: string }) => u.email === "new.staff@awaaz.test").branchName).toBe("Kashipur (Main Branch)");
    await admin
      .post("/api/users")
      .send({ name: "Unassigned", email: "unassigned@awaaz.test", role: "frontdesk", temporaryPassword: "temporary-123" })
      .expect(400);
  });

  it("deletes an unused staff account and records who removed it", async () => {
    const { body } = await admin
      .post("/api/users")
      .send({
        name: "Unused Staff",
        email: "unused@awaaz.test",
        role: "frontdesk",
        branchId: t.branches[0].id,
        temporaryPassword: "temporary-123",
      })
      .expect(201);

    await admin.delete(`/api/users/${body.user.id}`).expect(204);
    const list = await admin.get("/api/users").expect(200);
    expect(list.body.items.some((user: { id: string }) => user.id === body.user.id)).toBe(false);

    const log = await admin.get("/api/audit").query({ entity: "user", entityId: body.user.id }).expect(200);
    expect(log.body.items.map((entry: { action: string }) => entry.action)).toContain("user.delete");
  });

  it("deletes staff accounts with activity, preserving audit attribution and ending sessions", async () => {
    await admin
      .post("/api/users")
      .send({
        name: "Used Staff",
        email: "used@awaaz.test",
        role: "frontdesk",
        branchId: t.branches[0].id,
        temporaryPassword: "temporary-123",
      })
      .expect(201);
    const staff = await t.signIn({ email: "used@awaaz.test", password: "temporary-123" });
    const { body } = await admin.get("/api/users").expect(200);
    const used = body.items.find((user: { email: string }) => user.email === "used@awaaz.test");

    await staff.get("/api/auth/me").expect(200);
    await admin.delete(`/api/users/${used.id}`).expect(204);
    await staff.get("/api/auth/me").expect(401);

    const log = await admin.get("/api/audit").query({ userId: used.id }).expect(200);
    expect(log.body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: "auth.login", userName: "Used Staff" })]),
    );
  });

  it("always keep one active admin, and admins can't lock themselves out", async () => {
    await admin.patch(`/api/users/${adminUser.id}`).send({ active: false }).expect(400);
    await admin.patch(`/api/users/${adminUser.id}`).send({ role: "audiologist" }).expect(400);
    await admin.delete(`/api/users/${adminUser.id}`).expect(400);
    const other = await t.addUser("admin");
    await admin.patch(`/api/users/${other.id}`).send({ role: "audiologist" }).expect(200);
  });

  it("reset passwords sign the person out everywhere", async () => {
    const user = await t.addUser("audiologist");
    const agent = await t.signIn(user);
    await admin.post(`/api/users/${user.id}/reset-password`).send({ temporaryPassword: "fresh-temporary-1" }).expect(204);
    await agent.get("/api/auth/me").expect(401);
    const again = await t.signIn({ email: user.email, password: "fresh-temporary-1" });
    const me = await again.get("/api/auth/me").expect(200);
    expect(me.body.user.mustChangePassword).toBe(true);
  });
});

describe("branches", () => {
  it("are listed for all staff and managed by admins", async () => {
    const frontdesk = await t.as("frontdesk");
    const list = await frontdesk.get("/api/branches").expect(200);
    expect(list.body.items.map((b: { code: string }) => b.code)).toEqual(["KSP"]);
    await frontdesk.post("/api/branches").send({ code: "HLD", name: "Haldwani" }).expect(403);
    const created = await admin.post("/api/branches").send({ code: "HLD", name: "Haldwani" }).expect(201);
    await admin.post("/api/branches").send({ code: "HLD", name: "Again" }).expect(409);
    await admin.patch(`/api/branches/${created.body.branch.id}`).send({ active: false }).expect(200);
    await admin.post("/api/branches").send({ code: "toolongcode", name: "x" }).expect(400);
  });

  it("keeps patient and report data within the assigned branch", async () => {
    const secondBranch = (await admin.post("/api/branches").send({ code: "MRT", name: "Meerut" }).expect(201)).body.branch;
    const secondStaff = await admin
      .post("/api/users")
      .send({
        name: "Jaspur Front Desk",
        email: "jaspur@awaaz.test",
        role: "frontdesk",
        branchId: secondBranch.id,
        temporaryPassword: "temporary-123",
      })
      .expect(201);
    const jaspur = request.agent(t.app);
    await jaspur.post("/api/auth/login").send({ email: secondStaff.body.user.email, password: "temporary-123" }).expect(200);
    await jaspur
      .post("/api/auth/password")
      .send({ currentPassword: "temporary-123", newPassword: "new-temporary-123" })
      .expect(204);
    const kashipur = await t.as("frontdesk");
    const patient = (await kashipur.post("/api/patients").send(newPatient({ name: "Kashipur Patient" })).expect(201)).body.patient;
    const report = (
      await kashipur
        .post("/api/reports")
        .send({ patientId: patient.id, testDate: todayInIndia(), data: reportData() })
        .expect(201)
    ).body.report;

    expect((await jaspur.get("/api/branches").expect(200)).body.items.map((b: { id: string }) => b.id)).toEqual([secondBranch.id]);
    expect((await jaspur.get("/api/patients").expect(200)).body.total).toBe(0);
    await jaspur.get(`/api/patients/${patient.id}`).expect(404);
    expect((await jaspur.get("/api/reports").expect(200)).body.total).toBe(0);
    await jaspur.get(`/api/reports/${report.id}`).expect(404);
    await jaspur.get("/api/patients").query({ branchId: t.branches[0].id }).expect(403);
    await jaspur.get("/api/stats/overview").query({ branchId: t.branches[0].id }).expect(403);
    expect((await jaspur.get("/api/stats/overview").expect(200)).body.patients).toBe(0);
  });
});

describe("audit log", () => {
  it("records actions without patient names or results", async () => {
    const frontdesk = await t.as("frontdesk");
    const { body } = await frontdesk.post("/api/patients").send(newPatient({ name: "Private Person" })).expect(201);
    await frontdesk.post("/api/reports").send({ patientId: body.patient.id, testDate: todayInIndia(), data: reportData() });
    await frontdesk.get(`/api/patients/${body.patient.id}`).expect(200);

    const log = await admin.get("/api/audit").query({ pageSize: 200 }).expect(200);
    const actions = log.body.items.map((entry: { action: string }) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(["auth.login", "patient.create", "report.create", "patient.view"]));
    expect(JSON.stringify(log.body)).not.toContain("Private Person");
    expect(JSON.stringify(log.body)).not.toContain("9000000001");
  });

  it("can't be edited or wiped, even directly in the database", async () => {
    await expect(t.db.execute(sql`update audit_log set action = 'nothing'`)).rejects.toThrow();
    await expect(t.db.execute(sql`update audit_log set user_name = 'Someone else'`)).rejects.toThrow();
    await expect(t.db.execute(sql`delete from audit_log`)).rejects.toThrow();
    await expect(t.db.execute(sql`truncate audit_log`)).rejects.toThrow();
    const log = await admin.get("/api/audit").expect(200);
    expect(log.body.total).toBeGreaterThan(0);
  });

});

describe("dashboard numbers", () => {
  it("count patients, this month's reports, drafts and degree bands", async () => {
    const frontdesk = await t.as("frontdesk");
    const audiologist = await t.as("audiologist");
    const { body } = await frontdesk.post("/api/patients").send(newPatient({ name: "Stats Person" })).expect(201);
    const report = await frontdesk
      .post("/api/reports")
      .send({ patientId: body.patient.id, testDate: todayInIndia(), data: reportData() })
      .expect(201);
    await audiologist.post(`/api/reports/${report.body.report.id}/finalize`).expect(200);

    const stats = await frontdesk.get("/api/stats/overview").expect(200);
    expect(stats.body.patients).toBeGreaterThanOrEqual(2);
    expect(stats.body.reportsThisMonth).toBeGreaterThanOrEqual(2);
    expect(stats.body.openDrafts).toBeGreaterThanOrEqual(1);
    expect(stats.body.monthly).toHaveLength(12);
    expect(stats.body.monthly[11].month).toBe(todayInIndia().slice(0, 7));
    expect(stats.body.degreeBandsLast90Days).toHaveLength(7);
    const band = (label: string) =>
      stats.body.degreeBandsLast90Days.find((b: { band: string }) => b.band === label).ears;
    expect(band("Mild Hearing Loss")).toBe(1);
    expect(band("Normal Hearing Level")).toBe(1);
    expect(stats.body.byBranch[0]).toMatchObject({ branchName: "Kashipur (Main Branch)" });
  });
});
