import { useCallback, useEffect, useState } from "react";
import { api, type Version, type VersionDetail } from "../api";
import { parseDbDate, timeAgo } from "../time";

interface Props {
  docId: string;
  currentSavedAt: string;
  canRestore: boolean;
  onRestore: (versionId: number) => Promise<void>;
  onClose: () => void;
}

function when(value: string) {
  return parseDbDate(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function HistoryPanel({ docId, currentSavedAt, canRestore, onRestore, onClose }: Props) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [selected, setSelected] = useState<VersionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .listVersions(docId)
      .then((r) => setVersions(r.versions))
      .catch((e) => setError(e.message));
  }, [docId]);

  useEffect(load, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function open(v: Version) {
    setError(null);
    try {
      setSelected(await api.getVersion(docId, v.id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function restore() {
    if (!selected) return;
    if (!confirm(`Restore the version from ${when(selected.saved_at)}? The current version stays in history.`)) return;
    setBusy(true);
    setError(null);
    try {
      await onRestore(selected.id);
      setSelected(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="history-panel card" aria-label="Version history">
      <div className="modal-header">
        <h2>{selected ? "Earlier version" : "Version history"}</h2>
        <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close history">✕</button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {selected ? (
        <>
          <p className="small muted">
            Saved {when(selected.saved_at)}
            {selected.saved_by_name && ` by ${selected.saved_by_name}`} · “{selected.title}”
          </p>
          <div className="history-actions">
            <button className="btn btn-sm" onClick={() => setSelected(null)}>← All versions</button>
            {canRestore && (
              <button className="btn btn-primary btn-sm" onClick={restore} disabled={busy}>
                {busy ? "Restoring…" : "Restore this version"}
              </button>
            )}
          </div>
          {/* Stored content is sanitized on the server before it's ever saved. */}
          <div className="history-preview tiptap" dangerouslySetInnerHTML={{ __html: selected.content || "<p><em>Empty</em></p>" }} />
        </>
      ) : (
        <>
          <p className="small muted">
            A snapshot is kept at most every 5 minutes while people edit, and before every restore.
          </p>
          <ul className="history-list">
            <li className="history-item is-current">
              <strong>Current version</strong>
              <span className="small muted">Last saved {timeAgo(currentSavedAt)}</span>
            </li>
            {versions?.map((v) => (
              <li key={v.id}>
                <button className="history-item" onClick={() => open(v)}>
                  <strong>{when(v.saved_at)}</strong>
                  <span className="small muted">
                    {v.saved_by_name ?? "Unknown"} · {v.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {versions?.length === 0 && <p className="small muted">No earlier versions yet. Keep editing and they'll show up here.</p>}
          {!versions && !error && <p className="small muted">Loading…</p>}
        </>
      )}
    </aside>
  );
}
