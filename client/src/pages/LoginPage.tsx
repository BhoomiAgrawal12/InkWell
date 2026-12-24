import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";

const DEMO_ACCOUNTS = [
  { email: "alice@ajaia.dev", name: "Alice", hint: "owns the welcome doc" },
  { email: "bob@ajaia.dev", name: "Bob", hint: "has it shared with him" },
  { email: "carol@ajaia.dev", name: "Carol", hint: "starts with nothing" },
];
const DEMO_PASSWORD = "demo1234";

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function signIn(e: string, p: string) {
    setBusy(true);
    setError(null);
    try {
      await login(e, p);
      navigate("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void signIn(email, password);
  }

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>
          <span className="logo" aria-hidden>▤</span> Ajaia Docs
        </h1>
        <p className="muted">Write, format and share documents with your team.</p>

        <form onSubmit={onSubmit} className="stack">
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error && <div className="alert alert-error">{error}</div>}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div className="demo-accounts">
          <p className="muted small">
            Demo accounts (password <code>{DEMO_PASSWORD}</code>) — click one to sign in:
          </p>
          {DEMO_ACCOUNTS.map((a) => (
            <button key={a.email} className="demo-account" disabled={busy} onClick={() => signIn(a.email, DEMO_PASSWORD)}>
              <span className="avatar">{a.name[0]}</span>
              <span>
                <strong>{a.name}</strong> <span className="muted small">{a.email}</span>
                <br />
                <span className="muted small">{a.hint}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
