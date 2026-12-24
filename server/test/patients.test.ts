import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { patients } from "../src/db/schema";
import { nextPatientCrNo } from "../src/lib/patientCrNo";
import { newPatient, reportData, setup } from "./helpers";

let t: Awaited<ReturnType<typeof setup>>;
let frontdesk: Awaited<ReturnType<typeof t.as>>;
let admin: Awaited<ReturnType<typeof t.as>>;

beforeAll(async () => {
  t = await setup();
  frontdesk = await t.as("frontdesk");
  admin = await t.as("admin");
});
afterAll(() => t.close());

describe("patients", () => {
  it("assigns each registered patient a unique C.R. No. and dates consent", async () => {
    const [res, concurrent] = await Promise.all([
      frontdesk.post("/api/patients").send(newPatient()).expect(201),
      frontdesk.post("/api/patients").send(newPatient({ name: "Concurrent Patient" })).expect(201),
    ]);
    expect(res.body.patient).toMatchObject({ name: "Test Patient", consentBy: "self", noticeVersion: "2026-12-v2" });
    expect(res.body.patient.crNo).toMatch(/^CR-\d{4}-\d{3,}$/);
    expect(concurrent.body.patient.crNo).toMatch(/^CR-\d{4}-\d{3,}$/);
    expect(concurrent.body.patient.crNo).not.toBe(res.body.patient.crNo);
    expect(res.body.patient.consentAt).toBeTruthy();
    // Defaults to the staff member's branch.
    expect(res.body.patient.homeBranchId).toBe(t.branches[0].id);
  });

  it("needs a guardian's name when a guardian consents", async () => {
    await frontdesk.post("/api/patients").send(newPatient({ name: "Test Child", consentBy: "guardian" })).expect(400);
    const res = await frontdesk
      .post("/api/patients")
      .send(newPatient({ name: "Test Child", consentBy: "guardian", guardianName: "Test Parent", guardianRelation: "Mother" }))
      .expect(201);
    expect(res.body.patient.guardianName).toBe("Test Parent");
  });

  it("does not accept caller-supplied C.R. Nos.", async () => {
    const [first, second] = await Promise.all([
      frontdesk.post("/api/patients").send(newPatient({ name: "First patient", crNo: "CR-2002" })).expect(201),
      frontdesk.post("/api/patients").send(newPatient({ name: "Second patient", crNo: "CR-2002" })).expect(201),
    ]);
    expect(first.body.patient.crNo).toMatch(/^CR-\d{4}-\d{3,}$/);
    expect(second.body.patient.crNo).toMatch(/^CR-\d{4}-\d{3,}$/);
    expect(second.body.patient.crNo).not.toBe(first.body.patient.crNo);
  });

  it("starts a new C.R. number sequence each calendar year in India time", async () => {
    const lastNight = new Date("2098-12-31T18:00:00.000Z");
    const newYear = new Date("2098-12-31T19:00:00.000Z");
    const register = (date: Date) =>
      t.db.transaction(async (tx) => {
        const crNo = await nextPatientCrNo(tx, date);
        await tx.insert(patients).values({ crNo, name: `Year test ${crNo}`, consentBy: "self", noticeVersion: "test" });
        return crNo;
      });
    await expect(register(lastNight)).resolves.toBe("CR-2098-001");
    await expect(register(newYear)).resolves.toBe("CR-2099-001");
    await expect(register(newYear)).resolves.toBe("CR-2099-002");
  });

  it("finds patients by name, number or mobile, and masks mobiles in the list", async () => {
    const created = await frontdesk
      .post("/api/patients")
      .send(newPatient({ name: "Searchable Person", mobile: "98765 43210" }))
      .expect(201);
    const byName = await frontdesk.get("/api/patients").query({ q: "searchable" }).expect(200);
    expect(byName.body.total).toBe(1);
    expect(byName.body.items[0].mobile).toBe("98••••••10");
    const byMobile = await frontdesk.get("/api/patients").query({ q: "43210" }).expect(200);
    expect(byMobile.body.items.map((p: { name: string }) => p.name)).toEqual(["Searchable Person"]);
    const byCr = await frontdesk.get("/api/patients").query({ q: created.body.patient.crNo.toLowerCase() }).expect(200);
    expect(byCr.body.total).toBe(1);
    // "%" is searched for literally, not as "match anything".
    const literal = await frontdesk.get("/api/patients").query({ q: "%" }).expect(200);
    expect(literal.body.total).toBe(0);
  });

  it("shows the full profile with the patient's reports", async () => {
    const { body } = await frontdesk.post("/api/patients").send(newPatient({ name: "Profile Person" })).expect(201);
    await frontdesk
      .post("/api/reports")
      .send({ patientId: body.patient.id, testDate: "2026-12-01", data: reportData() })
      .expect(201);
    const profile = await frontdesk.get(`/api/patients/${body.patient.id}`).expect(200);
    expect(profile.body.patient.mobile).toBe("9000000001");
    expect(profile.body.reports).toHaveLength(1);
    expect(profile.body.reports[0]).toMatchObject({ status: "draft", ptaRight: 40, bandRight: "Mild Hearing Loss" });

    const list = await frontdesk.get("/api/patients").query({ q: "Profile Person" }).expect(200);
    expect(list.body.items[0]).toMatchObject({ reportCount: 1, lastTestDate: "2026-12-01" });
  });

  it("updates details, and re-dates consent when who consented changes", async () => {
    const { body } = await frontdesk
      .post("/api/patients")
      .send(newPatient({ name: "Growing Child", consentBy: "guardian", guardianName: "Test Parent" }))
      .expect(201);
    const before = body.patient;
    await t.db.update(patients).set({ noticeVersion: "2024-01-v1" }).where(eq(patients.id, before.id));
    const res = await frontdesk.patch(`/api/patients/${before.id}`).send({ consentBy: "self", address: "New Address" }).expect(200);
    expect(res.body.patient.address).toBe("New Address");
    expect(new Date(res.body.patient.consentAt).getTime()).toBeGreaterThan(new Date(before.consentAt).getTime());
    expect(res.body.patient.noticeVersion).toBe("2024-01-v1");
  });

  it("returns 404 for unknown or malformed ids", async () => {
    await frontdesk.get("/api/patients/00000000-0000-4000-8000-000000000000").expect(404);
    await frontdesk.get("/api/patients/not-an-id").expect(404);
  });

  it("lets only an admin erase a patient, with a reason, taking their reports too", async () => {
    const { body } = await frontdesk.post("/api/patients").send(newPatient({ name: "Leaving Person" })).expect(201);
    const id = body.patient.id;
    const report = await frontdesk.post("/api/reports").send({ patientId: id, testDate: "2026-12-02", data: reportData() });
    await frontdesk.delete(`/api/patients/${id}`).send({ reason: "Asked to be removed" }).expect(403);
    await admin.delete(`/api/patients/${id}`).send({}).expect(400);
    await admin.delete(`/api/patients/${id}`).send({ reason: "Patient withdrew consent" }).expect(204);
    await frontdesk.get(`/api/patients/${id}`).expect(404);
    await frontdesk.get(`/api/reports/${report.body.report.id}`).expect(404);

    const log = await admin.get("/api/audit").query({ entity: "patient", entityId: id }).expect(200);
    const erase = log.body.items.find((entry: { action: string }) => entry.action === "patient.erase");
    expect(erase.details).toMatchObject({ reason: "Patient withdrew consent", reportsErased: 1 });
    expect(JSON.stringify(log.body)).not.toContain("Leaving Person");
  });

  it("exports everything about a patient for an access request (admin only)", async () => {
    const { body } = await frontdesk.post("/api/patients").send(newPatient({ name: "Asking Person" })).expect(201);
    const id = body.patient.id;
    await frontdesk.post("/api/reports").send({ patientId: id, testDate: "2026-12-03", data: reportData() }).expect(201);
    await frontdesk.get(`/api/patients/${id}/export`).expect(403);
    const res = await admin.get(`/api/patients/${id}/export`).expect(200);
    expect(res.headers["content-disposition"]).toContain(`patient-${id}.json`);
    expect(res.body.patient.name).toBe("Asking Person");
    expect(res.body.reports[0].versions[0].data.thresholds.right.ac["500"].value).toBe("30");
    expect(res.body.accessHistory.map((entry: { action: string }) => entry.action)).toContain("patient.create");
  });
});
