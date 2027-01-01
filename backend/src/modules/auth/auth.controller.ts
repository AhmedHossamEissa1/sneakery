import type { Request, Response } from "express";
import { env } from "../../shared/config/env";
import * as authService from "./auth.service";
import { SESSION_COOKIE, SESSION_MAX_AGE_MS } from "./session";

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.NODE_ENV === "production",
  path: "/",
};

export async function register(req: Request, res: Response) {
  const user = await authService.register(req.body);
  res.status(201).json(user);
}

export async function login(req: Request, res: Response) {
  const { token, user } = await authService.login(req.body);
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_MAX_AGE_MS });
  res.json(user);
}

export async function logout(req: Request, res: Response) {
  const token = req.cookies[SESSION_COOKIE];
  if (typeof token === "string") {
    await authService.logout(token);
  }
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  res.status(204).end();
}
