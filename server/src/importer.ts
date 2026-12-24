import mammoth from "mammoth";
import { marked } from "marked";
import { extname } from "node:path";
import { HttpError } from "./errors.js";
import { sanitizeDocumentHtml } from "./sanitize.js";

export const SUPPORTED_EXTENSIONS = [".txt", ".md", ".docx"] as const;
// Vercel rejects request bodies over 4.5 MB, so stay safely under that.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Blank lines separate paragraphs; single newlines become line breaks. */
export function textToHtml(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function titleFromFilename(filename: string): string {
  const base = filename.slice(0, filename.length - extname(filename).length).trim();
  return (base || "Imported document").slice(0, 200);
}

/** Converts an uploaded file into sanitized editor HTML. */
export async function fileToHtml(filename: string, buffer: Buffer): Promise<string> {
  const ext = extname(filename).toLowerCase();
  let html: string;

  switch (ext) {
    case ".txt":
      html = textToHtml(buffer.toString("utf8"));
      break;
    case ".md":
      html = marked.parse(buffer.toString("utf8"), { async: false }) as string;
      break;
    case ".docx":
      try {
        html = (await mammoth.convertToHtml({ buffer })).value;
      } catch {
        throw new HttpError(422, "That .docx file couldn't be read. Is it a valid Word document?");
      }
      break;
    default:
      throw new HttpError(415, `Unsupported file type. Please upload one of: ${SUPPORTED_EXTENSIONS.join(", ")}`);
  }

  const clean = sanitizeDocumentHtml(html);
  if (!clean) throw new HttpError(422, "The file looks empty — there was nothing to import.");
  return clean;
}
