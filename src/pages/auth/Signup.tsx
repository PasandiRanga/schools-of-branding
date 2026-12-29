import { ONLINE_BOOKING } from "../../config";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { supabase, errorMessage } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import { safeNext } from "./Login";

export default function Signup() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", password: "", marketing: ONLINE_BOOKING });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  if (!loading && user && !checkEmail) return <Navigate to={next} replace />;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}${next}`,
        data: {
          full_name: form.fullName.trim(),
          phone: form.phone.trim(),
          marketing_opt_in: form.marketing,
        },
      },
    });
    setBusy(false);
    if (error) {
      setError(errorMessage(error));
      return;
    }
    if (data.session) navigate(next, { replace: true });
    else setCheckEmail(true); // email confirmation is switched on
  }

  if (checkEmail) {
    return (
      <div className="app-page container app-page--narrow">
        <h1 className="app-title">Check your email</h1>
        <div className="card" style={{ marginTop: "1.6rem" }}>
          <p>
            We sent a confirmation link to <strong>{form.email}</strong>. Open it to activate your account{ONLINE_BOOKING ? ", then you can join programmes" : ", then ask an admin to give you access"}.
          </p>
          <p className="muted small" style={{ marginTop: "0.8rem" }}>Can't see it? Check spam or promotions.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-page container app-page--narrow">
      <h1 className="app-title">{ONLINE_BOOKING ? "Create your account" : "Create a staff account"}</h1>
      <p className="app-sub">{ONLINE_BOOKING ? "Join programmes, reserve seats, get your passes and meeting links in one place." : "For the Schools of Branding team. An admin has to give you access after you sign up."}</p>
      <form className="card auth-card" style={{ marginTop: "1.6rem" }} onSubmit={onSubmit}>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="field">
          <label htmlFor="fullName">Full name</label>
          <input id="fullName" autoComplete="name" required value={form.fullName} onChange={set("fullName")} />
        </div>
        <div className="field">
          <label htmlFor="phone">Mobile number</label>
          <input id="phone" type="tel" autoComplete="tel" placeholder="07X XXX XXXX" required value={form.phone} onChange={set("phone")} />
          {ONLINE_BOOKING && <p className="field-hint">Needed for card payments and session reminders.</p>}
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} />
          <p className="field-hint">At least 8 characters.</p>
        </div>
        {ONLINE_BOOKING && (
          <label className="checkbox">
            <input type="checkbox" checked={form.marketing} onChange={set("marketing")} />
            <span>Email me about new programmes and free sessions.</span>
          </label>
        )}
        <button className="btn btn-lg btn-primary" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>
        <p className="field-hint" style={{ textAlign: "center" }}>
          By creating an account you agree to our <Link to="/terms">terms</Link> and{" "}
          <Link to="/privacy">privacy policy</Link>.
        </p>
        <p className="auth-switch">
          Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
        </p>
      </form>
    </div>
  );
}
