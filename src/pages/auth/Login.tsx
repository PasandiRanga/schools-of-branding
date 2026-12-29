import { ONLINE_BOOKING } from "../../config";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { supabase, errorMessage } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";

/** Only allow same-site redirects after login. */
export const safeNext = (v: string | null) => (v && v.startsWith("/") && !v.startsWith("//") ? v : ONLINE_BOOKING ? "/account" : "/start");

export default function Login() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!loading && user) return <Navigate to={next} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      setError(
        error.message === "Email not confirmed"
          ? "Please confirm your email first. Check your inbox for the link we sent."
          : error.message === "Invalid login credentials"
          ? "That email and password don't match."
          : errorMessage(error),
      );
      return;
    }
    navigate(next, { replace: true });
  }

  async function forgot() {
    setError(null);
    if (!email.trim()) {
      setError("Type your email above first, then click “Forgot password”.");
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) setError(errorMessage(error));
    else setInfo("If that email has an account, we've sent a link to reset the password.");
  }

  return (
    <div className="app-page container app-page--narrow">
      <h1 className="app-title">{ONLINE_BOOKING ? "Welcome back" : "Staff login"}</h1>
      <p className="app-sub">{ONLINE_BOOKING ? "Log in to join programmes and see your passes." : "For the Schools of Branding team."}</p>
      <form className="card auth-card" style={{ marginTop: "1.6rem" }} onSubmit={onSubmit}>
        {error && <div className="alert alert-error">{error}</div>}
        {info && <div className="alert alert-ok">{info}</div>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn btn-lg btn-primary" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
        <p className="auth-switch">
          <button type="button" onClick={forgot} className="linklike">Forgot password?</button>
        </p>
        {ONLINE_BOOKING && (
          <p className="auth-switch">
            New here? <Link to={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link>
          </p>
        )}
      </form>
    </div>
  );
}
