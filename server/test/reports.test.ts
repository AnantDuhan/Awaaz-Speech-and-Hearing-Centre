import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { baseReportNo } from "../src/lib/reports";
import { newPatient, reportData, setup } from "./helpers";

let t: Awaited<ReturnType<typeof setup>>;
let frontdesk: Awaited<ReturnType<typeof t.as>>;
let audiologist: Awaited<ReturnType<typeof t.as>>;
let admin: Awaited<ReturnType<typeof t.as>>;
let patientId: string;

beforeAll(async () => {
  t = await setup();
  frontdesk = await t.as("frontdesk");
  audiologist = await t.as("audiologist");
  admin = await t.as("admin");
  const { body } = await frontdesk.post("/api/patients").send(newPatient({ name: "Report Person" })).expect(201);
  patientId = body.patient.id;
});
afterAll(() => t.close());
afterEach(() => {
  vi.useRealTimers();
});

const draft = (overrides: Record<string, unknown> = {}) => ({
  patientId,
  testDate: "2026-12-10",
  data: reportData(),
  ...overrides,
});

describe("report numbers", () => {
  it("follow the report tool's AWZ-YYMMDD-HHMM format in India time", () => {
    // 05:00 UTC is 10:30 in India.
    expect(baseReportNo(new Date("2026-12-24T05:00:00Z"))).toBe("AWZ-261224-1030");
    // 20:00 UTC is already the next day in India.
    expect(baseReportNo(new Date("2026-12-24T20:00:00Z"))).toBe("AWZ-261225-0130");
  });

  it("get -2, -3 when several reports start in the same minute", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T05:00:10Z"));
    const numbers = [];
    for (let i = 0; i < 3; i++) {
      const res = await frontdesk.post("/api/reports").send(draft()).expect(201);
      numbers.push(res.body.report.reportNo);
    }
    expect(numbers).toEqual(["AWZ-261224-1030", "AWZ-261224-1030-2", "AWZ-261224-1030-3"]);
  });

  it("refuses a number someone else already used", async () => {
    await frontdesk.post("/api/reports").send(draft({ reportNo: "AWZ-PAPER-0001" })).expect(201);
    const res = await frontdesk.post("/api/reports").send(draft({ reportNo: "AWZ-PAPER-0001" })).expect(409);
    expect(res.body.message).toContain("AWZ-PAPER-0001");
  });
});

describe("report content", () => {
  it("works out PTA and degree exactly like the printed report", async () => {
    const res = await frontdesk.post("/api/reports").send(draft()).expect(201);
    const { body } = await frontdesk.get(`/api/reports/${res.body.report.id}`).expect(200);
    expect(body.report.status).toBe("draft");
    expect(body.version).toMatchObject({
      version: 1,
      ptaRight: 40,
      ptaLeft: 15,
      bandRight: "Mild Hearing Loss",
      bandLeft: "Normal Hearing Level",
      degreeRight: "Mild Hearing Loss",
    });
  });

  it("uses the audiologist's chosen degree and type when given", async () => {
    const data = reportData({
      degree: { right: "Moderate Hearing Loss", left: "" },
      lossType: { right: "Mixed", left: "Sensorineural" },
    });
    const res = await frontdesk.post("/api/reports").send(draft({ data })).expect(201);
    const { body } = await frontdesk.get(`/api/reports/${res.body.report.id}`).expect(200);
    expect(body.version.degreeRight).toBe("Moderate Mixed Hearing Loss");
    // "Normal Hearing Level" takes no type, exactly as on paper.
    expect(body.version.degreeLeft).toBe("Normal Hearing Level");
  });

  it("leaves PTA empty when 500, 1000 or 2000 Hz is missing or no response", async () => {
    const data = reportData();
    delete data.thresholds.right.ac["2000"];
    data.thresholds.left.ac["1000"] = { value: "120", status: "nr" };
    const res = await frontdesk.post("/api/reports").send(draft({ data })).expect(201);
    const { body } = await frontdesk.get(`/api/reports/${res.body.report.id}`).expect(200);
    expect(body.version).toMatchObject({ ptaRight: null, ptaLeft: null, bandRight: null, degreeRight: null });
  });

  it("rejects impossible values", async () => {
    const tooLoud = reportData();
    tooLoud.thresholds.right.ac["500"] = { value: "130", status: "" };
    await frontdesk.post("/api/reports").send(draft({ data: tooLoud })).expect(400);

    const madeUpDegree = reportData({ degree: { right: "Very Bad Hearing Loss", left: "" } });
    await frontdesk.post("/api/reports").send(draft({ data: madeUpDegree })).expect(400);

    const unknownFrequency = reportData();
    (unknownFrequency.thresholds.right.ac as Record<string, unknown>)["900"] = { value: "20", status: "" };
    await frontdesk.post("/api/reports").send(draft({ data: unknownFrequency })).expect(400);

    const bcAt8k = reportData();
    (bcAt8k.thresholds.right.bc as Record<string, unknown>)["8000"] = { value: "20", status: "" };
    await frontdesk.post("/api/reports").send(draft({ data: bcAt8k })).expect(400);

    await frontdesk.post("/api/reports").send(draft({ testDate: "24/12/2026" })).expect(400);
    await frontdesk.post("/api/reports").send(draft({ patientId: "00000000-0000-4000-8000-000000000000" })).expect(404);
  });
});

describe("report lifecycle", () => {
  it("lets anyone edit a draft, but only an audiologist or admin finalise it", async () => {
    const { body } = await frontdesk.post("/api/reports").send(draft()).expect(201);
    const id = body.report.id;
    const edited = reportData();
    edited.thresholds.right.ac["1000"] = { value: "55", status: "" };
    await frontdesk.patch(`/api/reports/${id}`).send({ data: edited, testDate: "2026-12-11" }).expect(200);
    const after = await frontdesk.get(`/api/reports/${id}`).expect(200);
    expect(after.body.report.testDate).toBe("2026-12-11");
    expect(after.body.version.ptaRight).toBe(45);

    await frontdesk.post(`/api/reports/${id}/finalize`).expect(403);
    const final = await audiologist.post(`/api/reports/${id}/finalize`).expect(200);
    expect(final.body.report.status).toBe("final");
    expect(final.body.report.finalizedAt).toBeTruthy();
    await audiologist.post(`/api/reports/${id}/finalize`).expect(409);
  });

  it("never changes a final report: corrections become a new version with a reason", async () => {
    const { body } = await frontdesk.post("/api/reports").send(draft()).expect(201);
    const id = body.report.id;
    await audiologist.post(`/api/reports/${id}/finalize`).expect(200);

    const corrected = reportData();
    corrected.thresholds.left.ac["2000"] = { value: "35", status: "" };
    await frontdesk.patch(`/api/reports/${id}`).send({ data: corrected }).expect(409);
    await frontdesk.delete(`/api/reports/${id}`).expect(409);
    await frontdesk.post(`/api/reports/${id}/amend`).send({ data: corrected, reason: "Typo at 2 kHz" }).expect(403);
    await audiologist.post(`/api/reports/${id}/amend`).send({ data: corrected }).expect(400);
    const amended = await audiologist
      .post(`/api/reports/${id}/amend`)
      .send({ data: corrected, reason: "Left 2 kHz entered wrongly" })
      .expect(201);
    expect(amended.body.report.currentVersion).toBe(2);

    const current = await frontdesk.get(`/api/reports/${id}`).expect(200);
    expect(current.body.version).toMatchObject({ version: 2, ptaLeft: 20, reason: "Left 2 kHz entered wrongly" });

    const versions = await frontdesk.get(`/api/reports/${id}/versions`).expect(200);
    expect(versions.body.items.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    const original = await frontdesk.get(`/api/reports/${id}/versions/1`).expect(200);
    expect(original.body.version.data.thresholds.left.ac["2000"].value).toBe("20");
    expect(original.body.version.ptaLeft).toBe(15);
    await frontdesk.get(`/api/reports/${id}/versions/3`).expect(404);
  });

  it("deletes drafts and logs it", async () => {
    const { body } = await frontdesk.post("/api/reports").send(draft()).expect(201);
    await frontdesk.delete(`/api/reports/${body.report.id}`).expect(204);
    await frontdesk.get(`/api/reports/${body.report.id}`).expect(404);
    const log = await admin.get("/api/audit").query({ entityId: body.report.id }).expect(200);
    expect(log.body.items.map((entry: { action: string }) => entry.action)).toEqual(["report.delete_draft", "report.create"]);
  });

  it("logs who opened a report", async () => {
    const { body } = await frontdesk.post("/api/reports").send(draft()).expect(201);
    await audiologist.get(`/api/reports/${body.report.id}`).expect(200);
    const log = await admin.get("/api/audit").query({ entityId: body.report.id, action: "report.view" }).expect(200);
    expect(log.body.items).toHaveLength(1);
    expect(log.body.items[0].userName).toMatch(/audiologist/);
    expect(log.body.items[0].details).toMatchObject({ reportNo: body.report.reportNo, version: 1 });
  });
});

describe("report search", () => {
  it("filters by status, patient name, number and date", async () => {
    const { body: other } = await frontdesk.post("/api/patients").send(newPatient({ name: "Filter Person" })).expect(201);
    const a = await frontdesk
      .post("/api/reports")
      .send({ patientId: other.patient.id, testDate: "2026-11-05", data: reportData() })
      .expect(201);
    await frontdesk
      .post("/api/reports")
      .send({ patientId: other.patient.id, testDate: "2026-11-20", data: reportData() })
      .expect(201);
    await audiologist.post(`/api/reports/${a.body.report.id}/finalize`).expect(200);

    const byName = await frontdesk.get("/api/reports").query({ q: "filter person" }).expect(200);
    expect(byName.body.total).toBe(2);
    expect(byName.body.items[0].testDate).toBe("2026-11-20");
    expect(byName.body.items[0].patientName).toBe("Filter Person");

    const finals = await frontdesk.get("/api/reports").query({ patientId: other.patient.id, status: "final" }).expect(200);
    expect(finals.body.items.map((r: { id: string }) => r.id)).toEqual([a.body.report.id]);

    const early = await frontdesk
      .get("/api/reports")
      .query({ patientId: other.patient.id, from: "2026-11-01", to: "2026-11-10" })
      .expect(200);
    expect(early.body.total).toBe(1);

    const byNumber = await frontdesk.get("/api/reports").query({ q: a.body.report.reportNo }).expect(200);
    expect(byNumber.body.items[0].id).toBe(a.body.report.id);
  });
});
