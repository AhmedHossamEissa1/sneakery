import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { prisma } from "../../shared/db/prisma";

const runId = Date.now();

afterAll(async () => {
  // نمسح مستخدمين الاختبار عشان الداتابيس تفضل نضيفة
  await prisma.user.deleteMany({ where: { email: { startsWith: "auth-test-" } } });
  await prisma.$disconnect();
});

describe("POST /auth/register", () => {
  it("creates a customer and never returns the password", async () => {
    const email = `auth-test-${runId}-a@example.com`;

    const response = await request(app)
      .post("/auth/register")
      .send({ email: email.toUpperCase(), password: "password123", name: "Test User" });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      email,
      name: "Test User",
      role: "customer",
    });

    const saved = await prisma.user.findUnique({ where: { email } });
    expect(saved?.passwordHash).toMatch(/^\$argon2/);
  });

  it("rejects an email that is already registered", async () => {
    const body = {
      email: `auth-test-${runId}-b@example.com`,
      password: "password123",
      name: "Test User",
    };

    await request(app).post("/auth/register").send(body);
    const response = await request(app).post("/auth/register").send(body);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("rejects invalid data", async () => {
    const response = await request(app)
      .post("/auth/register")
      .send({ email: "not-an-email", password: "123", name: "" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("login and logout", () => {
  const email = `auth-test-${runId}-login@example.com`;
  const password = "password123";

  beforeAll(async () => {
    await request(app).post("/auth/register").send({ email, password, name: "Login User" });
  });

  it("logs in, sets an HttpOnly cookie and stores only the token hash", async () => {
    const response = await request(app).post("/auth/login").send({ email, password });

    expect(response.status).toBe(200);
    expect(response.body.email).toBe(email);

    const cookie = (response.headers["set-cookie"] as unknown as string[])[0];
    expect(cookie).toContain("session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    const token = cookie.split(";")[0].split("=")[1];
    const sessions = await prisma.session.findMany({ where: { user: { email } } });
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.some((session) => session.id === token)).toBe(false);
  });

  it("rejects a wrong password and an unknown email with the same error", async () => {
    const wrongPassword = await request(app)
      .post("/auth/login")
      .send({ email, password: "wrong-password" });
    const unknownEmail = await request(app)
      .post("/auth/login")
      .send({ email: `auth-test-${runId}-nobody@example.com`, password });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it("logout deletes the session", async () => {
    const agent = request.agent(app); // بيفتكر الكوكيز زي المتصفح

    await agent.post("/auth/login").send({ email, password });
    const before = await prisma.session.count({ where: { user: { email } } });

    const response = await agent.post("/auth/logout");
    const after = await prisma.session.count({ where: { user: { email } } });

    expect(response.status).toBe(204);
    expect(after).toBe(before - 1);
  });
});
