import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { hashPassword } from "./passwords.js";

export type DB = Database.Database;

export const DEMO_PASSWORD = "demo1234";

export const DEMO_USERS = [
  { email: "alice@ajaia.dev", name: "Alice Johnson" },
  { email: "bob@ajaia.dev", name: "Bob Smith" },
  { email: "carol@ajaia.dev", name: "Carol Lee" },
];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id         TEXT PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  version    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS document_shares (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (document_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id);
`;

export function openDatabase(file: string): DB {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  seed(db);
  return db;
}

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

/** Idempotent: only seeds when there are no users yet. */
function seed(db: DB) {
  const { count } = db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
  if (count > 0) return;

  const insertUser = db.prepare("INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)");
  const ids = DEMO_USERS.map((u) => Number(insertUser.run(u.email, u.name, hashPassword(DEMO_PASSWORD)).lastInsertRowid));

  const docId = randomUUID();
  db.prepare("INSERT INTO documents (id, owner_id, title, content) VALUES (?, ?, ?, ?)").run(
    docId,
    ids[0],
    "Welcome to Ajaia Docs",
    WELCOME_HTML,
  );
  db.prepare("INSERT INTO document_shares (document_id, user_id, role) VALUES (?, ?, 'editor')").run(docId, ids[1]);
}
