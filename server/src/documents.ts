import { Router } from "express";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { z } from "zod";
import type { DB, Queryable } from "./db.js";
import { requireUser } from "./auth.js";
import { HttpError } from "./errors.js";
import { sanitizeDocumentHtml } from "./sanitize.js";
import { fileToHtml, MAX_UPLOAD_BYTES, titleFromFilename } from "./importer.js";

export type Role = "owner" | "editor" | "viewer";

const MAX_CONTENT_CHARS = 1_000_000;

const title = z.string().trim().min(1, "Title can't be empty").max(200, "Title is too long (200 characters max)");
const content = z.string().max(MAX_CONTENT_CHARS, "Document is too large");

const createSchema = z.object({ title: title.optional(), content: content.optional() });
const updateSchema = z
  .object({ title: title.optional(), content: content.optional(), version: z.number().int().positive() })
  .refine((v) => v.title !== undefined || v.content !== undefined, "Nothing to update");
const shareSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  role: z.enum(["viewer", "editor"]).default("editor"),
});

interface DocRow {
  id: string;
  owner_id: number;
  title: string;
  content: string;
  version: number;
}

const CONFLICT_MESSAGE = "This document was changed by someone else. Reload to get the latest version.";

/** Autosave runs every second or so; keep at most one history entry per this many seconds. */
export const DEFAULT_SNAPSHOT_INTERVAL_SECONDS = 5 * 60;

interface LockedDoc extends DocRow {
  updated_at: Date;
  updated_by: number | null;
}

/** Locks the row for the rest of the transaction and checks the caller's base version. */
async function lockForWrite(tx: Queryable, docId: string, baseVersion: number) {
  const [doc] = await tx.query<LockedDoc>(
    "SELECT id, owner_id, title, content, version, updated_at, updated_by FROM documents WHERE id = $1 FOR UPDATE",
    [docId],
  );
  if (!doc) throw new HttpError(404, "Document not found");
  if (doc.version !== baseVersion) throw new HttpError(409, CONFLICT_MESSAGE);
  return doc;
}

/**
 * Saves the document's current state into its history. Unless forced, skips it
 * when there's already a snapshot from the last `intervalSeconds`, so autosave
 * doesn't flood the history with one entry per keystroke pause.
 */
async function snapshot(tx: Queryable, doc: LockedDoc, intervalSeconds: number | "force") {
  if (!doc.content && doc.version === 1) return; // a brand-new empty doc isn't worth keeping
  await tx.query(
    `INSERT INTO document_versions (document_id, version, title, content, saved_by, saved_at)
     SELECT $1, $2, $3, $4, $5, $6
     WHERE $7::boolean OR NOT EXISTS (
       SELECT 1 FROM document_versions
       WHERE document_id = $1 AND created_at > now() - make_interval(secs => $8)
     )`,
    [
      doc.id,
      doc.version,
      doc.title,
      doc.content,
      doc.updated_by,
      doc.updated_at,
      intervalSeconds === "force",
      intervalSeconds === "force" ? 0 : intervalSeconds,
    ],
  );
}

export function documentService(db: DB) {
  /** Returns the caller's role on a document, or null if they can't see it. */
  async function accessFor(docId: string, userId: number): Promise<{ doc: DocRow; role: Role } | null> {
    const row = await db.one<DocRow & { share_role: "viewer" | "editor" | null }>(
      `SELECT d.id, d.owner_id, d.title, d.content, d.version, s.role AS share_role
       FROM documents d
       LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $2
       WHERE d.id = $1`,
      [docId, userId],
    );
    if (!row) return null;
    const { share_role, ...doc } = row;
    if (doc.owner_id === userId) return { doc, role: "owner" };
    return share_role ? { doc, role: share_role } : null;
  }

  /** 404 rather than 403 so users can't probe for documents they don't have. */
  async function require(docId: string, userId: number, allowed: Role[]) {
    const access = await accessFor(docId, userId);
    if (!access) throw new HttpError(404, "Document not found");
    if (!allowed.includes(access.role)) {
      throw new HttpError(403, access.role === "viewer" ? "You have view-only access to this document" : "Only the owner can do that");
    }
    return access;
  }

  async function create(ownerId: number, input: { title?: string; content?: string }) {
    const id = randomUUID();
    await db.query("INSERT INTO documents (id, owner_id, title, content) VALUES ($1, $2, $3, $4)", [
      id,
      ownerId,
      input.title ?? "Untitled document",
      sanitizeDocumentHtml(input.content ?? ""),
    ]);
    return id;
  }

  return { accessFor, require, create };
}

export function documentsRouter(db: DB, opts: { snapshotIntervalSeconds?: number } = {}) {
  const snapshotInterval = opts.snapshotIntervalSeconds ?? DEFAULT_SNAPSHOT_INTERVAL_SECONDS;
  const router = Router();
  const docs = documentService(db);
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });
  router.use(requireUser);

  router.get("/", async (req, res) => {
    const userId = req.user!.id;
    const [owned, shared] = await Promise.all([
      db.query(
        `SELECT d.id, d.title, d.updated_at, 'owner' AS role,
                (SELECT COUNT(*)::int FROM document_shares s WHERE s.document_id = d.id) AS share_count
         FROM documents d WHERE d.owner_id = $1 ORDER BY d.updated_at DESC`,
        [userId],
      ),
      db.query(
        `SELECT d.id, d.title, d.updated_at, s.role, u.name AS owner_name, u.email AS owner_email
         FROM document_shares s
         JOIN documents d ON d.id = s.document_id
         JOIN users u ON u.id = d.owner_id
         WHERE s.user_id = $1 ORDER BY d.updated_at DESC`,
        [userId],
      ),
    ]);
    res.json({ owned, shared });
  });

  router.post("/", async (req, res) => {
    const input = createSchema.parse(req.body ?? {});
    const id = await docs.create(req.user!.id, input);
    res.status(201).json(await serialize(db, id, "owner"));
  });

  router.post("/import", upload.single("file"), async (req, res) => {
    if (!req.file) throw new HttpError(400, "Choose a file to import");
    // Browsers send multipart filenames as latin1; decode so non-ASCII titles survive.
    const filename = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const content = await fileToHtml(filename, req.file.buffer);
    const id = await docs.create(req.user!.id, { title: titleFromFilename(filename), content });
    res.status(201).json(await serialize(db, id, "owner"));
  });

  router.get("/:id", async (req, res) => {
    const { role } = await docs.require(req.params.id, req.user!.id, ["owner", "editor", "viewer"]);
    res.json(await serialize(db, req.params.id, role));
  });

  router.patch("/:id", async (req, res) => {
    const input = updateSchema.parse(req.body);
    const { role } = await docs.require(req.params.id, req.user!.id, ["owner", "editor"]);

    // Optimistic concurrency: a save must be based on the latest version. The row
    // is locked for the check, snapshot and update so two saves can't interleave.
    await db.transaction(async (tx) => {
      const doc = await lockForWrite(tx, req.params.id, input.version);
      await snapshot(tx, doc, snapshotInterval);
      await tx.query(
        `UPDATE documents
         SET title = $1, content = $2, version = version + 1, updated_at = now(), updated_by = $3
         WHERE id = $4`,
        [
          input.title ?? doc.title,
          input.content !== undefined ? sanitizeDocumentHtml(input.content) : doc.content,
          req.user!.id,
          doc.id,
        ],
      );
    });
    res.json(await serialize(db, req.params.id, role));
  });

  router.get("/:id/versions", async (req, res) => {
    await docs.require(req.params.id, req.user!.id, ["owner", "editor", "viewer"]);
    const versions = await db.query(
      `SELECT v.id, v.version, v.title, v.saved_at, u.name AS saved_by_name
       FROM document_versions v LEFT JOIN users u ON u.id = v.saved_by
       WHERE v.document_id = $1 ORDER BY v.created_at DESC, v.id DESC LIMIT 50`,
      [req.params.id],
    );
    res.json({ versions });
  });

  router.get("/:id/versions/:versionId", async (req, res) => {
    await docs.require(req.params.id, req.user!.id, ["owner", "editor", "viewer"]);
    const version = await db.one(
      `SELECT v.id, v.version, v.title, v.content, v.saved_at, u.name AS saved_by_name
       FROM document_versions v LEFT JOIN users u ON u.id = v.saved_by
       WHERE v.id = $1 AND v.document_id = $2`,
      [versionIdParam(req.params.versionId), req.params.id],
    );
    if (!version) throw new HttpError(404, "Version not found");
    res.json(version);
  });

  router.post("/:id/versions/:versionId/restore", async (req, res) => {
    const { version: baseVersion } = restoreSchema.parse(req.body);
    const { role } = await docs.require(req.params.id, req.user!.id, ["owner", "editor"]);
    const versionId = versionIdParam(req.params.versionId);

    await db.transaction(async (tx) => {
      const doc = await lockForWrite(tx, req.params.id, baseVersion);
      const [old] = await tx.query<{ title: string; content: string }>(
        "SELECT title, content FROM document_versions WHERE id = $1 AND document_id = $2",
        [versionId, doc.id],
      );
      if (!old) throw new HttpError(404, "Version not found");
      // Keep what's being replaced, so a restore can itself be undone.
      await snapshot(tx, doc, "force");
      await tx.query(
        `UPDATE documents
         SET title = $1, content = $2, version = version + 1, updated_at = now(), updated_by = $3
         WHERE id = $4`,
        [old.title, old.content, req.user!.id, doc.id],
      );
    });
    res.json(await serialize(db, req.params.id, role));
  });

  router.delete("/:id", async (req, res) => {
    await docs.require(req.params.id, req.user!.id, ["owner"]);
    await db.query("DELETE FROM documents WHERE id = $1", [req.params.id]);
    res.status(204).end();
  });

  router.get("/:id/shares", async (req, res) => {
    await docs.require(req.params.id, req.user!.id, ["owner", "editor", "viewer"]);
    res.json({ shares: await listShares(db, req.params.id) });
  });

  router.post("/:id/shares", async (req, res) => {
    const { email, role } = shareSchema.parse(req.body);
    const { doc } = await docs.require(req.params.id, req.user!.id, ["owner"]);
    const target = await db.one<{ id: number }>("SELECT id FROM users WHERE email = $1", [email]);
    if (!target) throw new HttpError(404, `No user found with email ${email}`);
    if (target.id === doc.owner_id) throw new HttpError(400, "You already own this document");

    await db.query(
      `INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`,
      [doc.id, target.id, role],
    );
    res.status(201).json({ shares: await listShares(db, doc.id) });
  });

  router.delete("/:id/shares/:userId", async (req, res) => {
    const { doc } = await docs.require(req.params.id, req.user!.id, ["owner"]);
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId)) throw new HttpError(400, "Invalid user id");
    await db.query("DELETE FROM document_shares WHERE document_id = $1 AND user_id = $2", [doc.id, userId]);
    res.json({ shares: await listShares(db, doc.id) });
  });

  return router;
}

const restoreSchema = z.object({ version: z.number().int().positive() });

function versionIdParam(value: string) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "Version not found");
  return id;
}

function listShares(db: DB, docId: string) {
  return db.query(
    `SELECT u.id AS user_id, u.name, u.email, s.role
     FROM document_shares s JOIN users u ON u.id = s.user_id
     WHERE s.document_id = $1 ORDER BY u.name`,
    [docId],
  );
}

function serialize(db: DB, id: string, role: Role) {
  return db.one(
    `SELECT d.id, d.title, d.content, d.version, d.created_at, d.updated_at, $1::text AS role,
            u.id AS owner_id, u.name AS owner_name, u.email AS owner_email
     FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = $2`,
    [role, id],
  );
}
