import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { ErrorBox, Field, Password, useSession } from "./ui";

const Box = ({ title, sub, children }: { title: string; sub: string; children: ReactNode }) => (
  <main className="ev-auth">
    <Link to="/"><img src="/brand/logo-transparent.png" alt="Schools of Branding home" /></Link>
    <div className="card"><h1>{title}</h1><p className="muted">{sub}</p>{children}</div>
  </main>
);
/** Runs a form's save, showing any problem in the form. */
function useSubmit(fn: (v: Record<string, string>) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError(null);
    await fn(v).catch((x) => setError((x as Error).message));
    setBusy(false);
  };
  return { busy, error, onSubmit };
}
const Email = () => <Field label="Email"><input name="email" type="email" autoComplete="email" required /></Field>;
const NewPassword = () => (
  <Field label="Password" hint="At least 10 characters."><Password name="password" autoComplete="new-password" minLength={10} required /></Field>
);

export function Login() {
  const { me, error: down, reload } = useSession();
  const [params] = useSearchParams();
  const n = params.get("next");
  const next = n && /^\/(?![/\\])/.test(n) ? n : "/admin";
  const f = useSubmit(async (v) => { await api("POST", "/login", v); await reload(); });
  if (me?.user) return <Navigate to={next} replace />;
  if (me?.needsSetup) return <Navigate to="/setup" replace />;
  return (
    <Box title="Team login" sub="For the Schools of Branding team.">
      <form onSubmit={f.onSubmit}>
        <ErrorBox text={f.error ?? down} />
        <Email />
        <Field label="Password"><Password name="password" autoComplete="current-password" required /></Field>
        <button className="btn btn-lg btn-primary btn-block" disabled={f.busy}>{f.busy ? "Logging in…" : "Log in"}</button>
        <p className="ev-auth__alt"><Link to="/forgot">Forgot password?</Link></p>
      </form>
    </Box>
  );
}
export function Setup() {
  const { me, reload } = useSession();
  const f = useSubmit(async (v) => { await api("POST", "/setup", v); await reload(); });
  if (me?.user) return <Navigate to="/admin" replace />;
  if (me && !me.needsSetup) return <Navigate to="/login" replace />;
  return (
    <Box title="Create the first admin" sub="This works once. You become the main admin, the only one who can remove accounts.">
      <form onSubmit={f.onSubmit}>
        <ErrorBox text={f.error} />
        <Field label="Setup code" hint={me?.localDb ? "Leave this empty while trying the site on your computer, unless you set one." : "The ADMIN_SETUP_CODE you saved in Vercel."}>
          <input name="code" autoComplete="off" />
        </Field>
        <Field label="Your name"><input name="name" autoComplete="name" required /></Field>
        <Email />
        <NewPassword />
        <button className="btn btn-lg btn-primary btn-block" disabled={f.busy}>{f.busy ? "Creating…" : "Create admin account"}</button>
      </form>
    </Box>
  );
}
export function Forgot() {
  const [sent, setSent] = useState(false);
  const f = useSubmit(async (v) => { await api("POST", "/forgot", v); setSent(true); });
  return (
    <Box title="Reset your password" sub="We'll email you a link to choose a new one.">
      {sent ? <div className="alert alert-ok">If that email has an account, the link is on its way.</div> : (
        <form onSubmit={f.onSubmit}><ErrorBox text={f.error} /><Email />
          <button className="btn btn-lg btn-primary btn-block" disabled={f.busy}>{f.busy ? "Sending…" : "Send link"}</button></form>
      )}
      <p className="ev-auth__alt"><Link to="/login">Back to login</Link></p>
    </Box>
  );
}
export function Join() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const { reload } = useSession();
  const [i, setI] = useState<{ kind: "admin" | "member" | "staff" | "reset"; email: string; event: string | null; known: boolean } | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => { api<typeof i>("GET", `/invite/${token}`).then(setI, (e) => setBad(e.message)); }, [token]);
  const f = useSubmit(async (v) => { await api("POST", `/invite/${token}`, v); await reload(); navigate("/admin", { replace: true }); });
  if (bad) return <Box title="Link not valid" sub={bad}><p className="ev-auth__alt"><Link to="/login">Go to login</Link></p></Box>;
  if (!i) return <Box title="One moment" sub="Opening your invite…">{null}</Box>;
  const reset = i.kind === "reset";
  const signIn = i.known && !reset;
  return (
    <Box
      title={reset ? "Choose a new password" : i.kind === "staff" ? "Join the door team" : i.kind === "member" ? "Join the team" : "Join as an admin"}
      sub={reset ? i.email : `${i.event ? `${i.event}. ` : ""}${signIn ? `Enter the password for ${i.email}.` : `Create your account for ${i.email}.`}`}
    >
      <form onSubmit={f.onSubmit}>
        <ErrorBox text={f.error} />
        {!i.known && <Field label="Your name"><input name="name" autoComplete="name" required /></Field>}
        {signIn ? <Field label="Password"><Password name="password" autoComplete="current-password" required /></Field> : <NewPassword />}
        <button className="btn btn-lg btn-primary btn-block" disabled={f.busy}>{f.busy ? "Please wait…" : reset ? "Save password" : "Accept"}</button>
      </form>
    </Box>
  );
}
