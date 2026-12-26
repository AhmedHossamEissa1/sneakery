import express from "express";
import { prisma } from "./shared/db/prisma";

export const app = express();

app.use(express.json());

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "up" });
  } catch {
    res.status(503).json({
      error: { code: "DB_UNAVAILABLE", message: "Database is not reachable" },
    });
  }
});
