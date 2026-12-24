import { Router, type NextFunction, type Request, type Response } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { DB } from "./db.js";
import { verifyPassword } from "./passwords.js";
import { HttpError } from "./errors.js";

export interface User {
  id: number;
  email: string;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export const SESSION_COOKIE = "ajaia_session";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export function loadUser(db: DB) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      req.user = await db.one<User>(
        "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1",
        [token],
      );
    }
    next();
  };
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, "Please sign in to continue"));
  next();
}

export function authRouter(db: DB) {
  const router = Router();

  router.post("/login", async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const row = await db.one<User & { password_hash: string }>(
      "SELECT id, email, name, password_hash FROM users WHERE email = $1",
      [email],
    );
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new HttpError(401, "Incorrect email or password");
    }
    const token = randomBytes(32).toString("hex");
    await db.query("INSERT INTO sessions (token, user_id) VALUES ($1, $2)", [token, row.id]);
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });
    res.json({ user: { id: row.id, email: row.email, name: row.name } });
  });

  router.post("/logout", async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await db.query("DELETE FROM sessions WHERE token = $1", [token]);
    res.clearCookie(SESSION_COOKIE);
    res.status(204).end();
  });

  router.get("/me", requireUser, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
