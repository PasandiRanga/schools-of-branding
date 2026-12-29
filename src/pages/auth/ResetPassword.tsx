import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase, errorMessage } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";

/** Landing page for the "reset password" email link (Supabase signs the user in via the link). */
export default function ResetPassword() {
  const { user, loading } = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(errorMessage(error));
    else setDone(true);
  }

  return (
    <div className="app-page container app-page--narrow">
      <h1 className="app-title">Set a new password</h1>
      <div className="card auth-card" style={{ marginTop: "1.6rem" }}>
        {loading ? (
          <p className="muted">Loading…</p>
        ) : !user ? (
          <p>
            This reset link has expired or was already used. <Link to="/login">Request a new one</Link>.
          </p>
        ) : done ? (
          <>
            <div className="alert alert-ok">Password updated.</div>
            <Link className="btn btn-lg btn-primary" to="/account">Go to my account</Link>
          </>
        ) : (
          <form onSubmit={onSubmit}>
            {error && <div className="alert alert-error">{error}</div>}
            <div className="field">
              <label htmlFor="pw">New password</label>
              <input id="pw" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button className="btn btn-lg btn-primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
          </form>
        )}
      </div>
    </div>
  );
}
