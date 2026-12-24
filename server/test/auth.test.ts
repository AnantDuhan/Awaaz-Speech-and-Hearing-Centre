import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newPatient, ORIGIN, setup } from "./helpers";

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.close());

describe("sign-in", () => {
  it("reports health", async () => {
    await request(t.app).get("/api/health").expect(200, { ok: true });
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const user = await t.addUser("frontdesk");
    const wrong = await request(t.app).post("/api/auth/login").send({ email: user.email, password: "nope-nope-nope" });
    const unknown = await request(t.app).post("/api/auth/login").send({ email: "nobody@awaaz.test", password: "x" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("sets a locked-down session cookie and never returns the password hash", async () => {
    const user = await t.addUser("audiologist");
    const res = await request(t.app).post("/api/auth/login").send({ email: user.email.toUpperCase(), password: user.password });
    expect(res.status).toBe(200);
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toMatch(/aawaz_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/api/);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/);
  });

  it("knows who is signed in, and forgets after sign-out", async () => {
    const user = await t.addUser("frontdesk");
    const agent = await t.signIn(user);
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.user).toMatchObject({ email: user.email, role: "frontdesk" });
    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);
  });

  it("makes staff change a temporary password before anything else", async () => {
    const user = await t.addUser("frontdesk", { mustChangePassword: true });
    const agent = await t.signIn(user);
    const blocked = await agent.get("/api/patients").expect(403);
    expect(blocked.body.error).toBe("password_change_required");
    await agent.get("/api/auth/me").expect(200);
    await agent.post("/api/auth/password").send({ currentPassword: user.password, newPassword: "short" }).expect(400);
    await agent
      .post("/api/auth/password")
      .send({ currentPassword: user.password, newPassword: "a-much-better-password" })
      .expect(204);
    await agent.get("/api/patients").expect(200);
  });

  it("signs out other devices when the password changes", async () => {
    const user = await t.addUser("audiologist");
    const phone = await t.signIn(user);
    const laptop = await t.signIn(user);
    await laptop
      .post("/api/auth/password")
      .send({ currentPassword: user.password, newPassword: "new-password-for-all" })
      .expect(204);
    await phone.get("/api/auth/me").expect(401);
    await laptop.get("/api/auth/me").expect(200);
  });

  it("ends a deactivated staff member's sessions at once", async () => {
    const admin = await t.as("admin");
    const user = await t.addUser("frontdesk");
    const agent = await t.signIn(user);
    await admin.patch(`/api/users/${user.id}`).send({ active: false }).expect(200);
    await agent.get("/api/auth/me").expect(401);
    await request(t.app).post("/api/auth/login").send({ email: user.email, password: user.password }).expect(401);
  });

  it("slows down repeated wrong passwords", async () => {
    const user = await t.addUser("frontdesk");
    for (let i = 0; i < 10; i++) {
      await request(t.app).post("/api/auth/login").send({ email: user.email, password: "wrong-password" }).expect(401);
    }
    const res = await request(t.app).post("/api/auth/login").send({ email: user.email, password: user.password });
    expect(res.status).toBe(429);
  });
});

describe("request protection", () => {
  it("refuses changes sent from another website", async () => {
    const agent = await t.as("frontdesk");
    await agent.post("/api/patients").set("Origin", "https://evil.example").send(newPatient()).expect(403);
    await agent.post("/api/patients").set("Origin", ORIGIN).send(newPatient()).expect(201);
  });

  it("only accepts JSON bodies", async () => {
    const agent = await t.as("frontdesk");
    await agent.post("/api/patients").type("form").send({ name: "x", consentBy: "self" }).expect(415);
  });

  it("tells browsers not to keep copies of API responses", async () => {
    const agent = await t.as("frontdesk");
    const res = await agent.get("/api/patients").expect(200);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("needs a session for patient data", async () => {
    await request(t.app).get("/api/patients").expect(401);
    await request(t.app).get("/api/reports").expect(401);
  });

  it("answers unknown addresses with JSON", async () => {
    const res = await request(t.app).get("/api/nothing-here").expect(404);
    expect(res.body.error).toBe("not_found");
  });
});

describe("long sessions", () => {
  it("keep the cookie alive while staff keep working", async () => {
    const { sql } = await import("drizzle-orm");
    const user = await t.addUser("frontdesk");
    const agent = await t.signIn(user);
    // Pretend the session was last used 10 minutes ago.
    await t.db.execute(sql`update sessions set last_seen_at = now() - interval '10 minutes' where user_id = ${user.id}`);
    const res = await agent.get("/api/auth/me").expect(200);
    expect(String(res.headers["set-cookie"])).toMatch(/aawaz_session=.*Max-Age=43200/);
    // A fresh session isn't re-sent on every request.
    const again = await agent.get("/api/auth/me").expect(200);
    expect(again.headers["set-cookie"]).toBeUndefined();
  });

  it("end after 7 days however much they're used", async () => {
    const { sql } = await import("drizzle-orm");
    const user = await t.addUser("frontdesk");
    const agent = await t.signIn(user);
    await t.db.execute(sql`update sessions set created_at = now() - interval '8 days' where user_id = ${user.id}`);
    await agent.get("/api/auth/me").expect(401);
  });
});
