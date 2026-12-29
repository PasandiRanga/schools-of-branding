import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Pencil, PhoneCall, Search, SlidersHorizontal, UserPlus } from "lucide-react";
import { fieldsOf, isBuiltIn, type CallField } from "../../server/callfields";
import { api, ApiError, dayOf, num, type Call, type Ev, type Guest } from "./api";
import { ErrorBox, Field, Modal, useBase, useSession, useToast } from "./ui";
import { useEvent, useEvents } from "./Shell";

const digits = (s: string | null) => (s ?? "").replace(/\D/g, "").slice(-9);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" }); // 2027-01-16
const TABS = [["all", "All"], ["todo", "Not called yet"], ["yes", "Interested"], ["no", "Not interested"], ["guest", "On guest list"]] as const;
type Tab = (typeof TABS)[number][0];
const inTab = (k: Call, t: Tab) => t === "all" || (t === "todo" ? !k.last_call : t === "guest" ? Boolean(k.guest_id) && !k.guest_removed : k.interest === t);
const found = (k: Call, s: string) => {
  const t = s.trim().toLowerCase();
  const n = t.replace(/\D/g, "").replace(/^(0|94)/, "");
  return `${k.name} ${k.email ?? ""} ${k.remark ?? ""} ${Object.values(k.extra).join(" ")}`.toLowerCase().includes(t) || (n.length > 3 && (k.phone ?? "").replace(/\D/g, "").includes(n));
};

const has = (fields: CallField[], id: string) => fields.some((f) => f.id === id);
const say = (f: CallField, v: string | null | undefined) => (!v ? "" : f.type === "yesno" ? (v === "yes" ? "Yes" : "No") : f.type === "date" ? dayOf(v) : v);

/** People the team calls before an event, with what was said. Whoever says yes can go straight to the guest list. */
export default function Calls() {
  const ev = useEvent();
  return ev ? <List key={ev.id} ev={ev} /> : <p className="muted">Loading…</p>;
}

function List({ ev }: { ev: Ev }) {
  const { reload } = useEvents();
  const base = useBase();
  const admin = useSession().me!.user!.role === "admin";
  const fields = useMemo(() => fieldsOf(ev).filter((f) => f.on), [ev]);
  const tabs = TABS.filter(([t]) => (t === "todo" ? has(fields, "last_call") : t === "yes" || t === "no" ? has(fields, "interest") : true));
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(100);
  const [adding, setAdding] = useState<Call | null>(null);
  const load = useCallback(async () => {
    try { setCalls(await api<Call[]>("GET", `/events/${ev.id}/calls`)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [ev.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setShown(100), [tab, find]);
  const put = (k: Call) => setCalls((l) => l?.map((x) => (x.id === k.id ? k : x)) ?? null);
  const show = (id: string | null) => setParams(id ? { c: id } : {}, { replace: true });
  const list = useMemo(() => (calls ?? []).filter((k) => inTab(k, tab) && found(k, find)), [calls, tab, find]);
  const open = calls?.find((k) => k.id === params.get("c"));

  /** The two dropdowns in the list save as soon as they change. */
  async function quick(k: Call, change: Partial<Call>) {
    put({ ...k, ...change, extra: { ...k.extra, ...change.extra } });
    try { put(await api<Call>("PUT", `/calls/${k.id}`, change)); } catch (e) { put(k); toast((e as Error).message, true); load(); }
  }
  /** One answer in the list. Dropdowns can be changed on the spot, the rest open the person. */
  const cell = (k: Call, f: CallField) => {
    if (f.id === "interest") return <select aria-label={`Is ${k.name} interested?`} value={k.interest ?? ""} onChange={(e) => quick(k, { interest: (e.target.value || null) as Call["interest"] })}><Interest /></select>;
    if (f.id === "in_group") return <select aria-label={`Is ${k.name} in the WhatsApp group?`} value={k.in_group ? "yes" : "no"} onChange={(e) => quick(k, { in_group: e.target.value === "yes" })}><option value="no">No</option><option value="yes">Yes</option></select>;
    if (f.id === "last_call") return <span className="ev-day">{k.last_call ? dayOf(k.last_call) : <small>Not called yet</small>}</span>;
    const v = f.id === "remark" ? k.remark : k.extra[f.id];
    if (f.type === "select" || f.type === "yesno") return <select aria-label={`${f.label} for ${k.name}`} value={v ?? ""} onChange={(e) => quick(k, { extra: { [f.id]: e.target.value || null } })}><Choices f={f} v={v} /></select>;
    return <button className="ev-remark" onClick={() => show(k.id)}>{v ? <span>{say(f, v)}</span> : <small>{f.id === "remark" ? "Add a remark" : "Add"}</small>}</button>;
  };
  const columns = fields.filter((f) => f.id !== "email"); // shown under the number
  const done = (k: Call) => { put(k); setAdding(null); reload(); toast(`${k.name} is on the guest list`); };

  return (
    <>
      <div className="ev-head">
        <div><h1>Call list <em>{calls?.length ?? ""}</em></h1><p>People to call before the event.</p></div>
        <div className="row">{admin && ev.status !== "cancelled" && <Link className="btn btn-plain btn-sm" to={`/admin/e/${ev.id}/edit#call-fields`}><SlidersHorizontal size={16} /> Edit fields</Link>}
          <button className="btn btn-primary btn-sm" onClick={() => setParams({ add: "1" })}><UserPlus size={17} /> Add person</button></div>
      </div>
      <ErrorBox text={error} />
      {!calls ? !error && <p className="muted">Loading…</p> : !calls.length ? (
        <div className="ev-empty"><PhoneCall /><b>Nobody to call yet</b><p>Add people who may want to come, then note what they say on the call.</p>
          <button className="btn btn-primary btn-sm" onClick={() => setParams({ add: "1" })}>Add a person</button></div>
      ) : (
        <>
          <div className="ev-tabs">{tabs.map(([t, label]) => <button key={t} className={tab === t ? "is-on" : ""} onClick={() => setTab(t)}>{label} <em>{calls.filter((k) => inTab(k, t)).length}</em></button>)}</div>
          <label className="ev-search"><Search size={18} /><input type="search" placeholder="Search name, number or remark" aria-label="Search the call list" value={find} onChange={(e) => setFind(e.target.value)} /></label>
          {!list.length ? <div className="ev-empty"><PhoneCall /><b>Nobody here</b></div> : (
            <div className="ev-table ev-calls"><table>
              <thead><tr><th>Person</th><th>Contact</th>{columns.map((f) => <th key={f.id}>{f.label}</th>)}<th>Guest list</th></tr></thead>
              <tbody>{list.slice(0, shown).map((k) => (
                <tr key={k.id}>
                  <td><button className="ev-who" onClick={() => show(k.id)}><span><b>{k.name}</b><small>Added by {k.added_by}</small></span></button></td>
                  <td data-l="Contact"><span className="ev-contact">{k.phone && <a href={`tel:${k.phone.replace(/[^+\d]/g, "")}`}>{k.phone}</a>}{k.email && has(fields, "email") && <small>{k.email}</small>}{!k.phone && !(k.email && has(fields, "email")) && <small>None</small>}</span></td>
                  {columns.map((f) => <td key={f.id} data-l={f.label}>{cell(k, f)}</td>)}
                  <td data-l="Guest list">{k.guest_id ? <Link className="ev-onlist" to={`${base}/e/${ev.id}/guests?g=${k.guest_id}`}>{k.guest_removed ? "Removed" : `Guest No. ${num(k.guest_number!)}`}</Link>
                    : <button className="btn btn-plain btn-xs" disabled={ev.status === "cancelled"} onClick={() => setAdding(k)}>Add to guests</button>}</td>
                </tr>))}</tbody>
            </table></div>
          )}
          {list.length > 0 && <p className="muted small ev-count">Showing {Math.min(shown, list.length)} of {list.length} {list.length > shown && <button className="linklike" onClick={() => setShown(shown + 200)}>Show more</button>}</p>}
        </>
      )}
      {params.get("add") && calls && <Person ev={ev} fields={fields} calls={calls} onClose={() => show(null)} onSaved={(k) => { setCalls((l) => [k, ...(l ?? [])]); show(null); reload(); toast(`${k.name} added to the call list`); }} />}
      {open && <Person key={open.id} ev={ev} fields={fields} calls={calls!} k={open} onClose={() => show(null)} onSaved={(k) => { put(k); show(null); toast(k.guest_id ? "Saved in the call list and the guest list" : "Saved"); }}
        onGone={() => { setCalls((l) => l?.filter((x) => x.id !== open.id) ?? null); show(null); reload(); toast(`${open.name} removed from the call list`); }} />}
      {adding && <ToGuests k={adding} ev={ev} onClose={() => setAdding(null)} onDone={done} onStale={() => { setAdding(null); load(); reload(); }} />}
    </>
  );
}
const Interest = () => <><option value="">Not set</option><option value="yes">Interested</option><option value="no">Not interested</option></>;

const Choices = ({ f, v }: { f: CallField; v?: string | null }) => (
  <><option value="">Not set</option>{f.type === "yesno" ? <><option value="yes">Yes</option><option value="no">No</option></> : <>
    {f.options!.map((o) => <option key={o}>{o}</option>)}{v && !f.options!.includes(v) && <option>{v}</option>}</>}</>
);
const LABELS: Record<string, string> = { email: "Email (optional)", interest: "Interested or not", in_group: "Added to the WhatsApp group", last_call: "Last call date" };

/** Adds someone new, or changes someone on the list. Only what was changed is sent, so two people can edit at once. */
function Person({ ev, fields, calls, k, onClose, onSaved, onGone }: { ev: Ev; fields: CallField[]; calls: Call[]; k?: Call; onClose: () => void; onSaved: (k: Call) => void; onGone?: () => void }) {
  const [first] = useState<Record<string, string>>(() => ({
    name: k?.name ?? "", phone: k?.phone ?? "",
    ...Object.fromEntries(fields.map((f) => [f.id, f.id === "in_group" ? (k?.in_group ? "yes" : "no") : String((isBuiltIn(f.id) ? k?.[f.id as "remark"] : k?.extra[f.id]) ?? "")])),
  }));
  const [f, setF] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: string) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const twin = calls.find((x) => x.id !== k?.id && ((digits(f.phone).length === 9 && digits(x.phone) === digits(f.phone)) || (f.email && x.email === f.email.trim().toLowerCase())));
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const changed = Object.entries(f).filter(([key, v]) => !k || v !== first[key]);
    const own = (key: string) => key === "name" || key === "phone" || isBuiltIn(key);
    const body = { ...Object.fromEntries(changed.filter(([key]) => own(key)).map(([key, v]) => [key, key === "in_group" ? v === "yes" : v])), extra: Object.fromEntries(changed.filter(([key]) => !own(key))) };
    try { onSaved(k ? await api<Call>("PUT", `/calls/${k.id}`, body) : await api<Call>("POST", `/events/${ev.id}/calls`, body)); } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  const input = (x: CallField) => {
    const p = { value: f[x.id], onChange: set(x.id) };
    if (x.id === "email") return <input type="email" maxLength={200} autoComplete="off" {...p} />;
    if (x.id === "interest") return <select {...p}><Interest /></select>;
    if (x.id === "in_group") return <select {...p}><option value="no">No</option><option value="yes">Yes</option></select>;
    if (x.type === "select" || x.type === "yesno") return <select {...p}><Choices f={x} v={first[x.id]} /></select>;
    if (x.type === "long") return <textarea rows={x.id === "remark" ? 4 : 3} maxLength={2000} placeholder={x.id === "remark" ? "What was said on the call" : undefined} {...p} />;
    if (x.type === "date") return <input type="date" max={x.id === "last_call" ? today() : undefined} {...p} />;
    if (x.type === "number") return <input type="number" step="any" inputMode="decimal" {...p} />;
    return <input maxLength={2000} autoComplete="off" {...p} />;
  };
  async function remove() {
    if (!confirm(`Remove ${k!.name} from the call list?${k!.guest_id ? " They stay on the guest list." : " Their remark is deleted too."}`)) return;
    try { await api("DELETE", `/calls/${k!.id}`); onGone!(); } catch (x) { setError((x as Error).message); }
  }
  return (
    <Modal title={k ? k.name : "Add a person"} sub={k ? (k.guest_id ? "Also on the guest list. Changes to their name, contacts and remark show there too." : `Added by ${k.added_by}, ${dayOf(k.created_at)}`) : "Someone to call about this event."} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Name"><input required autoFocus={!k} maxLength={120} autoComplete="off" value={f.name} onChange={set("name")} /></Field>
        <div className="ev-asks">
          <Field label="Contact number"><input type="tel" required={!k} maxLength={25} autoComplete="off" placeholder="07X XXX XXXX" value={f.phone} onChange={set("phone")} /></Field>
          {fields.map((x) => <div key={x.id} className={x.type === "long" ? "is-wide" : ""}><Field label={LABELS[x.id] ?? x.label}>{input(x)}</Field>
            {x.id === "last_call" && f.last_call !== today() && <button type="button" className="linklike small ev-today" onClick={() => setF({ ...f, last_call: today() })}>Called today</button>}</div>)}
        </div>
        {twin && <div className="alert alert-warn">{twin.name} is already on the call list with the same contact.</div>}
        <ErrorBox text={error} />
        <div className="ev-foot"><button type="button" className="btn btn-plain btn-sm" onClick={onClose}>Cancel</button><button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "Saving…" : k ? "Save" : "Add to call list"}</button></div>
      </form>
      {k && <button className="ev-remove" onClick={remove}>Remove from call list</button>}
    </Modal>
  );
}

type Twin = { id: string; name: string; number: number; taken: boolean };
/** Moves nobody: they stay on the call list and get a pass and a seat as well. */
function ToGuests({ k, ev, onClose, onDone, onStale }: { k: Call; ev: Ev; onClose: () => void; onDone: (k: Call) => void; onStale: () => void }) {
  const [twin, setTwin] = useState<Twin | null>(null);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  async function add(body: { link?: string; anyway?: boolean }) {
    setBusy(true);
    setError(null);
    try { onDone(await api<Call>("POST", `/calls/${k.id}/guest`, { ...body, force: full })); return; } catch (e) {
      const d = e instanceof ApiError ? e.data : {};
      if (d.twin) setTwin(d.twin as Twin);
      else if (d.full) { setFull(true); setError(`${(e as Error).message} Press the button again to add them anyway.`); }
      else if (e instanceof ApiError && e.status === 409) { toast(e.message, true); onStale(); return; }
      else setError((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <Modal title={twin ? "Already on the guest list?" : `Add ${k.name} to the guest list?`} onClose={onClose}
      sub={twin ? undefined : "They get a pass, a door code and a register number, and hold a seat. They stay on the call list too."}>
      {twin && <p><b>{twin.name}</b> (No. {num(twin.number)}) has the same contact. {twin.taken ? "That guest is connected to someone else on the call list." : "If it's the same person, connect them instead of adding them twice."}</p>}
      {k.interest === "no" && has(fieldsOf(ev).filter((f) => f.on), "interest") && !twin && <div className="alert alert-warn">They are marked as not interested.</div>}
      <ErrorBox text={error} />
      <div className="ev-foot">
        <button className="btn btn-plain btn-sm" onClick={onClose}>Cancel</button>
        {twin && <button className={`btn btn-sm ${twin.taken ? "btn-primary" : "btn-plain"}`} disabled={busy} onClick={() => add({ anyway: true })}>Add as a new guest</button>}
        {!twin?.taken && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => add(twin ? { link: twin.id } : {})}>{busy ? "Saving…" : twin ? "Same person, connect" : full ? "Add anyway" : "Add to guests"}</button>}
      </div>
    </Modal>
  );
}

/** What the call list says about a guest, shown in the guest's own panel. Their email and remark are already in it. */
export function CallNotes({ call, ev }: { call: NonNullable<Guest["call"]>; ev: Ev }) {
  const base = useBase();
  const answer = (f: CallField) => f.id === "interest" ? (call.interest === "yes" ? "Interested" : call.interest === "no" ? "Not interested" : "Not set")
    : f.id === "last_call" ? (call.last_call ? dayOf(call.last_call) : "Not called yet") : f.id === "in_group" ? (call.in_group ? "Yes" : "No") : say(f, call.extra[f.id]) || "Not set";
  const fields = fieldsOf(ev).filter((f) => f.on && f.id !== "email" && f.id !== "remark");
  return (
    <section className="ev-box"><h3>Call list <Link className="linklike small" to={`${base}/e/${ev.id}/calls?c=${call.id}`}><Pencil size={14} /> Edit</Link></h3>
      {fields.length > 0 && <dl className="ev-dl">{fields.map((f) => <Fragment key={f.id}><dt>{f.label}</dt><dd className="ev-pre">{answer(f)}</dd></Fragment>)}</dl>}
    </section>
  );
}
