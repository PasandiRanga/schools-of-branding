import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Ban, Check, Download, Mail, MailCheck, MailWarning, MessageCircle, Pencil, Search, Share2, Upload, UserPlus, Users } from "lucide-react";
import { api, ApiError, dayOf, doorDay, doorSay, due, lkr, METHODS, num, payState, timeOf, fileUrl, type Call, type DoorGuest, type Ev, type Guest, type Method, type Payment } from "./api";
import { download, passFile, passText, toBase64, waNumber } from "./pass";
import { Bar, ErrorBox, Field, Modal, useSession, useToast } from "./ui";
import { useEvent, useEvents } from "./Shell";
import { CallNotes } from "./Calls";
import { MethodField, Money, usePaid } from "./Pay";
import Export, { type Column } from "./Export";
import ImportSheet, { sameAs } from "./ImportSheet";
import type { Target } from "./importList";

export async function emailPass(g: Guest, e: Ev) {
  return api<Guest>("POST", `/guests/${g.id}/send-pass`, { png: await toBase64(await passFile(g, e)) });
}
export const matches = (g: { name: string; number: number; code: string; phone?: string | null; email?: string | null }, s: string) => {
  const t = s.trim().toLowerCase();
  if (!t) return true;
  if (/^#?\d{1,4}$/.test(t)) return g.number === Number(t.replace("#", "")); // a register number
  const digits = t.replace(/\D/g, "").replace(/^(0|94)/, "");
  return `${g.name} ${g.email ?? ""} ${g.code}`.toLowerCase().includes(t) || (digits.length > 5 && (g.phone ?? "").replace(/\D/g, "").includes(digits));
};
const passLabel = (g: Guest) => g.removed_at ? "Removed" : g.pass_status === "sent" ? "Emailed" : g.pass_status === "failed" ? "Email failed" : "Not emailed";
function PassState({ g }: { g: Guest }) {
  const failed = !g.removed_at && g.pass_status === "failed";
  const Icon = g.removed_at ? Ban : failed ? MailWarning : g.pass_status === "sent" ? MailCheck : Mail;
  return <span className={`ev-pass ${failed ? "is-bad" : ""}`}><Icon size={18} /><span>{passLabel(g)}{!g.removed_at && g.pass_status === "sent" && g.pass_sent_at && <small>{dayOf(g.pass_sent_at)}</small>}</span></span>;
}

/** The check in box. Pressing it again takes the check in back. */
function Tick({ g, ev, onTick }: { g: Guest; ev: Ev; onTick: (on: boolean) => void }) {
  const on = Boolean(g.checked_in_at);
  const inside = <><i><Check size={16} strokeWidth={3} /></i>{on ? <span>{timeOf(g.checked_in_at!)}{g.checked_in_by && <small>by {g.checked_in_by}</small>}</span> : "Check in"}</>;
  // After the event the ticks are the record of who came, so they can only be undone from the guest's details.
  if (g.removed_at || ev.status === "cancelled" || (on && doorDay(ev) === "after")) return on ? <span className="ev-tick is-on">{inside}</span> : null;
  return <button className={`ev-tick ${on ? "is-on" : ""}`} aria-pressed={on} aria-label={on ? `Undo check in for ${g.name}` : `Check in ${g.name}`} title={on ? "Press to undo the check in" : undefined} onClick={() => onTick(!on)}>{inside}</button>;
}

const SHEET: Column<Guest>[] = [
  { title: "Register number", value: (g) => num(g.number) }, { title: "Name", width: 28, value: (g) => g.name }, { title: "Email", width: 28, value: (g) => g.email }, { title: "Phone", value: (g) => g.phone },
  { title: "Door code", value: (g) => g.code }, { title: "Price (LKR)", value: (g) => g.price }, { title: "Paid (LKR)", value: (g) => g.paid }, { title: "Balance (LKR)", value: due }, { title: "Payment", value: (g) => payState(g)[0] },
  { title: "Pass", value: passLabel }, { title: "Checked in", width: 22, value: (g) => (g.checked_in_at ? `${dayOf(g.checked_in_at)} ${timeOf(g.checked_in_at)}` : "") }, { title: "Checked in by", value: (g) => g.checked_in_by },
  { title: "Added as", value: (g) => ({ added: "Added", import: "Import", walkin: "Walk in" })[g.source] }, { title: "Added by", value: (g) => g.added_by }, { title: "Notes", width: 44, value: (g) => g.notes },
];
const TABS = [["all", "All"], ["in", "Checked in"], ["pending", "Pending"], ["list", "Imports & walk ins"], ["owe", "Balance due"], ["removed", "Removed"]] as const;
type Tab = (typeof TABS)[number][0];
const inTab = (g: Guest, t: Tab) =>
  t === "removed" ? Boolean(g.removed_at) : !g.removed_at && (t === "all" || (t === "in" && Boolean(g.checked_in_at)) || (t === "pending" && !g.checked_in_at) ||
    (t === "list" && g.source !== "added") || (t === "owe" && due(g) > 0));

export default function Guests() {
  const ev = useEvent();
  return ev ? <List key={ev.id} ev={ev} /> : <p className="muted">Loading…</p>;
}

function List({ ev }: { ev: Ev }) {
  const { reload } = useEvents();
  const { me } = useSession();
  const admin = me!.user!.role === "admin";
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [guests, setGuests] = useState<Guest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [find, setFind] = useState("");
  const [importing, setImporting] = useState(false);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const [shown, setShown] = useState(100);
  const stop = useRef(false);
  const saving = useRef(new Set<string>());
  const load = useCallback(async () => {
    try { setGuests(await api<Guest[]>("GET", `/events/${ev.id}/guests`)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [ev.id]);
  useEffect(() => { load(); return () => { stop.current = true; }; }, [load]);
  useEffect(() => setShown(100), [tab, find]);
  const refresh = () => { load(); reload(); };
  const put = (g: Guest) => setGuests((l) => l?.map((x) => (x.id === g.id ? g : x)) ?? null);

  const list = useMemo(() => (guests ?? []).filter((g) => inTab(g, tab) && matches(g, find)), [guests, tab, find]);
  const open = guests?.find((g) => g.id === params.get("g"));
  const show = (id: string | null) => setParams(id ? { g: id } : {}, { replace: true });
  const unsent = (guests ?? []).filter((g) => !g.removed_at && g.email && g.pass_status !== "sent");

  async function sendAll() {
    if (!confirm(`Email the entry pass to ${unsent.length} guest${unsent.length === 1 ? "" : "s"} who don't have it yet?`)) return;
    stop.current = false;
    let failed = 0, last = "";
    for (let i = 0; i < unsent.length && !stop.current; i++) {
      setSending({ done: i, total: unsent.length });
      try { put(await emailPass(unsent[i], ev)); } catch (e) {
        failed++;
        last = (e as Error).message;
        if (e instanceof ApiError && [0, 401, 503].includes(e.status)) break; // nothing after this would work either
        if (/refused the login/.test(last)) break;
      }
    }
    setSending(null);
    load();
    if (failed) toast(`${failed} not sent. ${last}`, true);
    else if (!stop.current) toast("All passes emailed");
  }
  /** Show the tick straight away, then save it. If it can't be saved, the tick goes back to how it was. */
  async function tick(g: Guest, on: boolean) {
    if (saving.current.has(g.id)) return;
    if (on && doorDay(ev) !== "open") return toast(doorSay(ev), true);
    saving.current.add(g.id);
    const mark = (at: string | null, by: string | null) => setGuests((l) => l?.map((x) => (x.id === g.id ? { ...x, checked_in_at: at, checked_in_by: by } : x)) ?? null);
    const mine = me!.user!.name;
    mark(on ? new Date().toISOString() : null, on ? mine : null);
    try {
      if (on) {
        const r = await api<{ verdict: string; guest?: DoorGuest }>("POST", `/events/${ev.id}/checkin`, { guestId: g.id });
        if (r.verdict === "in") { mark(r.guest!.checked_in_at, mine); toast(`${g.name} is checked in`); }
        else { mark(g.checked_in_at, g.checked_in_by); load(); toast(r.verdict === "already" ? `${g.name} was already checked in` : r.verdict === "not_today" ? doorSay(ev) || "Guests can only be checked in on the day of the event." : "This pass isn't valid", r.verdict !== "already"); }
      } else {
        await api("POST", `/guests/${g.id}/undo-checkin`, {});
        toast(`Check in undone for ${g.name}`);
      }
      reload();
    } catch (e) {
      mark(g.checked_in_at, g.checked_in_by);
      load(); // the save may have worked even though the answer was lost
      toast((e as Error).message, true);
    } finally { saving.current.delete(g.id); }
  }
  const total = guests?.filter((g) => !g.removed_at).length ?? 0;
  return (
    <>
      <div className="ev-head">
        <h1>Guests <em>{total}</em></h1>
        <div className="row">
          {admin && <Export name={`${ev.title} guests`} sheet="Guests" columns={SHEET} disabled={!total}
            load={async () => (await api<Guest[]>("GET", `/events/${ev.id}/guests`)).filter((g) => !g.removed_at).sort((a, b) => a.number - b.number)} />}
          <button className="btn btn-md btn-soft" onClick={() => setImporting(true)}><Upload size={16} /> Import guests</button>
          <button className="btn btn-md btn-primary" onClick={() => setParams({ add: "1" })}><UserPlus size={17} /> Add guest</button>
        </div>
      </div>
      <ErrorBox text={error} />
      {sending ? (
        <div className="alert alert-info ev-send"><span>Emailing passes, {sending.done} of {sending.total}. Keep this page open.</span><button className="btn btn-sm btn-soft" onClick={() => { stop.current = true; }}>Stop</button><Bar value={sending.done} max={sending.total} /></div>
      ) : unsent.length > 0 && me!.mail && ev.status !== "cancelled" ? (
        <div className="alert alert-info ev-send"><span>{unsent.length} guest{unsent.length === 1 ? " hasn't" : "s haven't"} been emailed a pass yet.</span><button className="btn btn-sm btn-primary" onClick={sendAll}><Mail size={15} /> Email passes</button></div>
      ) : null}
      {!me!.mail && <div className="alert alert-warn">Pass emails are off until Gmail is connected. You can still download passes and send them on WhatsApp.</div>}
      {!guests ? !error && <p className="muted">Loading…</p> : (
        <>
          <div className="ev-tabs">
            {TABS.map(([k, label]) => {
              const n = guests.filter((g) => inTab(g, k)).length;
              return (k === "owe" || k === "removed") && !n && tab !== k ? null : <button key={k} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{label} <em>{n}</em></button>;
            })}
          </div>
          <label className="ev-search"><Search size={18} /><input type="search" placeholder="Search name, phone, code or number" aria-label="Search this list" value={find} onChange={(e) => setFind(e.target.value)} /></label>
          {!list.length ? (
            <div className="ev-empty"><Users /><b>{find || tab !== "all" ? "Nobody here" : "No guests yet"}</b>
              {!find && tab === "all" && <><p>Add people as they call you, or import a list.</p><div className="row"><button className="btn btn-md btn-primary" onClick={() => setParams({ add: "1" })}>Add a guest</button>
                <button className="btn btn-md btn-soft" onClick={() => setImporting(true)}>Import a guest list</button></div></>}</div>
          ) : (
            <div className="ev-table ev-guests"><table>
              <thead><tr><th>Guest</th><th>Payment</th><th>Contact</th><th>Door code</th><th>Pass</th><th>Checked in</th></tr></thead>
              <tbody>{list.slice(0, shown).map((g) => (
                <tr key={g.id} className={g.removed_at ? "is-off" : ""}>
                  <td><button className="ev-who" onClick={() => show(g.id)}><i>{g.name.slice(0, 1).toUpperCase()}</i><span><b>{g.name}</b><small>No. {num(g.number)}</small><small>{g.added_by ? `Added by ${g.added_by}` : "Added by: not recorded"}</small></span></button></td>
                  <td data-l="Payment"><Money g={g} /></td>
                  <td data-l="Contact"><span className="ev-contact">{g.phone && <span>{g.phone}</span>}{g.email && <small>{g.email}</small>}{!g.phone && !g.email && <small>None</small>}</span></td>
                  <td data-l="Door code"><span className="mono">{g.code}</span></td>
                  <td data-l="Pass"><PassState g={g} /></td>
                  <td data-l="Checked in"><Tick g={g} ev={ev} onTick={(on) => tick(g, on)} /></td>
                </tr>))}</tbody>
            </table></div>
          )}
          {list.length > 0 && <p className="muted small ev-count">Showing {Math.min(shown, list.length)} of {list.length} {list.length > shown && <button className="linklike" onClick={() => setShown(shown + 200)}>Show more</button>}</p>}
        </>
      )}
      {params.get("add") && guests && <AddGuest ev={ev} guests={guests} onClose={() => show(null)} onAdded={(id) => { refresh(); show(id); }} />}
      {importing && guests && <Import ev={ev} guests={guests} admin={admin} onClose={() => setImporting(false)} onDone={(n) => { setImporting(false); toast(n === 1 ? "1 guest imported" : `${n} guests imported`); refresh(); }} />}
      {open && <Panel key={open.id} g={open} ev={ev} mail={me!.mail} admin={admin} onClose={() => show(null)} onChange={(g) => { put(g); reload(); }} reload={refresh} onTick={(on) => tick(open, on)} />}
    </>
  );
}

function AddGuest({ ev, guests, onClose, onAdded }: { ev: Ev; guests: Guest[]; onClose: () => void; onAdded: (id: string) => void }) {
  const toast = useToast();
  const { me } = useSession();
  const [f, setF] = useState({ name: "", email: "", phone: "", notes: "", price: String(ev.price || "") });
  const [send, setSend] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const price = Number(f.price) || 0;
  const { paid, method, box } = usePaid(price);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const digits = (s: string) => s.replace(/\D/g, "").slice(-9);
  const alike = (p: { phone: string | null; email: string | null }) => (digits(f.phone).length === 9 && digits(p.phone ?? "") === digits(f.phone)) || Boolean(f.email && p.email === f.email.trim().toLowerCase());
  const twin = guests.find((g) => !g.removed_at && alike(g));
  const gone = twin ? undefined : guests.find((g) => g.removed_at && alike(g));
  // Someone on the call list who isn't a guest yet. The same name is connected by itself, for another name they are asked.
  const [calls, setCalls] = useState<Call[]>([]);
  const [same, setSame] = useState<string | null>(null);
  useEffect(() => { api<Call[]>("GET", `/events/${ev.id}/calls`).then(setCalls, () => {}); }, [ev.id]);
  const plain = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const waiting = calls.filter((k) => (!k.guest_id || k.guest_removed) && alike(k));
  const called = waiting.find((k) => plain(k.name) === plain(f.name)) ?? waiting[0];
  const named = called && plain(called.name) === plain(f.name);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const [{ id }] = await api<{ id: string }[]>("POST", `/events/${ev.id}/guests`, { guests: [{ ...f, price, paid, method: paid ? method : undefined }], call: called && same === called.id ? called.id : undefined, force: full });
      onAdded(id);
      if (f.email && send && me!.mail) {
        const g = (await api<Guest[]>("GET", `/events/${ev.id}/guests`)).find((x) => x.id === id)!;
        await emailPass(g, ev).then(() => toast(`Entry pass emailed to ${g.name}`), (x) => toast(`Guest added, but: ${x.message}`, true));
        onAdded(id);
      } else toast(`${f.name.trim()} added`);
    } catch (x) {
      if (x instanceof ApiError && x.data.full) setFull(true);
      setError((x as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Add a guest" sub="They get a QR pass, a door code and a register number, and hold a seat." onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Name"><input required autoFocus maxLength={120} autoComplete="off" value={f.name} onChange={set("name")} /></Field>
        <div className="field-row">
          <Field label="Phone (optional)"><input type="tel" maxLength={25} autoComplete="off" placeholder="07X XXX XXXX" value={f.phone} onChange={set("phone")} /></Field>
          <Field label="Email (optional)"><input type="email" maxLength={200} autoComplete="off" value={f.email} onChange={set("email")} /></Field>
        </div>
        {twin && <div className="alert alert-warn">{twin.name} (No. {num(twin.number)}) is already on the list with the same contact.</div>}
        {gone && <div className="alert alert-warn">{gone.name} (No. {num(gone.number)}) was on the list with the same contact and was removed. If it's the same person, <button type="button" className="linklike" onClick={() => onAdded(gone.id)}>open them and put them back</button>, so they keep their number and payments.</div>}
        {called && f.name.trim() && (named ? <div className="alert alert-info">{called.name} is on the call list. The two are connected when you add them.</div>
          : <div className="alert alert-info"><p>{called.name} on the call list has the same contact.</p><label className="checkbox"><input type="checkbox" checked={same === called.id} onChange={(e) => setSame(e.target.checked ? called.id : null)} /> It's the same person, connect them</label></div>)}
        {me!.user!.role === "admin" && <Field label="Price (LKR)" hint="Change it to give a discount. 0 means free."><input type="number" min={0} step="0.01" inputMode="decimal" value={f.price} placeholder="0" onChange={set("price")} /></Field>}
        {box}
        <Field label="Notes (optional)"><input maxLength={1000} autoComplete="off" value={f.notes} onChange={set("notes")} /></Field>
        {f.email && me!.mail ? <label className="checkbox"><input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} /> Email the pass now</label>
          : <p className="muted small">{f.email ? "Pass emails are off, so send it from their row." : "No email? You can still download their pass or send it on WhatsApp."}</p>}
        <p className="muted small">Saved as added by <b>{me!.user!.name}</b>.</p>
        <ErrorBox text={error && full ? `${error} Press the button again to add them anyway.` : error} />
        <div className="ev-foot"><button type="button" className="btn btn-md btn-soft" onClick={onClose}>Cancel</button><button className="btn btn-md btn-primary" disabled={busy}>{busy ? "Adding…" : full ? "Add anyway" : "Add guest"}</button></div>
      </form>
    </Modal>
  );
}
const NEEDED = ["name"];
function Import({ ev, guests, admin, onClose, onDone }: { ev: Ev; guests: Guest[]; admin: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const [method, setMethod] = useState<Method>("bank_transfer");
  const targets = useMemo<Target[]>(() => [
    { id: "name", label: "Name", kind: "name" }, { id: "email", label: "Email", kind: "email" }, { id: "phone", label: "Phone", kind: "phone" }, { id: "paid", label: "Amount paid", kind: "money" },
    ...(admin ? [{ id: "price", label: "Ticket price", kind: "money" } as Target] : []), { id: "notes", label: "Notes", kind: "long" },
  ], [admin]);
  const check = useCallback((v: Record<string, string>) => {
    const price = Number(v.price || ev.price);
    return Number(v.paid || 0) > price ? `paid ${lkr(Number(v.paid))}, which is more than the price (${price ? lkr(price) : "free"})` : null;
  }, [ev.price]);
  const taken = useMemo(() => new Set(guests.filter((g) => !g.removed_at).flatMap((g) => sameAs(g, true))), [guests]);
  return (
    <ImportSheet title="Import guests" sub="Use any Excel (.xlsx) or CSV file. The columns can have any title and any order. Only a name is needed." noun={["guest", "guests"]}
      targets={targets} needed={NEEDED} check={check} taken={taken} withName max={500} onClose={onClose}
      other="A column that doesn't fit anywhere can go into Notes. Its title is kept."
      example={{ file: "guest list example.csv", rows: [["Name", "Email", "Phone", "Paid", "Notes"], ["Nimal Perera", "nimal@example.com", "0771234567", "2500", ""]] }}
      extra={(rows) => rows.some((r) => Number(r.values.paid) > 0) && <MethodField value={method} onChange={setMethod} />}
      onSave={async (rows, force) => {
        const r = await api<unknown[]>("POST", `/events/${ev.id}/guests`, { source: "import", force, guests: rows.map((x) => ({ ...x.values, line: x.line, method: Number(x.values.paid) > 0 ? method : undefined })) });
        onDone(r.length);
      }} />
  );
}

function Panel({ g, ev, mail, admin, onClose, onChange, reload, onTick }: {
  g: Guest; ev: Ev; mail: boolean; admin: boolean; onClose: () => void; onChange: (g: Guest) => void; reload: () => void; onTick: (on: boolean) => void;
}) {
  const toast = useToast();
  const [pic, setPic] = useState<{ url: string; file: File } | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  useEffect(() => {
    let url = "", gone = false;
    passFile(g, ev).then((file) => { if (!gone) { url = URL.createObjectURL(file); setPic({ url, file }); } }, () => {});
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [g.name, g.code, g.number, ev]);
  useEffect(() => { api<Payment[]>("GET", `/guests/${g.id}/payments`).then(setPayments, () => {}); }, [g.id, g.paid, g.refunded]);
  const run = async (what: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(what);
    try { await fn(); if (done) toast(done); } catch (e) { toast((e as Error).message, true); reload(); }
    setBusy("");
  };
  const share = async () => {
    try { await navigator.share({ files: [pic!.file], text: passText(g, ev) }); } catch (e) { if ((e as Error).name !== "AbortError") toast("Sharing didn't work. Download the pass instead.", true); }
  };
  const canShare = pic && typeof navigator.canShare === "function" && navigator.canShare({ files: [pic.file] });
  // A phone can share the picture and the words together, so there it goes first.
  // On a computer WhatsApp opens with the message, and shows a picture of the pass under its link.
  const phone = canShare && window.matchMedia("(pointer: coarse)").matches;
  const chat = g.phone ? `https://wa.me/${waNumber(g.phone)}?text=${encodeURIComponent(passText(g, ev))}` : "";
  const off = Boolean(g.removed_at) || ev.status === "cancelled";
  const back = () => run("back", async () => {
    const go = (force: boolean) => api("POST", `/guests/${g.id}/restore`, { force });
    try { await go(false); } catch (e) {
      if (!(e instanceof ApiError && e.data.full)) throw e;
      if (!confirm(`${e.message} Put ${g.name} back anyway?`)) return;
      await go(true);
    }
    toast(`${g.name} is back on the guest list`);
    reload();
  });
  const owed = due(g);

  return (
    <Modal side title={g.name} sub={`No. ${num(g.number)} · ${{ added: "Added", import: "Imported", walkin: "Walk in" }[g.source]} ${dayOf(g.created_at)}${g.added_by ? ` by ${g.added_by}` : ""}`} onClose={onClose}>
      {g.checked_in_at ? (
        <div className="ev-arrived"><Check size={20} /><span><b>Checked in</b><small>{dayOf(g.checked_in_at)}, {timeOf(g.checked_in_at)}{g.checked_in_by ? ` by ${g.checked_in_by}` : ""}</small></span>
          {!off && <button className="btn btn-sm btn-soft" onClick={() => onTick(false)}>Undo check in</button>}</div>
      ) : g.removed_at && <div className="alert alert-warn ev-send"><span>Removed from the guest list. This pass no longer works.</span>{ev.status !== "cancelled" && <button className="btn btn-sm btn-primary" disabled={busy === "back"} onClick={back}>Put back</button>}</div>}
      {!off && !g.checked_in_at && <button className="btn btn-lg btn-accent btn-block" onClick={() => onTick(true)}>Check in now</button>}

      <section className="ev-box"><h3>Payment <span className={`ev-state ${payState(g)[1]}`}>{payState(g)[0]}</span></h3>
        {g.price > 0 && <><Bar value={g.paid} max={g.price} /><p className="ev-sum"><span>Price <b>{lkr(g.price)}</b></span><span>Paid <b>{lkr(g.paid)}</b></span><span>Balance <b>{lkr(owed)}</b></span></p></>}
        {payments.map((p) => <div key={p.id} className="ev-line small"><span>{lkr(p.amount)}, {METHODS[p.method].toLowerCase()}<small>{dayOf(p.at)}, {timeOf(p.at)}{p.taken_by ? ` by ${p.taken_by}` : ""}</small>{p.refunded_at && <small>Refunded {dayOf(p.refunded_at)}{p.refunded_by_name ? ` by ${p.refunded_by_name}` : ""}</small>}</span>
          {admin && !p.refunded_at && <button className="linklike" onClick={() => confirm(`Remove this payment of ${lkr(p.amount)}?`) && run("del", async () => { await api("DELETE", `/payments/${p.id}`); reload(); }, "Payment removed")}>Remove</button>}</div>)}
        {owed > 0 && !off && (
          <form className="ev-payform" onSubmit={(e) => { e.preventDefault(); run("pay", async () => { onChange(await api<Guest>("POST", `/guests/${g.id}/payment`, { amount: Number(amount || owed), method, paid: g.paid })); setAmount(""); }, "Payment recorded"); }}>
            <Field label="Amount received"><input type="number" min={0.01} max={owed} step="0.01" inputMode="decimal" placeholder={String(owed)} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <MethodField value={method} onChange={setMethod} />
            <button className="btn btn-md btn-primary" disabled={busy === "pay"}>Record payment</button>
          </form>)}
      </section>

      <section className="ev-box"><h3>Entry pass</h3>
        {pic ? <img className="ev-passpic" src={pic.url} alt={`Entry pass for ${g.name}`} /> : <p className="muted">Making the pass…</p>}
        <p className="ev-sum"><span>Door code <b className="mono">{g.code}</b></span><span>Register number <b>{num(g.number)}</b></span></p>
        {!off && <div className="ev-actions">
          <button className="btn btn-md btn-primary" disabled={!pic} onClick={() => download(pic!.file, pic!.file.name)}><Download size={16} /> Download pass</button>
          <button className="btn btn-md btn-primary" disabled={!g.email || !mail || busy === "mail"} onClick={() => run("mail", async () => onChange(await emailPass(g, ev)), `Entry pass emailed to ${g.name}`)}><Mail size={16} /> {busy === "mail" ? "Sending…" : g.pass_status === "sent" ? "Resend email" : "Email pass"}</button>
          {phone ? <>
            <button className="btn btn-md btn-soft" onClick={share}><Share2 size={16} /> Share pass</button>
            {chat && <a className="btn btn-md btn-soft" target="_blank" rel="noreferrer" href={chat}><MessageCircle size={16} /> WhatsApp text</a>}
          </> : <>
            {chat && <a className="btn btn-md btn-soft" target="_blank" rel="noreferrer" href={chat}><MessageCircle size={16} /> WhatsApp</a>}
            {canShare && <button className="btn btn-md btn-soft" onClick={share}><Share2 size={16} /> Share pass</button>}
          </>}
        </div>}
        <p className="muted small">{g.pass_status === "sent" ? `Emailed ${dayOf(g.pass_sent_at!)}, ${timeOf(g.pass_sent_at!)}.` : g.pass_status === "failed" ? "The last email couldn't be sent. Check the address." : !g.email ? "Add an email address to send the pass by email." : !mail ? "Pass emails are off until Gmail is connected." : "Not emailed yet."}</p>
      </section>

      <section className="ev-box"><h3>Contact {!edit && <button className="linklike small" onClick={() => setEdit(true)}><Pencil size={14} /> Edit</button>}</h3>
        {edit ? <EditGuest g={g} admin={admin} onCancel={() => setEdit(false)} onSaved={(x) => { onChange(x); setEdit(false); toast("Guest updated"); }} /> : <dl className="ev-dl">
          <dt>Phone</dt><dd>{g.phone ? <a href={`tel:${g.phone.replace(/[^+\d]/g, "")}`}>{g.phone}</a> : "None"}</dd><dt>Email</dt><dd>{g.email ?? "None"}</dd>{g.notes && <><dt>Notes</dt><dd className="ev-pre">{g.notes}</dd></>}</dl>}
      </section>
      {g.call && <CallNotes call={g.call} ev={ev} />}
      {g.kept_files.length > 0 && <section className="ev-box"><h3>Files</h3>
        {g.kept_files.map((x) => <div key={x.id} className="ev-line small"><span>{x.label}<small><a href={fileUrl(x)} target="_blank" rel="noreferrer">{x.name}</a></small></span>
          <button className="linklike" onClick={() => confirm(`Remove ${x.name}? It can't be brought back.`) && run("file", async () => onChange(await api<Guest>("DELETE", `/guests/${g.id}/files/${x.id}`)), "File removed")}>Remove</button></div>)}</section>}
      {admin && !g.removed_at && (<button className="btn btn-md btn-danger btn-block" onClick={() => confirm(`Remove ${g.name}? Their pass stops working and their seat opens up.${g.paid ? ` They have paid ${lkr(g.paid)}, so remember any refund. It leaves the totals and moves to Not coming on the Payments page.` : ""}`) && run("rm", async () => { await api("POST", `/guests/${g.id}/remove`, {}); reload(); }, "Guest removed")}>Remove from guest list</button>)}
    </Modal>
  );
}
function EditGuest({ g, admin, onSaved, onCancel }: { g: Guest; admin: boolean; onSaved: (g: Guest) => void; onCancel: () => void }) {
  const [first] = useState(g);
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Only what was changed, so a newer edit from the call list or a teammate isn't undone.
    const changed = [...new FormData(e.currentTarget)].filter(([k, v]) => String(v) !== String(first[k as keyof Guest] ?? ""));
    try { onSaved(await api<Guest>("PUT", `/guests/${g.id}`, Object.fromEntries(changed))); } catch (x) { setError((x as Error).message); }
  }
  return (
    <form onSubmit={save}>
      <Field label="Name"><input name="name" required maxLength={120} defaultValue={g.name} /></Field>
      <Field label="Phone"><input name="phone" type="tel" maxLength={25} defaultValue={g.phone ?? ""} /></Field>
      <Field label="Email"><input name="email" type="email" maxLength={200} defaultValue={g.email ?? ""} /></Field>
      {admin && <Field label="Price (LKR)"><input name="price" type="number" min={0} step="0.01" defaultValue={g.price} /></Field>}
      <Field label="Notes"><textarea name="notes" rows={2} maxLength={2000} defaultValue={g.notes ?? ""} /></Field>
      <ErrorBox text={error} />
      <div className="ev-foot"><button type="button" className="btn btn-md btn-soft" onClick={onCancel}>Cancel</button><button className="btn btn-md btn-primary">Save</button></div>
    </form>
  );
}
