import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "./app";
import { prisma } from "./shared/db/prisma";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("GET /health", () => {
  it("returns ok when the database is reachable", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", db: "up" });
  });
});
