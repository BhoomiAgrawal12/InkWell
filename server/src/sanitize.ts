import sanitizeHtml from "sanitize-html";

/**
 * Documents are stored as HTML produced by the editor. Anything that reaches the
 * database goes through this allowlist, so imported files or hand-crafted API
 * calls can't smuggle scripts, styles or event handlers into a shared doc.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "h1", "h2", "h3", "strong", "b", "em", "i", "u", "s",
    "ul", "ol", "li", "blockquote", "code", "pre", "hr", "a",
  ],
  allowedAttributes: { a: ["href", "target", "rel"] },
  allowedSchemes: ["http", "https", "mailto"],
  transformTags: {
    b: "strong",
    i: "em",
    h4: "h3",
    h5: "h3",
    h6: "h3",
  },
};

export function sanitizeDocumentHtml(html: string): string {
  return sanitizeHtml(html, OPTIONS).trim();
}
