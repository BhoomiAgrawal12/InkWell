import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ZodError } from "zod";
import type { DB } from "./db.js";
import { authRouter, loadUser, requireUser } from "./auth.js";
import { documentsRouter } from "./documents.js";
import { HttpError } from "./errors.js";
import { MAX_UPLOAD_BYTES } from "./importer.js";

export function createApp(db: DB, opts: { staticDir?: string; snapshotIntervalSeconds?: number } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use(loadUser(db));

  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/auth", authRouter(db));
  app.use("/api/documents", documentsRouter(db, { snapshotIntervalSeconds: opts.snapshotIntervalSeconds }));
  app.get("/api/users", requireUser, async (req, res) => {
    const users = await db.query("SELECT id, name, email FROM users WHERE id <> $1 ORDER BY name", [req.user!.id]);
    res.json({ users });
  });
  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

  if (opts.staticDir && existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir));
    // Client-side routing: send every non-API path to the SPA shell.
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(opts.staticDir!, "index.html")));
  }

  app.use(errorHandler);
  return app;
}

function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: err.issues[0]?.message ?? "Invalid request" });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message = err.code === "LIMIT_FILE_SIZE" ? `File is too large (${MAX_UPLOAD_BYTES / 1024 / 1024} MB max)` : err.message;
    return res.status(status).json({ error: message });
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ error: "Malformed JSON body" });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
}
