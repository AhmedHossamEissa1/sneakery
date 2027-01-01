import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../../shared/db/prisma";

export const SESSION_COOKIE = "session";
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 يوم

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");

  await prisma.session.create({
    data: {
      id: hashToken(token), // بنخزّن الـ hash بس، التوكن الأصلي بيروح للمتصفح
      userId,
      expiresAt: new Date(Date.now() + SESSION_MAX_AGE_MS),
    },
  });

  return token;
}

export async function deleteSession(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { id: hashToken(token) } });
}
