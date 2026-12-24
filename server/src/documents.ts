import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DB } from "./db.js";
import { requireUser } from "./auth.js";
import { HttpError } from "./errors.js";
import { sanitizeDocumentHtml } from "./sanitize.js";
import multer from "multer";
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
  created_at: string;
  updated_at: string;
}

export function documentService(db: DB) {
  const stmts = {
    doc: db.prepare("SELECT * FROM documents WHERE id = ?"),
    shareRole: db.prepare("SELECT role FROM document_shares WHERE document_id = ? AND user_id = ?"),
  };

  /** Returns the caller's role on a document, or null if they can't see it. */
  function accessFor(docId: string, userId: number): { doc: DocRow; role: Role } | null {
    const doc = stmts.doc.get(docId) as DocRow | undefined;
    if (!doc) return null;
    if (doc.owner_id === userId) return { doc, role: "owner" };
    const share = stmts.shareRole.get(docId, userId) as { role: "viewer" | "editor" } | undefined;
    return share ? { doc, role: share.role } : null;
  }

  /** 404 rather than 403 so users can't probe for documents they don't have. */
  function require(docId: string, userId: number, allowed: Role[]) {
    const access = accessFor(docId, userId);
    if (!access) throw new HttpError(404, "Document not found");
    if (!allowed.includes(access.role)) {
      throw new HttpError(403, access.role === "viewer" ? "You have view-only access to this document" : "Only the owner can do that");
    }
    return access;
  }

  function create(ownerId: number, input: { title?: string; content?: string }) {
    const id = randomUUID();
    db.prepare("INSERT INTO documents (id, owner_id, title, content) VALUES (?, ?, ?, ?)").run(
      id,
      ownerId,
      input.title ?? "Untitled document",
      sanitizeDocumentHtml(input.content ?? ""),
    );
    return id;
  }

  return { accessFor, require, create };
}

export function documentsRouter(db: DB) {
  const router = Router();
  const docs = documentService(db);
  router.use(requireUser);

  router.get("/", (req, res) => {
    const userId = req.user!.id;
    const owned = db
      .prepare(
        `SELECT d.id, d.title, d.updated_at, 'owner' AS role,
                (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count
         FROM documents d WHERE d.owner_id = ? ORDER BY d.updated_at DESC`,
      )
      .all(userId);
    const shared = db
      .prepare(
        `SELECT d.id, d.title, d.updated_at, s.role, u.name AS owner_name, u.email AS owner_email
         FROM document_shares s
         JOIN documents d ON d.id = s.document_id
         JOIN users u ON u.id = d.owner_id
         WHERE s.user_id = ? ORDER BY d.updated_at DESC`,
      )
      .all(userId);
    res.json({ owned, shared });
  });

  router.post("/", (req, res) => {
    const input = createSchema.parse(req.body ?? {});
    const id = docs.create(req.user!.id, input);
    res.status(201).json(serialize(db, id, "owner"));
  });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

  router.post("/import", upload.single("file"), async (req, res) => {
    if (!req.file) throw new HttpError(400, "Choose a file to import");
    // Browsers send multipart filenames as latin1; decode so non-ASCII titles survive.
    const filename = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const content = await fileToHtml(filename, req.file.buffer);
    const id = docs.create(req.user!.id, { title: titleFromFilename(filename), content });
    res.status(201).json(serialize(db, id, "owner"));
  });

  router.get("/:id", (req, res) => {
    const { role } = docs.require(req.params.id, req.user!.id, ["owner", "editor", "viewer"]);
    res.json(serialize(db, req.params.id, role));
  });

  router.patch("/:id", (req, res) => {
    const input = updateSchema.parse(req.body);
    const { doc, role } = docs.require(req.params.id, req.user!.id, ["owner", "editor"]);

    // Optimistic concurrency: reject writes based on a stale copy instead of
    // silently overwriting someone else's edits.
    if (input.version !== doc.version) {
      throw new HttpError(409, "This document was changed by someone else. Reload to get the latest version.");
    }

    db.prepare(
      `UPDATE documents
       SET title = ?, content = ?, version = version + 1, updated_at = datetime('now')
       WHERE id = ? AND version = ?`,
    ).run(
      input.title ?? doc.title,
      input.content !== undefined ? sanitizeDocumentHtml(input.content) : doc.content,
      doc.id,
      doc.version,
    );
    res.json(serialize(db, doc.id, role));
  });

  router.delete("/:id", (req, res) => {
    docs.require(req.params.id, req.user!.id, ["owner"]);
    db.prepare("DELETE FROM documents WHERE id = ?").run(req.params.id);
    res.status(204).end();
  });

  router.get("/:id/shares", (req, res) => {
    docs.require(req.params.id, req.user!.id, ["owner", "editor", "viewer"]);
    res.json({ shares: listShares(db, req.params.id) });
  });

  router.post("/:id/shares", (req, res) => {
    const { email, role } = shareSchema.parse(req.body);
    const { doc } = docs.require(req.params.id, req.user!.id, ["owner"]);
    const target = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number } | undefined;
    if (!target) throw new HttpError(404, `No user found with email ${email}`);
    if (target.id === doc.owner_id) throw new HttpError(400, "You already own this document");

    db.prepare(
      `INSERT INTO document_shares (document_id, user_id, role) VALUES (?, ?, ?)
       ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`,
    ).run(doc.id, target.id, role);
    res.status(201).json({ shares: listShares(db, doc.id) });
  });

  router.delete("/:id/shares/:userId", (req, res) => {
    const { doc } = docs.require(req.params.id, req.user!.id, ["owner"]);
    db.prepare("DELETE FROM document_shares WHERE document_id = ? AND user_id = ?").run(doc.id, Number(req.params.userId));
    res.json({ shares: listShares(db, doc.id) });
  });

  return router;
}

function listShares(db: DB, docId: string) {
  return db
    .prepare(
      `SELECT u.id AS user_id, u.name, u.email, s.role
       FROM document_shares s JOIN users u ON u.id = s.user_id
       WHERE s.document_id = ? ORDER BY u.name`,
    )
    .all(docId);
}

function serialize(db: DB, id: string, role: Role) {
  return db
    .prepare(
      `SELECT d.id, d.title, d.content, d.version, d.created_at, d.updated_at, ? AS role,
              u.id AS owner_id, u.name AS owner_name, u.email AS owner_email
       FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = ?`,
    )
    .get(role, id);
}
