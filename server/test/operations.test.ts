import request from "supertest";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { patients } from "../src/db/schema";
import { newPatient, setup } from "./helpers";

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

describe("appointments and retention review", () => {
  it("scopes appointments to a staff member's branch and records completed visits", async () => {
    const t = await setup();
    close = t.close;
    const admin = await t.signIn(await t.addUser("admin"));
    const patient = await admin
      .post("/api/patients")
      .send(newPatient({ homeBranchId: t.branches[0].id }))
      .expect(201);
    const startsAt = new Date(Date.now() + 86_400_000).toISOString();
    const created = await admin
      .post("/api/appointments")
      .send({
        patientId: patient.body.patient.id,
        branchId: t.branches[0].id,
        startsAt,
        durationMinutes: 45,
        notes: "Bring previous report",
      })
      .expect(201);
    expect(created.body.appointment.status).toBe("scheduled");

    const secondBranch = await admin
      .post("/api/patients")
      .send(newPatient({ name: "Second Branch Patient", homeBranchId: t.branches[1].id }))
      .expect(201);
    await admin
      .post("/api/appointments")
      .send({ patientId: secondBranch.body.patient.id, branchId: t.branches[1].id, startsAt })
      .expect(201);

    const frontdesk = await t.signIn(await t.addUser("frontdesk"));
    await frontdesk.get(`/api/appointments?branchId=${t.branches[1].id}`).expect(403);
    const scoped = await frontdesk.get("/api/appointments").expect(200);
    expect(scoped.body.items).toHaveLength(1);
    expect(scoped.body.items[0].patientId).toBe(patient.body.patient.id);

    await admin.patch(`/api/appointments/${created.body.appointment.id}`).send({ status: "completed" }).expect(409);
    const completed = await admin
      .patch(`/api/appointments/${created.body.appointment.id}`)
      .send({ status: "completed", startsAt: new Date(Date.now() - 86_400_000).toISOString() })
      .expect(200);
    expect(completed.body.appointment.completedAt).toBeTruthy();
  });

  it("uses a completed appointment as the last visit when listing retention-due records", async () => {
    const t = await setup();
    close = t.close;
    const admin = await t.signIn(await t.addUser("admin"));
    const oldPatient = await admin
      .post("/api/patients")
      .send(newPatient({ name: "Old Record", homeBranchId: t.branches[0].id }))
      .expect(201);
    const visitedPatient = await admin
      .post("/api/patients")
      .send(newPatient({ name: "Recent Visit", homeBranchId: t.branches[0].id }))
      .expect(201);
    const oldCreatedAt = new Date("2000-01-01T00:00:00.000Z");
    await t.db.update(patients).set({ createdAt: oldCreatedAt }).where(eq(patients.id, oldPatient.body.patient.id));
    await t.db.update(patients).set({ createdAt: oldCreatedAt }).where(eq(patients.id, visitedPatient.body.patient.id));

    const recentVisit = new Date();
    recentVisit.setFullYear(recentVisit.getFullYear() - 8);
    const appointment = await admin
      .post("/api/appointments")
      .send({
        patientId: visitedPatient.body.patient.id,
        branchId: t.branches[0].id,
        startsAt: recentVisit.toISOString(),
      })
      .expect(201);
    await admin.patch(`/api/appointments/${appointment.body.appointment.id}`).send({ status: "completed" }).expect(200);

    const due = await admin.get("/api/retention/due").expect(200);
    const ids = due.body.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(oldPatient.body.patient.id);
    expect(ids).not.toContain(visitedPatient.body.patient.id);
  });
});

describe("privacy request erasure", () => {
  it("requires legal-hold release before completing erasure and preserves the request record", async () => {
    const t = await setup();
    close = t.close;
    const admin = await t.signIn(await t.addUser("admin"));
    const patient = await admin.post("/api/patients").send(newPatient({ homeBranchId: t.branches[0].id })).expect(201);
    await admin
      .patch(`/api/retention/${patient.body.patient.id}/hold`)
      .send({ held: true, reason: "Pending legal review" })
      .expect(200);

    const created = await admin
      .post("/api/privacy-requests")
      .send({
        patientId: patient.body.patient.id,
        type: "erasure",
        requesterName: "Test Requester",
        requesterContact: "requester@example.test",
        description: "Verified request for erasure.",
      })
      .expect(201);
    const requestId = created.body.request.id;
    const resolutionNote = "Identity verified and erasure approved";
    await admin
      .patch(`/api/privacy-requests/${requestId}`)
      .send({ status: "completed", resolutionNote, erasePatient: true })
      .expect(409);

    await admin
      .delete(`/api/patients/${patient.body.patient.id}`)
      .send({ reason: "Patient requested erasure" })
      .expect(409);
    await admin
      .patch(`/api/retention/${patient.body.patient.id}/hold`)
      .send({ held: false, reason: "Legal review concluded" })
      .expect(200);
    await admin
      .patch(`/api/privacy-requests/${requestId}`)
      .send({ status: "completed", resolutionNote, erasePatient: true })
      .expect(200);

    await admin.get(`/api/patients/${patient.body.patient.id}`).expect(404);
    const queue = await admin.get("/api/privacy-requests").expect(200);
    expect(queue.body.items[0]).toMatchObject({ id: requestId, patientId: null, status: "completed" });
  });
});
