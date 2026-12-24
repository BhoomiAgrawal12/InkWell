import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { downloadText, htmlToMarkdown, printAsPdf, safeFilename } from "../exporters";

export function ExportMenu({ editor, title }: { editor: Editor; title: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function exportMarkdown() {
    setOpen(false);
    const body = htmlToMarkdown(editor.getHTML());
    downloadText(safeFilename(title, "md"), `# ${title}\n\n${body}`, "text/markdown;charset=utf-8");
  }

  function exportPdf() {
    setOpen(false);
    // Let the menu close before the print dialog freezes the page.
    requestAnimationFrame(() => printAsPdf(title));
  }

  return (
    <div className="menu" ref={ref}>
      <button className="btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Export ▾
      </button>
      {open && (
        <div className="menu-list card" role="menu">
          <button role="menuitem" className="menu-item" onClick={exportMarkdown}>
            Markdown (.md)
            <span className="muted small">Download as a text file</span>
          </button>
          <button role="menuitem" className="menu-item" onClick={exportPdf}>
            PDF
            <span className="muted small">Opens print, then pick “Save as PDF”</span>
          </button>
        </div>
      )}
    </div>
  );
}
