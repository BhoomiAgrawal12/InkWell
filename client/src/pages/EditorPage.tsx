import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { api, type Doc } from "../api";
import { Toolbar } from "../components/Toolbar";
import { ShareDialog } from "../components/ShareDialog";
import { ExportMenu } from "../components/ExportMenu";
import { HistoryPanel } from "../components/HistoryPanel";
import { useAutosave, type SaveStatus } from "../useAutosave";
import { timeAgo } from "../time";

export function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDoc(null);
    setError(null);
    api
      .getDoc(id!)
      .then(setDoc)
      .catch((err) => setError(err.message));
  }, [id]);

  if (error) {
    return (
      <div className="page">
        <div className="alert alert-error">{error}</div>
        <Link to="/" className="btn">← Back to documents</Link>
      </div>
    );
  }
  if (!doc) return <div className="center muted">Opening document…</div>;
  return <DocumentEditor key={doc.id} initial={doc} />;
}

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "All changes saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  error: "Couldn't save",
  conflict: "Out of date",
};

function DocumentEditor({ initial }: { initial: Doc }) {
  const location = useLocation();
  const [doc, setDoc] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const titleRef = useRef<HTMLInputElement>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const readOnly = doc.role === "viewer";
  const { status, error, queue, saveNow, adopt, hasUnsaved, currentVersion } = useAutosave(initial, setDoc);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false } }),
      Placeholder.configure({ placeholder: "Start writing…" }),
    ],
    content: initial.content,
    editable: !readOnly,
    onUpdate: ({ editor }) => queue({ content: editor.getHTML() }),
  });

  // New documents land with the title selected so renaming is the first thing you do.
  useEffect(() => {
    if ((location.state as { focusTitle?: boolean } | null)?.focusTitle) titleRef.current?.select();
  }, [location.state]);

  // Ctrl/Cmd+S saves immediately instead of opening the browser's save dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveNow]);

  async function restoreVersion(versionId: number) {
    await saveNow();
    if (hasUnsaved()) throw new Error("Your latest changes are still saving. Try again in a moment.");
    const restored = await api.restoreVersion(doc.id, versionId, currentVersion());
    editor?.commands.setContent(restored.content, { emitUpdate: false });
    setTitle(restored.title);
    adopt(restored);
  }

  function onTitleChange(value: string) {
    setTitle(value);
    if (value.trim()) queue({ title: value.trim() });
  }

  function onTitleBlur() {
    if (!title.trim()) {
      setTitle("Untitled document");
      queue({ title: "Untitled document" });
    }
  }

  return (
    <div className="editor-page">
      <div className="doc-header">
        <Link to="/" className="btn btn-ghost btn-sm" aria-label="Back to documents">←</Link>
        <div className="doc-header-main">
          <input
            ref={titleRef}
            className="title-input"
            value={title}
            maxLength={200}
            onChange={(e) => onTitleChange(e.target.value)}
            onBlur={onTitleBlur}
            onKeyDown={(e) => e.key === "Enter" && editor?.commands.focus("start")}
            readOnly={readOnly}
            aria-label="Document title"
          />
          <div className="doc-meta small muted">
            {doc.role === "owner" ? (
              <span className="badge badge-owner">Owner</span>
            ) : (
              <span className={`badge badge-${doc.role}`}>
                {doc.role === "editor" ? "Can edit" : "View only"} · shared by {doc.owner_name}
              </span>
            )}
            {!readOnly && (
              <span className={`save-status status-${status}`} role="status">
                {STATUS_TEXT[status]}
                {status === "saved" && ` · ${timeAgo(doc.updated_at)}`}
              </span>
            )}
          </div>
        </div>
        <div className="doc-actions">
          <button className="btn" aria-pressed={historyOpen} onClick={() => setHistoryOpen((o) => !o)}>
            History
          </button>
          {editor && <ExportMenu editor={editor} title={title.trim() || "Untitled document"} />}
          {doc.role === "owner" && (
            <button className="btn btn-primary" onClick={() => setShareOpen(true)}>
              Share
            </button>
          )}
        </div>
      </div>

      {shareOpen && <ShareDialog doc={{ ...doc, title }} onClose={() => setShareOpen(false)} />}
      {historyOpen && (
        <HistoryPanel
          docId={doc.id}
          currentSavedAt={doc.updated_at}
          canRestore={!readOnly && status !== "conflict"}
          onRestore={restoreVersion}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {status === "error" && (
        <div className="alert alert-error banner">
          {error} <button className="btn btn-sm" onClick={() => void saveNow()}>Retry</button>
        </div>
      )}
      {status === "conflict" && (
        <div className="alert alert-warn banner">
          Someone else saved a newer version of this document. Reload to get their changes — edits you made since your
          last save won't be kept. <button className="btn btn-sm" onClick={() => window.location.reload()}>Reload</button>
        </div>
      )}
      {readOnly && (
        <div className="alert alert-info banner">You have view-only access. Ask {doc.owner_name} for edit access.</div>
      )}

      {editor && !readOnly && <Toolbar editor={editor} />}
      <div className="paper-wrap" onClick={() => !readOnly && editor?.commands.focus()}>
        <div className="paper" onClick={(e) => e.stopPropagation()}>
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
