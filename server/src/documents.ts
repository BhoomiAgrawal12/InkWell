import { Router } from "express";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { z } from "zod";
import type { DB } from "./db.js";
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

export function documentsRouter(db: DB) {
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
    const { doc, role } = await docs.require(req.params.id, req.user!.id, ["owner", "editor"]);

    // Optimistic concurrency: a save must be based on the latest version. The
    // check lives in the UPDATE itself so two simultaneous saves can't both win.
    if (input.version !== doc.version) throw new HttpError(409, CONFLICT_MESSAGE);
    const updated = await db.query(
      `UPDATE documents
       SET title = $1, content = $2, version = version + 1, updated_at = now()
       WHERE id = $3 AND version = $4
       RETURNING id`,
      [
        input.title ?? doc.title,
        input.content !== undefined ? sanitizeDocumentHtml(input.content) : doc.content,
        doc.id,
        input.version,
      ],
    );
    if (updated.length === 0) throw new HttpError(409, CONFLICT_MESSAGE);
    res.json(await serialize(db, doc.id, role));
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
