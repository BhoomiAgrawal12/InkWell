import pg from "pg";
import { mkdirSync } from "node:fs";
import { hashPassword } from "./passwords.js";

/** The small slice of a Postgres client the app needs. */
export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface DB extends Queryable {
  /** First row or undefined. */
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export const DEMO_PASSWORD = "demo1234";

export const DEMO_USERS = [
  { email: "alice@ajaia.dev", name: "Alice Johnson" },
  { email: "bob@ajaia.dev", name: "Bob Smith" },
  { email: "carol@ajaia.dev", name: "Carol Lee" },
];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS documents (
  id         TEXT PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  version    INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS document_shares (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (document_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id);

ALTER TABLE documents ADD COLUMN IF NOT EXISTS updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS document_versions (
  id          SERIAL PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  title       TEXT NOT NULL,
  content     TEXT NOT NULL,
  saved_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  saved_at    TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_versions_doc ON document_versions(document_id, created_at DESC);
`;

/** Arbitrary constant so concurrent cold starts don't race on schema setup. */
const MIGRATION_LOCK = 724_001;

/**
 * Connects to Postgres. With a connection string (Neon on Vercel) it uses `pg`;
 * without one it runs an embedded Postgres (PGlite) so local dev needs no setup.
 * `dataDir: "memory"` gives a throwaway database for tests.
 */
export async function openDatabase(opts: { url?: string; dataDir?: string } = {}): Promise<DB> {
  const db = opts.url ? postgres(opts.url) : await embedded(opts.dataDir ?? "data/pglite");
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    for (const statement of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) {
      await tx.query(statement);
    }
    await seed(tx);
  });
  return db;
}

function postgres(url: string): DB {
  // Serverless functions run many small instances, so keep each pool tiny.
  // Neon hands out `sslmode=require`; pg already treats that as full certificate
  // verification, so say so explicitly and skip its deprecation warning.
  const connectionString = url.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full");
  const pool = new pg.Pool({ connectionString, max: 3 });
  const query: Queryable["query"] = async (sql, params) => (await pool.query(sql, params)).rows;
  return {
    query,
    one: async (sql, params) => (await query(sql, params))[0] as never,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn({ query: async (sql, params) => (await client.query(sql, params)).rows });
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function embedded(dataDir: string): Promise<DB> {
  if (dataDir !== "memory") mkdirSync(dataDir, { recursive: true });
  // Loaded lazily: production (Vercel + Neon) never needs the embedded engine.
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = new PGlite(dataDir === "memory" ? undefined : dataDir);
  await lite.waitReady;
  const query: Queryable["query"] = async (sql, params) => (await lite.query(sql, params)).rows as never;
  return {
    query,
    one: async (sql, params) => (await query(sql, params))[0] as never,
    transaction: (fn) =>
      lite.transaction((tx) => fn({ query: async (sql, params) => (await tx.query(sql, params)).rows as never })),
    close: () => lite.close(),
  };
}

export const WELCOME_DOC_ID = "00000000-0000-4000-8000-000000000001";

const WELCOME_HTML = `<h1>Welcome to Ajaia Docs</h1>
<p>This document was created by <strong>Alice</strong> and shared with <strong>Bob</strong> as an <em>editor</em>.</p>
<h2>Things to try</h2>
<ul>
<li><p>Format text with <strong>bold</strong>, <em>italic</em> and <u>underline</u></p></li>
<li><p>Add headings and lists from the toolbar</p></li>
<li><p>Share this doc with Carol from the <strong>Share</strong> button</p></li>
</ul>
<ol>
<li><p>Changes save automatically</p></li>
<li><p>Refresh the page and everything is still here</p></li>
</ol>`;

/** Wipes everything and restores the demo accounts and welcome doc. */
export async function resetDemoData(db: DB) {
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await tx.query("TRUNCATE document_versions, document_shares, documents, sessions, users RESTART IDENTITY CASCADE");
    await seed(tx);
  });
}

/** Only seeds an empty database. Runs inside the migration lock. */
async function seed(tx: Queryable) {
  const [{ count }] = await tx.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM users");
  if (count > 0) return;

  const ids: number[] = [];
  for (const u of DEMO_USERS) {
    const [row] = await tx.query<{ id: number }>(
      "INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id",
      [u.email, u.name, hashPassword(DEMO_PASSWORD)],
    );
    ids.push(row.id);
  }
  await tx.query("INSERT INTO documents (id, owner_id, title, content) VALUES ($1, $2, $3, $4)", [
    WELCOME_DOC_ID,
    ids[0],
    "Welcome to Ajaia Docs",
    WELCOME_HTML,
  ]);
  await tx.query("INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, 'editor')", [
    WELCOME_DOC_ID,
    ids[1],
  ]);
}
