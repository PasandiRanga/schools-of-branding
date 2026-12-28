import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Megaphone, ScanLine } from "lucide-react";
import { api, dayOf, lkr, due, num, timeOf, type Ev, type Guest } from "./api";
import { Bar, ErrorBox, Field, Modal, Stat, useSession, useToast } from "./ui";
import { useEvent } from "./Shell";
import { LinkBox } from "./Pages";

export default function CheckIn() {
  const ev = useEvent();
  return ev ? <Page key={ev.id} ev={ev} /> : <p className="muted">Loading…</p>;
}
function Page({ ev }: { ev: Ev }) {
  const { me } = useSession();
  const [guests, setGuests] = useState<Guest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [say, setSay] = useState(false);
  const load = useCallback(() => {
    if (document.hidden) return;
    api<Guest[]>("GET", `/events/${ev.id}/guests`).then((g) => { setGuests(g.filter((x) => !x.removed_at)); setError(null); }, (e) => setError(e.message));
  }, [ev.id]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  const inside = guests.filter((g) => g.checked_in_at).sort((a, b) => b.checked_in_at!.localeCompare(a.checked_in_at!));
  const pct = guests.length ? Math.round((inside.length / guests.length) * 100) : 0;
  const kinds = [["added", "Added by the team"], ["import", "Imported"], ["walkin", "Walk ins"]] as const;
  return (
    <>
      <div className="ev-head"><div><h1>Check in</h1><p>{ev.title}</p></div>
        <div className="row">{me!.user!.role === "admin" && <button className="btn btn-plain btn-sm" disabled={!me!.mail || !guests.some((g) => g.email)} title={me!.mail ? undefined : "Connect Gmail first"} onClick={() => setSay(true)}><Megaphone size={17} /> Announcement</button>}
          <Link className="btn btn-accent btn-sm" to={`/admin/e/${ev.id}/scan`}><ScanLine size={18} /> Launch scanner</Link></div></div>
      <ErrorBox text={error} />
      <div className="ev-door">
        <div className="ev-stats">
          <div className="ev-stat ev-stat--big"><span>Checked in</span><b>{inside.length}<i> / {guests.length}</i></b><Bar value={inside.length} max={guests.length} /><small>{pct}% · {guests.length - inside.length} remaining</small></div>
          <Stat label="Awaiting arrival" value={guests.length - inside.length} />
          <Stat label="Balance to collect" value={lkr(guests.reduce((n, g) => n + due(g), 0))} />
        </div>
        <div className="ev-panel"><h2>Arrivals</h2><p className="muted small">Newest first, updates by itself.</p>
          {!inside.length ? <p className="muted">Nobody has arrived yet.</p> : inside.slice(0, 50).map((g) => <div key={g.id} className="ev-line"><span><b>{g.name}</b><small>No. {num(g.number)}{due(g) > 0 ? ` · ${lkr(due(g))} due` : ""}</small>{g.checked_in_by && <small>Checked in by {g.checked_in_by}</small>}</span><span className="small">{dayOf(g.checked_in_at!) === dayOf(new Date().toISOString()) ? "" : `${dayOf(g.checked_in_at!)}, `}{timeOf(g.checked_in_at!)}</span></div>)}</div>
        <div className="ev-panel"><h2>Door breakdown</h2>
          {kinds.map(([k, l]) => { const a = guests.filter((g) => g.source === k); return <div key={k} className="ev-kind"><span>{l}</span><b>{a.filter((g) => g.checked_in_at).length} / {a.length}</b><Bar value={a.filter((g) => g.checked_in_at).length} max={a.length} /></div>; })}</div>
        {me!.user!.role === "admin" && <Staff ev={ev} />}
      </div>
      {say && <Announce ev={ev} guests={guests.filter((g) => g.email)} onClose={() => setSay(false)} />}
    </>
  );
}
function Staff({ ev }: { ev: Ev }) {
  const toast = useToast();
  const [d, setD] = useState<{ staff: { id: string; name: string; email: string }[]; invites: { id: string; email: string }[] } | null>(null);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<{ url: string; note: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<NonNullable<typeof d>>("GET", `/events/${ev.id}/staff`).then(setD, (e) => setError(e.message)), [ev.id]);
  useEffect(() => { load(); }, [load]);
  async function add(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const r = await api<{ sent: boolean; url: string }>("POST", `/events/${ev.id}/staff`, { email });
      setLink({ url: r.url, note: r.sent ? `Invite emailed to ${email}. If they can't see it, ask them to check their spam folder, or send them this link on WhatsApp:` : `Email didn't go out, so send this link to ${email} yourself:` });
      setEmail("");
      load();
    } catch (x) { setError((x as Error).message); }
  }
  const drop = (id: string) => api("DELETE", `/events/${ev.id}/staff/${id}`).then(() => { toast("Removed from the door"); load(); }, (e) => toast(e.message, true));
  return (
    <div className="ev-panel"><h2>Door staff</h2><p className="muted small">They scan from their own phone and see names and payments only, not phone numbers or the rest of your dashboard.</p>
      <ErrorBox text={error} />
      <form className="row ev-inline" onSubmit={add}><input type="email" required aria-label="Staff email" placeholder="name@email.com" value={email} onChange={(e) => setEmail(e.target.value)} /><button className="btn btn-primary btn-sm">Add</button></form>
      {link && <LinkBox {...link} />}
      {d?.staff.map((s) => <div key={s.id} className="ev-line"><span><b>{s.name}</b><small>{s.email}</small></span><button className="linklike small" onClick={() => drop(s.id)}>Remove</button></div>)}
      {d?.invites.map((s) => <div key={s.id} className="ev-line"><span><b>{s.email}</b><small>Invited, not accepted yet</small></span><button className="linklike small" onClick={() => drop(s.id)}>Cancel</button></div>)}
      {d && !d.staff.length && !d.invites.length && <p className="muted small">No door staff yet. You can always scan yourself.</p>}
    </div>
  );
}
function Announce({ ev, guests, onClose }: { ev: Ev; guests: Guest[]; onClose: () => void }) {
  const toast = useToast();
  const [who, setWho] = useState<"all" | "in" | "out">("all");
  const [at, setAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const to = guests.filter((g) => who === "all" || (who === "in") === Boolean(g.checked_in_at));
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    if (!confirm(`Send this to ${to.length} guest${to.length === 1 ? "" : "s"} now?`)) return;
    setError(null);
    const bad: string[] = [];
    for (let i = 0; i < to.length; i++) {
      setAt(i);
      await api("POST", `/guests/${to[i].id}/announce`, v).catch(() => bad.push(to[i].name));
    }
    setAt(null);
    if (bad.length) setError(`Sent to ${to.length - bad.length}. Not sent to: ${bad.slice(0, 10).join(", ")}${bad.length > 10 ? ` and ${bad.length - 10} more` : ""}.`);
    else { toast(`Announcement sent to ${to.length}`); onClose(); }
  }
  return (
    <Modal title="Announcement" sub="Email your guests about a change or a reminder." onClose={() => at === null && onClose()}>
      <form onSubmit={send}><ErrorBox text={error} />
        <Field label="Send to"><select value={who} onChange={(e) => setWho(e.target.value as typeof who)}><option value="all">Everyone with an email</option><option value="out">Not arrived yet</option><option value="in">Checked in</option></select></Field>
        <Field label="Subject"><input name="subject" required maxLength={150} defaultValue={`Update: ${ev.title}`} /></Field>
        <Field label="Message"><textarea name="message" required rows={5} maxLength={5000} /></Field>
        <div className="ev-foot"><button type="button" className="btn btn-plain btn-sm" disabled={at !== null} onClick={onClose}>Cancel</button><button className="btn btn-primary btn-sm" disabled={at !== null || !to.length}>{at !== null ? `Sending ${at + 1} of ${to.length}…` : `Send to ${to.length}`}</button></div>
      </form>
    </Modal>
  );
}
