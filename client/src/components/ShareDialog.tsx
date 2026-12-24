import { useEffect, useState, type FormEvent } from "react";
import { api, type Doc, type Share, type User } from "../api";

interface Props {
  doc: Doc;
  onClose: () => void;
}

export function ShareDialog({ doc, onClose }: Props) {
  const [shares, setShares] = useState<Share[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Share["role"]>("editor");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.listShares(doc.id).then((r) => setShares(r.shares)).catch((e) => setError(e.message));
    api.listUsers().then((r) => setUsers(r.users)).catch(() => undefined);
  }, [doc.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(action: () => Promise<{ shares: Share[] }>) {
    setBusy(true);
    setError(null);
    try {
      const r = await action();
      setShares(r.shares);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (await run(() => api.share(doc.id, email, role))) setEmail("");
  }

  const sharedIds = new Set(shares.map((s) => s.user_id));
  const suggestions = users.filter((u) => !sharedIds.has(u.id));

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="card modal" role="dialog" aria-modal="true" aria-labelledby="share-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="share-title">Share “{doc.title}”</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <form className="share-form" onSubmit={onSubmit}>
          <input
            type="email"
            placeholder="Add people by email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            list="share-users"
            required
            autoFocus
          />
          <datalist id="share-users">
            {suggestions.map((u) => (
              <option key={u.id} value={u.email}>{u.name}</option>
            ))}
          </datalist>
          <select value={role} onChange={(e) => setRole(e.target.value as Share["role"])} aria-label="Access level">
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </select>
          <button className="btn btn-primary" disabled={busy}>Share</button>
        </form>
        {error && <div className="alert alert-error">{error}</div>}

        <h3 className="small muted">People with access</h3>
        <ul className="people">
          <li>
            <span className="avatar">{doc.owner_name[0]}</span>
            <span className="person">
              {doc.owner_name} <span className="muted small">{doc.owner_email}</span>
            </span>
            <span className="muted small">Owner</span>
          </li>
          {shares.map((s) => (
            <li key={s.user_id}>
              <span className="avatar">{s.name[0]}</span>
              <span className="person">
                {s.name} <span className="muted small">{s.email}</span>
              </span>
              <select
                value={s.role}
                disabled={busy}
                onChange={(e) => run(() => api.share(doc.id, s.email, e.target.value as Share["role"]))}
                aria-label={`Access for ${s.name}`}
              >
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              <button
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => run(() => api.unshare(doc.id, s.user_id))}
                aria-label={`Remove ${s.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <p className="muted small">Demo users: alice@ajaia.dev, bob@ajaia.dev, carol@ajaia.dev</p>
      </div>
    </div>
  );
}
