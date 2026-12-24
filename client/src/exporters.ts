import TurndownService from "turndown";

const turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced" });
// Markdown has no underline; inline HTML keeps it, and most Markdown renderers show it.
turndown.addRule("underline", { filter: ["u"], replacement: (text) => `<u>${text}</u>` });
turndown.addRule("strikethrough", { filter: ["s", "del"], replacement: (text) => `~~${text}~~` });
// TipTap wraps every list item in <p>, which Markdown reads as a "loose" list with
// blank lines between bullets. Keep items tight, with a plain "- " / "1. " marker.
turndown.addRule("tightListItem", {
  filter: "li",
  replacement(content, node) {
    const li = node as HTMLElement;
    const parent = li.parentNode as HTMLElement;
    const index = Array.prototype.indexOf.call(parent.children, li);
    const start = Number(parent.getAttribute("start") ?? 1);
    const marker = parent.nodeName === "OL" ? `${start + index}. ` : "- ";
    const body = content.replace(/^\n+/, "").replace(/\n+$/, "").replace(/\n\n+/g, "\n").replace(/\n/g, "\n" + " ".repeat(marker.length));
    return marker + body + "\n";
  },
});

export function htmlToMarkdown(html: string): string {
  return turndown.turndown(html).trim() + "\n";
}

/** A filename that's safe on every OS, falling back when the title is all symbols. */
export function safeFilename(title: string, ext: string): string {
  const base = title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return `${base || "document"}.${ext}`;
}

export function downloadText(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Uses the browser's print dialog ("Save as PDF"). Print styles hide everything
 * except the page, and the tab title becomes the suggested PDF filename.
 */
export function printAsPdf(title: string) {
  const previous = document.title;
  document.title = title;
  window.addEventListener("afterprint", () => (document.title = previous), { once: true });
  window.print();
}
