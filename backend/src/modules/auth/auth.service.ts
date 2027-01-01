import { hash, verify } from "argon2";
import { prisma } from "../../shared/db/prisma";
import { AppError } from "../../shared/errors/app-error";
import { createSession, deleteSession } from "./session";
import type { LoginInput, RegisterInput } from "./auth.validation";

// P2002 هو كود Prisma لانتهاك قيد الـ unique
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

export async function register(input: RegisterInput) {
  const passwordHash = await hash(input.password);

  try {
    return await prisma.user.create({
      data: { email: input.email, name: input.name, passwordHash },
      select: { id: true, email: true, name: true, role: true },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, "EMAIL_TAKEN", "This email is already registered");
    }
    throw error;
  }
}

async function passwordMatches(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false; // hash تالف أو مش argon2 (زي بيانات الـ seed)
  }
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const valid = user?.passwordHash
    ? await passwordMatches(user.passwordHash, input.password)
    : false;

  // نفس الرسالة في الحالتين عشان محدش يعرف مين مسجّل عندنا
  if (!user || !valid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Incorrect email or password");
  }

  const token = await createSession(user.id);
  return { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
}

export async function logout(token: string) {
  await deleteSession(token);
}
