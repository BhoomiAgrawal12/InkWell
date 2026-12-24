import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type DocSummary } from "../api";
import { timeAgo } from "../time";

const ACCEPTED = ".txt,.md,.docx";

export function DocumentsPage() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [owned, setOwned] = useState<DocSummary[] | null>(null);
  const [shared, setShared] = useState<DocSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"create" | "import" | null>(null);

  async function load() {
    try {
      const data = await api.listDocs();
      setOwned(data.owned);
      setShared(data.shared);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createDoc() {
    setBusy("create");
    setError(null);
    try {
      const doc = await api.createDoc();
      navigate(`/doc/${doc.id}`, { state: { focusTitle: true } });
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    setBusy("import");
    setError(null);
    try {
      const doc = await api.importDoc(file);
      navigate(`/doc/${doc.id}`);
    } catch (err) {
      setError(`Couldn't import “${file.name}”: ${(err as Error).message}`);
      setBusy(null);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function deleteDoc(doc: DocSummary) {
    if (!confirm(`Delete “${doc.title}”? This also removes it for everyone it's shared with.`)) return;
    try {
      await api.deleteDoc(doc.id);
      setOwned((list) => list?.filter((d) => d.id !== doc.id) ?? null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1>Documents</h1>
        <div className="actions">
          <button className="btn" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
            {busy === "import" ? "Importing…" : "Import file"}
          </button>
          <button className="btn btn-primary" onClick={createDoc} disabled={busy !== null}>
            {busy === "create" ? "Creating…" : "+ New document"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED}
            hidden
            onChange={(e) => importFile(e.target.files?.[0])}
          />
        </div>
      </div>
      <p className="muted small import-hint">
        Import turns a <strong>.txt</strong>, <strong>.md</strong> or <strong>.docx</strong> file (up to 5 MB) into a new
        editable document.
      </p>

      {error && <div className="alert alert-error">{error}</div>}

      {owned === null && !error ? (
        <p className="muted">Loading your documents…</p>
      ) : (
        <>
          <section>
            <h2>My documents</h2>
            {owned?.length ? (
              <ul className="doc-list">
                {owned.map((d) => (
                  <li key={d.id} className="doc-row">
                    <Link to={`/doc/${d.id}`} className="doc-link">
                      <span className="doc-icon" aria-hidden>▤</span>
                      <span className="doc-title">{d.title}</span>
                    </Link>
                    <span className="badge badge-owner">Owner</span>
                    {d.share_count ? (
                      <span className="muted small">Shared with {d.share_count}</span>
                    ) : (
                      <span className="muted small">Private</span>
                    )}
                    <span className="muted small doc-time">Edited {timeAgo(d.updated_at)}</span>
                    <button className="btn btn-ghost btn-sm" onClick={() => deleteDoc(d)} aria-label={`Delete ${d.title}`}>
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty">You haven't created any documents yet. Start a new one or import a file.</div>
            )}
          </section>

          <section>
            <h2>Shared with me</h2>
            {shared.length ? (
              <ul className="doc-list">
                {shared.map((d) => (
                  <li key={d.id} className="doc-row">
                    <Link to={`/doc/${d.id}`} className="doc-link">
                      <span className="doc-icon shared" aria-hidden>▤</span>
                      <span className="doc-title">{d.title}</span>
                    </Link>
                    <span className={`badge badge-${d.role}`}>{d.role === "editor" ? "Can edit" : "View only"}</span>
                    <span className="muted small">From {d.owner_name}</span>
                    <span className="muted small doc-time">Edited {timeAgo(d.updated_at)}</span>
                    <span />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty">Nothing has been shared with you yet.</div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
