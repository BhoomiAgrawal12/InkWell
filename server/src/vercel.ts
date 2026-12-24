import type { IncomingMessage, ServerResponse } from "node:http";
import type { Express } from "express";
import { openDatabase } from "./db.js";
import { createApp } from "./app.js";

/**
 * Vercel entry point. Bundled by scripts/build-vercel.mjs; every /api/* request is routed here.
 * The app and its database pool are created once per warm instance and reused.
 */
let appPromise: Promise<Express> | undefined;

async function init() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Connect a Neon database to this Vercel project.");
  return createApp(await openDatabase({ url }));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    appPromise ??= init();
    const app = await appPromise;
    app(req as never, res as never);
  } catch (err) {
    appPromise = undefined; // let the next request retry instead of caching the failure
    console.error(err);
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "The server can't reach its database right now. Please try again shortly." }));
  }
}
