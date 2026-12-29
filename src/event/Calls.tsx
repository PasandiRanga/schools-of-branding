import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Pencil, PhoneCall, Search, SlidersHorizontal, Upload, UserPlus } from "lucide-react";
import { fieldsOf, isFile, type CallField } from "../../server/callfields";
import type { Ready } from "../lib/upload";
import { api, ApiError, dayOf, fileUrl, num, type Call, type Ev, type Guest } from "./api";
import { ErrorBox, Modal, useBase, useSession, useToast } from "./ui";
import { useEvent, useEvents } from "./Shell";
import { CallRow, columnsOf, NewRow, read, today, type Act } from "./CallGrid";
import Export, { type Column } from "./Export";
import ImportSheet, { sameAs } from "./ImportSheet";
import type { Target } from "./importList";
import { toBase64 } from "./pass";

const TABS = [["all", "All"], ["todo", "Not called yet"], ["yes", "Interested"], ["no", "Not interested"], ["guest", "On guest list"]] as const;
type Tab = (typeof TABS)[number][0];
const inTab = (k: Call, t: Tab) => t === "all" || (t === "todo" ? !k.last_call : t === "guest" ? Boolean(k.guest_id) && !k.guest_removed : k.interest === t);
const found = (k: Call, s: string) => {
  const t = s.trim().toLowerCase();
  const n = t.replace(/\D/g, "").replace(/^(0|94)/, "");
  return `${k.name} ${k.email ?? ""} ${k.remark ?? ""} ${Object.values(k.extra).join(" ")} ${Object.values(k.files).map((f) => f.name).join(" ")}`.toLowerCase().includes(t) || (n.length > 3 && (k.phone ?? "").replace(/\D/g, "").includes(n));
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
  const [params] = useSearchParams();
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(100);
  const [adding, setAdding] = useState<string | null>(null);
  const [open, setOpen] = useState(params.get("add") ? 1 : 0); // counts up, so pressing Add person again goes back to the row
  const [kept, setKept] = useState<Set<string>>(new Set()); // just changed here: stays in view even if it no longer fits the tab
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(0); // changes on their way
  const load = useCallback(async () => {
    try { setCalls(await api<Call[]>("GET", `/events/${ev.id}/calls`)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [ev.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setShown(100); setKept(new Set()); }, [tab, find]);
  const put = (k: Call) => setCalls((l) => l?.map((x) => (x.id === k.id ? k : x)) ?? null);
  const list = useMemo(() => (calls ?? []).filter((k) => kept.has(k.id) || (inTab(k, tab) && found(k, find))), [calls, tab, find, kept]);
  const wanted = params.get("c");
  const at = list.findIndex((k) => k.id === wanted);
  const rows = Math.max(shown, at + 1);
  const target = calls?.find((k) => k.id === adding);

  // One person's changes are saved one after the other, so quick typing can't mix them up.
  const queue = useRef(new Map<string, Promise<unknown>>());
  const send = useCallback(async (id: string, work: () => Promise<Call>) => {
    setKept((l) => (l.has(id) ? l : new Set(l).add(id)));
    const mine = (queue.current.get(id) ?? Promise.resolve()).catch(() => {}).then(work);
    queue.current.set(id, mine);
    setSaving((n) => n + 1);
    try {
      const k = await mine;
      if (queue.current.get(id) === mine) put(k); // an older answer would bring back older values
      return k;
    } catch (e) { toast((e as Error).message, true); throw e; } finally { setSaving((n) => n - 1); if (queue.current.get(id) === mine) queue.current.delete(id); }
  }, [toast]);
  const act = useMemo<Act>(() => ({
    save: (id, change) => send(id, () => api<Call>("PUT", `/calls/${id}`, change)),
    upload: (id, field, file) => send(id, async () => api<Call>("POST", `/calls/${id}/files`, { field, name: file.name, data: await toBase64(file.blob) }, 120000)),
    unfile: (id, field) => send(id, () => api<Call>("DELETE", `/calls/${id}/files/${field}`)),
    toGuests: async (k) => { await queue.current.get(k.id)?.catch(() => {}); setAdding(k.id); },
    remove: async (k) => {
      if (!confirm(`Remove ${k.name} from the call list?${k.guest_id ? " They stay on the guest list." : " Their remark and files are deleted too."}`)) return;
      try { await api("DELETE", `/calls/${k.id}`); setCalls((l) => l?.filter((x) => x.id !== k.id) ?? null); reload(); toast(`${k.name} removed from the call list`); } catch (e) { toast((e as Error).message, true); }
    },
  }), [send, toast, reload]);
  async function add(body: object, files: Record<string, Ready>) {
    const k = await api<Call>("POST", `/events/${ev.id}/calls`, body);
    setTab("all"); setFind("");
    setCalls((l) => [k, ...(l ?? [])]);
    reload();
    toast(`${k.name} added to the call list`);
    for (const [field, file] of Object.entries(files)) act.upload(k.id, field, file).catch(() => toast(`${file.name} wasn't saved. Add it again on ${k.name}'s row.`, true));
  }
  const columns = useMemo(() => columnsOf(fields), [fields]);
  const sheet = useMemo<Column<Call>[]>(() => [...columns.map((f): Column<Call> => ({
    title: f.label, width: f.id === "email" || f.id === "name" ? 28 : f.type === "long" || f.id === "remark" ? 44 : undefined, date: f.type === "date",
    value: (k) => { if (isFile(f)) return k.files[f.id] ? location.origin + fileUrl(k.files[f.id]) : ""; const v = read(k, f.id); return f.id === "interest" ? (v === "yes" ? "Interested" : v === "no" ? "Not interested" : "") : f.type === "yesno" ? say(f, v) : f.type === "number" && v !== "" && String(Number(v)) === v ? Number(v) : v; },
  })), { title: "Added by", value: (k) => k.added_by }, { title: "Guest number", value: (k) => (k.guest_id && !k.guest_removed ? num(k.guest_number!) : "") }], [columns]);
  const done = (k: Call) => { put(k); setAdding(null); reload(); toast(`${k.name} is on the guest list`); };

  return (
    <>
      <div className="ev-head">
        <div><h1>Call list <em>{calls?.length ?? ""}</em></h1><p>People to call before the event.</p></div>
        <div className="row">{admin && ev.status !== "cancelled" && <Link className="btn btn-md btn-soft" to={`/admin/e/${ev.id}/edit#call-fields`}><SlidersHorizontal size={16} /> Edit fields</Link>}
          {admin && <Export name={`${ev.title} call list`} sheet="Call list" columns={sheet} disabled={!calls?.length}
            load={async () => { await Promise.allSettled(queue.current.values()); return api<Call[]>("GET", `/events/${ev.id}/calls`); }} />}
          <button className="btn btn-md btn-soft" disabled={!calls} onClick={() => setImporting(true)}><Upload size={16} /> Import people</button>
          {/* On a computer the empty row at the top of the list is always there. On a phone this opens it. */}
          <button className="btn btn-md btn-primary ev-addphone" onClick={() => setOpen((n) => n + 1)}><UserPlus size={17} /> Add person</button></div>
      </div>
      <ErrorBox text={error} />
      {!calls ? !error && <p className="muted">Loading…</p> : (
        <>
          {!calls.length && <p className="ev-first">Nobody to call yet. Type the first person into the row below, or <button className="linklike" onClick={() => setImporting(true)}>import a list</button>.</p>}
          <div className="ev-sheet">
          {calls.length > 0 && <div className="ev-sheet__bar"><div className="ev-tabs">{tabs.map(([t, label]) => <button key={t} className={tab === t ? "is-on" : ""} onClick={() => setTab(t)}>{label} <em>{calls.filter((k) => inTab(k, t)).length}</em></button>)}</div>
          <label className="ev-search"><Search size={18} /><input type="search" placeholder="Search the list" aria-label="Search the call list" value={find} onChange={(e) => setFind(e.target.value)} /></label></div>}
          <div className="ev-grid"><table>
            <thead><tr>{columns.map((f) => <th key={f.id} className={f.id === "name" ? "is-name" : ""} title={f.label}>{f.label}</th>)}<th>Added by</th><th className="is-act">Guest list</th><th className="is-del" aria-label="Remove" /></tr></thead>
            <tbody>
              <NewRow columns={columns} calls={calls} open={open} onAdd={add} onClose={() => setOpen(0)} />
              {list.slice(0, rows).map((k) => <CallRow key={k.id} k={k} columns={columns} act={act} base={`${base}/e/${ev.id}`} closed={ev.status === "cancelled"} found={k.id === wanted} />)}
            </tbody>
          </table></div>
          {calls.length > 0 && !list.length && <p className="ev-sheet__none">{find ? "Nobody matches your search." : "Nobody here yet."}</p>}
          {list.length > 0 && <div className="ev-sheet__foot"><span>Showing {Math.min(rows, list.length)} of {list.length} {list.length > rows && <button className="linklike" onClick={() => setShown(rows + 200)}>Show more</button>}</span><span role="status">{saving > 0 ? "Saving…" : "Click a cell to edit. Changes save automatically."}</span></div>}
          </div>
        </>
      )}
      {importing && calls && <Import ev={ev} fields={fields} calls={calls} admin={admin} onClose={() => setImporting(false)} onDone={(n) => { setImporting(false); setTab("all"); setFind(""); load(); reload(); toast(n === 1 ? "1 person imported" : `${n} people imported`); }} />}
      {target && <ToGuests k={target} ev={ev} onClose={() => setAdding(null)} onDone={done} onStale={() => { setAdding(null); load(); reload(); }} />}
    </>
  );
}
const NEEDED = ["name", "phone"];
/** The sheet's columns can become any field this event's call list has. */
function Import({ ev, fields, calls, admin, onClose, onDone }: { ev: Ev; fields: CallField[]; calls: Call[]; admin: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const targets = useMemo<Target[]>(() => [{ id: "name", label: "Name", kind: "name" }, { id: "phone", label: "Contact number", kind: "phone" },
    ...fields.filter((f) => !isFile(f)).map((f): Target => ({ id: f.id, label: f.label, options: f.options, max: f.id === "last_call" ? today() : undefined, kind: (f.id === "interest" ? f.id : f.type) as Target["kind"] }))], [fields]);
  const taken = useMemo(() => new Set(calls.flatMap((k) => sameAs(k, false))), [calls]);
  const written = fields.filter((f) => !isFile(f)); // files can't be in a sheet
  const kinds: Partial<Record<CallField["type"], string>> = { phone: "0777654321", email: "nimal@example.com", link: "https://example.com", time: "14:30", date: today() };
  const sample: Record<string, string> = { email: "nimal@example.com", interest: "Interested", last_call: today(), in_group: "No" };
  return (
    <ImportSheet title="Import people to call" sub="Use any Excel (.xlsx) or CSV file. The columns can have any title and any order. Only a name and a contact number are needed." noun={["person", "people"]}
      targets={targets} needed={NEEDED} taken={taken} max={2000} onClose={onClose}
      other={[has(fields, "remark") && "A column that doesn't fit anywhere can go into Remark. Its title is kept.", admin && "To give it a place of its own, add it with Edit fields first."].filter(Boolean).join(" ")}
      example={{ file: "call list example.csv", rows: [["Name", "Contact number", ...written.map((f) => f.label)], ["Nimal Perera", "0771234567", ...written.map((f) => sample[f.id] ?? kinds[f.type] ?? (f.type === "select" ? f.options![0] : ""))]] }}
      onSave={async (rows) => {
        const calls = rows.map(({ line, values }) => {
          const { in_group, ...v } = values;
          const mine = Object.entries(v).filter(([id]) => id.startsWith("f_"));
          return { ...Object.fromEntries(Object.entries(v).filter(([id]) => !id.startsWith("f_"))), in_group: in_group === "yes", extra: Object.fromEntries(mine), line };
        });
        onDone((await api<{ added: number }>("POST", `/events/${ev.id}/calls/import`, { calls })).added);
      }} />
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
        <button className="btn btn-md btn-soft" onClick={onClose}>Cancel</button>
        {twin && <button className={`btn btn-md ${twin.taken ? "btn-primary" : "btn-soft"}`} disabled={busy} onClick={() => add({ anyway: true })}>Add as a new guest</button>}
        {!twin?.taken && <button className="btn btn-md btn-primary" disabled={busy} onClick={() => add(twin ? { link: twin.id } : {})}>{busy ? "Saving…" : twin ? "Same person, connect" : full ? "Add anyway" : "Add to guests"}</button>}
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
      {fields.length > 0 && <dl className="ev-dl">{fields.map((f) => <Fragment key={f.id}><dt>{f.label}</dt><dd className="ev-pre">{isFile(f) ? (call.files[f.id] ? <a href={fileUrl(call.files[f.id])} target="_blank" rel="noreferrer">{call.files[f.id].name}</a> : "Not added") : answer(f)}</dd></Fragment>)}</dl>}
    </section>
  );
}
