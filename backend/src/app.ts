import express from "express";
import { prisma } from "./shared/db/prisma";
import cookieParser from "cookie-parser";
import { errorHandler, notFoundHandler } from "./shared/middleware/error-handler";
import { authRouter } from "./modules/auth/auth.routes";

export const app = express();

app.use(express.json());
app.use(cookieParser());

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
app.use("/auth", authRouter);
app.use(notFoundHandler);
app.use(errorHandler);
