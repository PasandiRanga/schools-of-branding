import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, Copy, Download, MapPin, Pencil, RefreshCw, Reply as ReplyIcon, UserPlus } from "lucide-react";
import { mapEmbed, mapLink } from "../../server/maps";
import { downloadCsv } from "../lib/csv";
import { api, dayOf, due, imageUrl, isOver, lkr, METHODS, num, placeOf, timeOf, whenOf, type Ev, type Guest, type Payment, type Role, type User } from "./api";
import { Bar, ErrorBox, Field, Password, Stat, useBase, useSession, useToast } from "./ui";
import { ScanButton, useEvent, useEvents } from "./Shell";

export const EventState = ({ e }: { e: Ev }) => {
  const [t, c] = e.status === "cancelled" ? ["Cancelled", "is-bad"] : e.status === "draft" ? ["Draft", ""] : isOver(e) ? ["Ended", ""] : ["Live", "is-good"];
  return <span className={`ev-state ${c}`}>{t}</span>;
};

export function MyEvents() {
  const { events, error } = useEvents();
  const role = useSession().me!.user!.role;
  const base = useBase();
  const admin = role === "admin";
  // Kept in the address bar, so going back from an event returns to the same tab.
  const [params, setParams] = useSearchParams();
  const at = params.get("tab"), tab = at === "past" || at === "cancelled" ? at : "next";
  const setTab = (t: typeof tab) => setParams(t === "next" ? {} : { tab: t }, { replace: true });
  if (!events) return <p className="muted">{error ?? "Loading…"}</p>;
  const cancelled = events.filter((e) => e.status === "cancelled");
  const past = events.filter((e) => e.status !== "cancelled" && isOver(e));
  const next = events.filter((e) => e.status !== "cancelled" && !isOver(e)).sort((a, b) => (a.starts_at ?? "9").localeCompare(b.starts_at ?? "9"));
  const list = { next, past, cancelled }[tab];
  return (
    <>
      <div className="ev-head"><div><h1>My events</h1><p>{admin ? "Pick an event to manage its guests and door." : role === "staff" ? "Pick an event to open its scanner." : "Pick an event to add guests or check them in."}</p></div></div>
      <div className="ev-tabs">
        <button className={tab === "next" ? "is-on" : ""} onClick={() => setTab("next")}>Upcoming <em>{next.length}</em></button>
        <button className={tab === "past" ? "is-on" : ""} onClick={() => setTab("past")}>Past <em>{past.length}</em></button>
        <button className={tab === "cancelled" ? "is-on" : ""} onClick={() => setTab("cancelled")}>Cancelled <em>{cancelled.length}</em></button>
      </div>
      {!list.length ? (
        <div className="ev-empty"><CalendarDays /><b>{{ next: "No upcoming events", past: "No past events", cancelled: "No cancelled events" }[tab]}</b>
          {admin && tab === "next" && <><p>Create an event, then add the people who call you.</p><Link className="btn btn-md btn-primary" to="/admin/new">New event</Link></>}
          {admin && tab === "past" && <><p>Add events you have already held. They appear under "Past events" on the home page.</p><Link className="btn btn-md btn-primary" to="/admin/new">Add a past event</Link></>}</div>
      ) : (
        <div className="ev-cards">
          {list.map((e) => (
            <Link key={e.id} to={`${base}/e/${e.id}${admin ? "" : role === "staff" ? "/scan" : "/guests"}`} className="ev-card">
              <div className="ev-card__img">{e.image_id && <img src={imageUrl(e.image_id)} alt="" loading="lazy" />}</div>
              <div><h2>{e.title}</h2><p><CalendarDays size={15} /> {whenOf(e)}</p>{placeOf(e) && <p><MapPin size={15} /> <span>{placeOf(e)}</span></p>}
                <div className="ev-card__n"><span><b>{e.guests}{e.capacity ? ` / ${e.capacity}` : ""}</b> guests{e.checked_in ? <> · <b>{e.checked_in}</b> checked in</> : null}</span><EventState e={e} /></div></div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export function CommandCenter() {
  const ev = useEvent();
  const { reload } = useEvents();
  const [guests, setGuests] = useState<Guest[] | null>(null);
  const id = ev?.id;
  useEffect(() => { if (id) { api<Guest[]>("GET", `/events/${id}/guests`).then(setGuests, () => {}); reload(); } }, [id, reload]);
  if (!ev) return <p className="muted">Loading…</p>;
  const g = (guests ?? []).filter((x) => !x.removed_at);
  const paid = g.reduce((n, x) => n + x.paid, 0);
  const owed = g.reduce((n, x) => n + due(x), 0);
  const inside = g.filter((x) => x.checked_in_at).length;
  const sent = g.filter((x) => x.pass_status === "sent").length;
  const days = ev.starts_at ? Math.ceil((new Date(ev.starts_at).getTime() - Date.now()) / 864e5) : null;
  return (
    <>
      <div className="ev-hero">
        {ev.image_id && <img src={imageUrl(ev.image_id)} alt="" />}
        <div>
          <div className="ev-hero__state"><EventState e={ev} />{ev.status === "live" && days !== null && days > 0 && <span>{days === 1 ? "Starts within a day" : `Starts in ${days} days`}</span>}</div>
          <h1>{ev.title}</h1>
          <p><CalendarDays size={17} /> {whenOf(ev)}</p>
          {placeOf(ev) && <p><MapPin size={17} /> <span>{placeOf(ev)}{mapLink(ev) && <> <a href={mapLink(ev)!} target="_blank" rel="noreferrer">Open in Google Maps</a></>}</span></p>}
          <div className="row">
            <Link to={`/admin/e/${ev.id}/guests?add=1`} className="btn btn-md btn-primary"><UserPlus size={17} /> Add guest</Link>
            <ScanButton ev={ev} />
            <Link to={`/admin/e/${ev.id}/edit`} className="btn btn-md btn-soft"><Pencil size={16} /> Edit event</Link>
          </div>
        </div>
      </div>
      {ev.status === "draft" && <div className="alert alert-info">This is a draft. You can already add guests. <Link to={`/admin/e/${ev.id}/edit`}>Finish and publish it</Link>.</div>}
      <div className="ev-stats">
        <Stat label="Guests" value={<>{g.length}{ev.capacity && <i> / {ev.capacity}</i>}</>} note={ev.capacity ? `${Math.max(0, ev.capacity - g.length)} seats left` : undefined} />
        <Stat label="Checked in" value={inside} note={`${g.length - inside} not arrived`} />
        <Stat label="Collected" value={lkr(paid)} />
        <Stat label="Balance to collect" value={lkr(owed)} note={((n) => `${n} ${n === 1 ? "guest" : "guests"}`)(g.filter((x) => due(x) > 0).length)} />
        <Stat label="Passes emailed" value={sent} note={`${g.filter((x) => x.email && x.pass_status !== "sent").length} waiting to send`} />
      </div>
      {mapEmbed(ev) && <iframe className="ev-map" title="Event location on Google Maps" src={mapEmbed(ev)!} loading="lazy" referrerPolicy="no-referrer" />}
      {(ev.description || ev.agenda) && (
        <div className="ev-panel">
          {ev.description && <><h2>Description</h2><p className="ev-pre">{ev.description}</p></>}
          {ev.agenda && <><h2>Agenda</h2><p className="ev-pre">{ev.agenda}</p></>}
        </div>
      )}
    </>
  );
}

export function Payments() {
  const ev = useEvent();
  const [params, setParams] = useSearchParams();
  const gone = params.get("tab") === "removed";
  const [all, setAll] = useState<Payment[] | null>(null);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const id = ev?.id;
  const load = useCallback(() =>
    Promise.all([api<Payment[]>("GET", `/events/${id}/payments`), api<Guest[]>("GET", `/events/${id}/guests`)])
      .then(([p, g]) => { setAll(p); setGuests(g.filter((x) => !x.removed_at)); }, (e) => setError(e.message)), [id]);
  useEffect(() => { if (id) { setAll(null); load(); } }, [id, load]);
  if (!ev || !all) return <p className="muted">{error ?? "Loading…"}</p>;
  const save = async (done: string, method: "POST" | "DELETE", path: string) => {
    setBusy(true);
    try { await api(method, path, {}); toast(done); } catch (e) { toast((e as Error).message, true); }
    await load();
    setBusy(false);
  };
  const cancelled = ev.status === "cancelled"; // nobody is coming, so everyone who paid gets it back
  const why = cancelled ? "This event is cancelled, so everyone who paid gets their money back." : "They paid and were then removed.";
  // A refunded payment stays under Not coming, even if the guest is put back later and pays again.
  const coming = all.filter((p) => !p.removed_at && !p.refunded_at);
  const removed = all.filter((p) => p.removed_at || p.refunded_at).sort((a, b) => (b.removed_at ?? "").localeCompare(a.removed_at ?? ""));
  // One line for each person, however many times they paid.
  const refunds = [...(cancelled ? all : removed).filter((p) => !p.refunded_at).reduce((m, p) => m.set(p.guest_id!, { ...p, amount: (m.get(p.guest_id!)?.amount ?? 0) + p.amount }), new Map<string, Payment>()).values()];
  const toRefund = refunds.reduce((n, p) => n + p.amount, 0);
  const guestsNote = (n: number) => `${n} ${n === 1 ? "guest" : "guests"}`;
  const list = gone ? removed : coming;
  const people = new Set(removed.map((p) => p.guest_id)).size;
  const total = list.reduce((n, p) => n + p.amount, 0);
  const owe = cancelled ? [] : guests.filter((g) => due(g) > 0);
  const refunded = all.filter((p) => p.refunded_at).reduce((n, p) => n + p.amount, 0);
  return (
    <>
      <div className="ev-head"><div><h1>Payments</h1><p>{ev.title}</p></div>
        <button className="btn btn-md btn-soft" disabled={!list.length} onClick={() => downloadCsv(gone ? "payments not coming.csv" : "payments.csv", [["Date", "Number", "Guest", "Amount (LKR)", "Paid by", "Taken by", ...(gone ? ["Phone", "Removed on", "Refunded on", "Refunded by"] : [])],
          ...list.map((p) => [`${dayOf(p.at)} ${timeOf(p.at)}`, num(p.number!), p.guest, p.amount, METHODS[p.method], p.taken_by, ...(gone ? [p.phone, p.removed_at ? dayOf(p.removed_at) : cancelled ? "Event cancelled" : "Back on the list", p.refunded_at ? dayOf(p.refunded_at) : "", p.refunded_by_name] : [])])])}><Download size={16} /> Export</button></div>
      <div className="ev-tabs">
        <button className={gone ? "" : "is-on"} onClick={() => setParams({}, { replace: true })}>Payments <em>{coming.length}</em></button>
        <button className={gone ? "is-on" : ""} onClick={() => setParams({ tab: "removed" }, { replace: true })}>Not coming <em>{people}</em></button>
      </div>
      {gone && removed.length > 0 && <p className="muted" style={{ marginBottom: "1rem" }}>These people paid and {cancelled ? "got their money back or were" : "were then"} taken off the guest list. Their money is not in the totals under Payments.</p>}
      {(!gone || removed.length > 0) && <div className="ev-stats">
        {gone ? <><Stat label="To refund" value={lkr(toRefund)} note={guestsNote(refunds.length)} /><Stat label="Refunded" value={lkr(refunded)} /></> : <>
          <Stat label="Collected" value={lkr(total)} />
          {!cancelled && <Stat label="Balance to collect" value={lkr(owe.reduce((n, g) => n + due(g), 0))} note={guestsNote(owe.length)} />}
          <Stat label="To refund" value={lkr(toRefund)} note={guestsNote(refunds.length)} /></>}
        {!gone && (Object.keys(METHODS) as (keyof typeof METHODS)[]).map((m) => [m, list.filter((p) => p.method === m).reduce((n, p) => n + p.amount, 0)] as const).filter(([, n]) => n > 0)
          .map(([m, n]) => <Stat key={m} label={METHODS[m]} value={lkr(n)} />)}
      </div>}
      {!list.length ? <div className="ev-empty"><b>{gone ? "Nobody here" : "No payments yet"}</b><p>{gone ? "Guests who paid and were then removed show here." : "Payments you record on a guest show here."}</p></div> : (
        <div className="ev-table"><table><thead><tr><th>Guest</th><th>Amount</th><th>Paid by</th><th>When</th><th>Taken by</th>{gone && <><th>Removed on</th><th>Refund</th></>}</tr></thead>
          <tbody>{list.map((p) => <tr key={p.id}><td data-l="Guest"><span>{gone ? <Link className="linklike" to={`/admin/e/${ev.id}/guests?g=${p.guest_id}`}>{p.guest}</Link> : <b>{p.guest}</b>} <span className="muted">{num(p.number!)}</span></span></td><td data-l="Amount">{lkr(p.amount)}</td>
            <td data-l="Paid by">{METHODS[p.method]}</td><td data-l="When">{dayOf(p.at)}, {timeOf(p.at)}</td><td data-l="Taken by">{p.taken_by ?? "Removed account"}</td>
            {gone && <><td data-l="Removed on">{p.removed_at ? dayOf(p.removed_at) : cancelled ? "Event cancelled" : "Back on the list"}</td><td data-l="Refund">{!p.refunded_at ? <span className="ev-state is-part">To refund</span> : <span><span className="ev-state is-good">Refunded</span> {dayOf(p.refunded_at)}{p.refunded_by_name && ` by ${p.refunded_by_name}`}
              {(p.removed_at || cancelled) && <> <button className="linklike" disabled={busy} onClick={() => confirm(`Undo this refund of ${lkr(p.amount)}? It goes back to To refund.`) && save("Refund undone", "DELETE", `/payments/${p.id}/refund`)}>Undo</button></>}</span>}</td></>}</tr>)}</tbody></table></div>
      )}
      {refunds.length > 0 && <div className="ev-panel" style={{ marginTop: "1.2rem" }}><h2>To refund</h2><p className="muted">{why} Return the money yourself, then mark it here.</p>
        {refunds.map((p) => <div key={p.guest_id} className="ev-owe ev-owe--act"><span><Link className="linklike" to={`/admin/e/${ev.id}/guests?g=${p.guest_id}`}>{p.guest}</Link> {p.phone && <a href={`tel:${p.phone.replace(/[^+\d]/g, "")}`}>{p.phone}</a>}</span><b>{lkr(p.amount)}</b>
          <button className="btn btn-sm btn-soft" disabled={busy} onClick={() => confirm(`Mark ${lkr(p.amount)} as refunded to ${p.guest}? This only records it. It doesn't send any money.`) && save("Marked as refunded", "POST", `/guests/${p.guest_id}/refund`)}>Mark refunded</button></div>)}</div>}
      {!gone && owe.length > 0 && <div className="ev-panel" style={{ marginTop: "1.2rem" }}><h2>Still to pay</h2>
        {owe.map((g) => <div key={g.id} className="ev-owe"><span><b>{g.name}</b> {g.phone && <a href={`tel:${g.phone.replace(/[^+\d]/g, "")}`}>{g.phone}</a>}</span><b>{lkr(due(g))}</b><Bar value={g.paid} max={g.price} /></div>)}</div>}
    </>
  );
}

/** Shows a link once, with a copy button, for when email isn't set up or didn't arrive. */
export function LinkBox({ url, note }: { url: string; note: string }) {
  const toast = useToast();
  return (
    <div className="alert alert-info ev-link"><p>{note}</p>
      <div className="row"><input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link" />
        <button type="button" className="btn btn-sm btn-primary" onClick={() => navigator.clipboard.writeText(url).then(() => toast("Link copied"), () => toast("Select the link and copy it", true))}><Copy size={15} /> Copy</button></div></div>
  );
}

const ROLES: [Role, string, string][] = [
  ["member", "Team member", "Adds guests, takes payments, sends passes and checks people in, for every event."],
  ["admin", "Admin", "Also manages events, programmes, messages, prices and the team."],
];
export function Team() {
  const { me } = useSession();
  const my = me!.user!;
  const toast = useToast();
  const [d, setD] = useState<{ people: (User & { events: string | null })[]; invites: { id: string; email: string; role: Role }[] } | null>(null);
  const [link, setLink] = useState<{ url: string; note: string } | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api<NonNullable<typeof d>>("GET", "/team").then(setD, (e) => setError(e.message));
  useEffect(() => { load(); }, []);
  async function add(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ sent: boolean; url: string }>("POST", "/team", { email, role });
      setLink({ url: r.url, note: r.sent ? `Invite emailed to ${email}. If they can't see it, ask them to check their spam folder, or send them this link on WhatsApp:` : `Email didn't go out, so send this link to ${email} yourself:` });
      setEmail("");
      load();
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); toast(done); load(); } catch (x) { toast((x as Error).message, true); } };
  const reset = (p: User) => act(async () => { setLink({ url: (await api<{ url: string }>("POST", `/team/${p.id}/reset`, {})).url, note: `Send this password reset link to ${p.name}. It works for 2 hours:` }); window.scrollTo({ top: 0, behavior: "smooth" }); }, "Link ready");
  const change = (p: User) => {
    const to = p.role === "member" ? "admin" : "member";
    if (confirm(to === "admin" ? `Make ${p.name} an admin? They will be able to manage events, prices and the team.` : `Make ${p.name} a team member? They will be able to add guests and check them in on every event, and nothing more.`))
      act(() => api("POST", `/team/${p.id}/role`, { role: to }), to === "admin" ? `${p.name} is now an admin` : `${p.name} is now a team member`);
  };
  return (
    <div className="ev-narrow">
      <div className="ev-head"><div><h1>Team</h1><p>{my.owner ? "You are the main admin. Only you can remove accounts or change what someone can do." : "Only the main admin can remove accounts or change what someone can do."}</p></div></div>
      <form className="ev-panel" onSubmit={add}><h2>Add someone</h2><ErrorBox text={error} />
        <fieldset className="ev-roles"><legend>What can they do?</legend>
          {ROLES.map(([k, title, about]) => <label key={k}><input type="radio" name="role" checked={role === k} onChange={() => setRole(k)} /><span><b>{title}</b><small>{about}</small></span></label>)}</fieldset>
        <div className="row ev-inline"><input type="email" required placeholder="name@email.com" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} /><button className="btn btn-md btn-primary" disabled={busy}>{busy ? "Sending…" : "Send invite"}</button></div>
        {link && <LinkBox {...link} />}</form>
      {d && ([["admin", "Admins"], ["member", "Team members"], ["staff", "Door staff"]] as const).map(([k, title]) => {
        const people = d.people.filter((p) => p.role === k);
        const invites = d.invites.filter((i) => i.role === k);
        return (
          <section key={k} className="ev-panel"><h2>{title}</h2>
            {k === "staff" && <p className="muted small">They only scan passes at their own events. Add them on the event's Check in page.</p>}
            {k !== "staff" && !people.length && !invites.length && <p className="muted">Nobody yet. Send an invite above.</p>}
            {people.map((p) => <div key={p.id} className="ev-line ev-person"><span><b>{p.name}{p.id === my.id ? " (you)" : ""}</b><small>{p.email}</small>{p.owner && <small>Main admin</small>}{k === "staff" && <small>{p.events ?? "Not on any event"}</small>}</span>
              {p.id !== my.id && !p.owner && (my.owner || p.role !== "admin") && <span className="ev-person__do">
                <button className="linklike" onClick={() => reset(p)}>Reset password</button>
                {my.owner && <button className="linklike" onClick={() => change(p)}>{p.role === "member" ? "Make admin" : "Make team member"}</button>}
                {my.owner && <button className="linklike is-bad" onClick={() => confirm(`Remove ${p.name}'s account? They're logged out straight away.`) && act(() => api("DELETE", `/team/${p.id}`), "Account removed")}>Remove</button>}</span>}</div>)}
            {invites.map((i) => <div key={i.id} className="ev-line ev-person"><span><b>{i.email}</b><small>Invited, not accepted yet</small></span>
              <span className="ev-person__do"><button className="linklike" onClick={() => act(() => api("DELETE", `/team/invites/${i.id}`), "Invite cancelled")}>Cancel invite</button></span></div>)}
          </section>
        );
      })}
    </div>
  );
}

export function Profile() {
  const { me, reload } = useSession();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    try {
      await api("POST", "/profile", Object.fromEntries(new FormData(form)));
      await reload();
      form.querySelectorAll<HTMLInputElement>("[name=password], [name=newPassword]").forEach((i) => { i.value = ""; });
      toast("Profile saved");
    } catch (x) { setError((x as Error).message); }
  }
  return (
    <div className="ev-narrow"><div className="ev-head"><div><h1>Profile</h1><p>{me!.user!.email}</p></div></div>
      <form className="ev-panel" onSubmit={save}><ErrorBox text={error} />
        <Field label="Your name"><input name="name" autoComplete="name" required maxLength={80} defaultValue={me!.user!.name} /></Field>
        <h2>Change password</h2><p className="muted small">Leave these empty to keep your password. Changing it logs out your other devices.</p>
        <Field label="Current password"><Password name="password" autoComplete="current-password" /></Field>
        <Field label="New password" hint="At least 10 characters."><Password name="newPassword" autoComplete="new-password" minLength={10} /></Field>
        <button className="btn btn-md btn-primary">Save</button></form></div>
  );
}

type Message = { id: string; name: string; email: string; phone: string | null; message: string; done: boolean; created_at: string;
  replies: { id: string; body: string; by: string; at: string; inbound: boolean; from: string | null }[] };
export function Messages() {
  const [list, setList] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const mail = useSession().me!.mail;
  const load = () => api<Message[]>("GET", "/messages").then(setList, (e) => setError(e.message));
  // The saved messages show at once. Checking Gmail takes a few seconds, so new answers are added when they arrive.
  const [note, setNote] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try {
      const r = await api<{ ready: boolean; inbox?: string; added: number }>("POST", "/messages/sync", {});
      setNote(r.ready ? null : `When someone answers your reply, it arrives in ${r.inbox}.`);
      if (r.added) await load();
    } catch (e) { setNote((e as Error).message); }
    setChecking(false);
  };
  useEffect(() => { load(); if (mail) check(); }, []);
  return (
    <div className="ev-narrow"><div className="ev-head"><div><h1>Messages</h1><p>From the contact form on the home page.</p></div>
      {mail && <button className="btn btn-md btn-soft" disabled={checking} onClick={() => { load(); check(); }}><RefreshCw size={16} /> {checking ? "Checking…" : "Check for replies"}</button>}</div>
      {note && <p className="muted small">{note}</p>}
      {list && <ErrorBox text={error} />}
      {!list ? <p className="muted">{error ?? "Loading…"}</p> : !list.length ? <div className="ev-empty"><b>No messages yet</b></div> : list.map((m) => (
        <div key={m.id} className={`ev-panel ${m.done && open !== m.id ? "is-done" : ""}`}>
          <div className="ev-line"><span><b>{m.name}</b><small>{dayOf(m.created_at)}, {timeOf(m.created_at)}</small></span>
            <button className="btn btn-sm btn-soft" onClick={() => api("POST", `/messages/${m.id}/done`, { done: !m.done }).then(load, (e) => setError(e.message))}>{m.done ? "Reopen" : "Mark done"}</button></div>
          <p className="ev-pre">{m.message}</p>
          <p className="small"><a href={`mailto:${m.email}`}>{m.email}</a>{m.phone && <> · <a href={`tel:${m.phone.replace(/[^+\d]/g, "")}`}>{m.phone}</a></>}</p>
          {m.replies.map((r) => <div key={r.id} className={`ev-reply ${r.inbound ? "is-in" : ""}`}><small>{r.by}{r.inbound && r.from && r.from !== m.email.toLowerCase() ? ` (${r.from})` : ""} replied, {dayOf(r.at)}, {timeOf(r.at)}</small><p className="ev-pre">{r.body}</p></div>)}
          {open === m.id ? <Reply m={m} onClose={() => setOpen(null)} onSent={() => { setOpen(null); load(); }} />
            : mail && <button className="btn btn-md btn-primary ev-reply__go" onClick={() => setOpen(m.id)}><ReplyIcon size={16} /> {m.replies.length ? "Reply again" : "Reply"}</button>}
        </div>))}
    </div>
  );
}
function Reply({ m, onClose, onSent }: { m: Message; onClose: () => void; onSent: () => void }) {
  const toast = useToast();
  const start = `Hi ${m.name},\n\n`;
  const [text, setText] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("POST", `/messages/${m.id}/reply`, { reply: text });
      toast(`Reply emailed to ${m.name}`);
      onSent();
    } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  return (
    <form className="ev-reply__form" onSubmit={send}>
      <Field label={`Reply to ${m.email}`}><textarea autoFocus rows={6} maxLength={5000} value={text} disabled={busy} onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} /></Field>
      <ErrorBox text={error} />
      <div className="ev-foot"><button type="button" className="btn btn-md btn-soft" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn btn-md btn-primary" disabled={busy || !text.trim() || text.trim() === start.trim()}>{busy ? "Sending…" : "Send reply"}</button></div>
    </form>
  );
}
