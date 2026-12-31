import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Pencil, PhoneCall, Search, SlidersHorizontal, Upload, UserPlus } from "lucide-react";
import { fieldsOf, isFile, type CallField } from "../../server/callfields";
import type { Ready } from "../lib/upload";
import { api, ApiError, dayOf, due, fileUrl, lkr, num, payState, type Call, type Ev, type Guest, type Method, type Twin } from "./api";
import { ErrorBox, Modal, useBase, useSession, useToast } from "./ui";
import { useEvent, useEvents } from "./Shell";
import { CallRow, columnsOf, NewRow, read, today, type Act } from "./CallGrid";
import Export, { type Column } from "./Export";
import ImportSheet, { sameAs } from "./ImportSheet";
import type { Target } from "./importList";
import { toBase64 } from "./pass";
import { MethodField, PayModal, usePaid } from "./Pay";

const TABS = [["all", "All"], ["todo", "Not called yet"], ["yes", "Interested"], ["no", "Not interested"], ["guest", "On guest list"]] as const;
type Tab = (typeof TABS)[number][0];
const inTab = (k: Call, t: Tab) => t === "all" || (t === "todo" ? !k.last_call && !k.guest_id : t === "guest" ? Boolean(k.guest_id) && !k.guest_removed : k.interest === t);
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
  const [adding, setAdding] = useState<{ id: string; pay?: boolean } | null>(null); // `pay`: they start from a payment
  const [open, setOpen] = useState(params.get("add") ? 1 : 0); // counts up, so pressing Add person again goes back to the row
  const [kept, setKept] = useState<Set<string>>(new Set()); // just changed here: stays in view even if it no longer fits the tab
  const [importing, setImporting] = useState(false);
  const [unpaid, setUnpaid] = useState<string[]>([]); // imported with an amount, but already guests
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
  const target = calls?.find((k) => k.id === adding?.id);
  const paying = Boolean(ev.price) || (calls ?? []).some((k) => k.price); // a free event has no Payment column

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
    toGuests: async (k) => { await queue.current.get(k.id)?.catch(() => {}); setAdding({ id: k.id }); },
    pay: async (k) => { await queue.current.get(k.id)?.catch(() => {}); setAdding({ id: k.id, pay: true }); },
    remove: async (k) => {
      if (!confirm(`Remove ${k.name} from the call list?${k.guest_id ? " Their answers here are deleted. They stay on the guest list with their payments and files." : " Their remark and files are deleted too."}`)) return;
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
  })), ...(paying ? [{ title: "Payment", value: (k: Call) => (k.guest_id ? payState({ price: k.price!, paid: k.paid })[0] : "") }, { title: "Paid (LKR)", value: (k: Call) => (k.guest_id ? k.paid : "") }, { title: "Balance (LKR)", value: (k: Call) => (k.guest_id && !k.guest_removed ? due({ price: k.price!, paid: k.paid }) : "") }] : []), { title: "Added by", value: (k) => k.added_by }, { title: "Guest number", value: (k) => (k.guest_id && !k.guest_removed ? num(k.guest_number!) : "") }], [columns, paying]);
  const done = (k: Call, still: boolean) => {
    const back = calls?.find((x) => x.id === k.id)?.guest_id === k.guest_id;
    put(k);
    reload();
    const owes = still && due({ price: k.price!, paid: k.paid }) > 0; // connected to a guest, who may have paid before
    setAdding(owes ? { id: k.id, pay: true } : null);
    toast(owes ? "Connected. Now record the payment." : still ? `${k.name} had already paid in full` : `${k.name} is ${back ? "back " : ""}on the guest list`);
  };
  const stale = (why?: string) => { if (why) toast(why, true); setAdding(null); load(); reload(); };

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
      {unpaid.length > 0 && <div className="alert alert-warn ev-send"><span>{unpaid.slice(0, 8).join(", ")}{unpaid.length > 8 ? ` and ${unpaid.length - 8} more` : ""} {unpaid.length === 1 ? "was" : "were"} already on the guest list, so the amount in the sheet wasn't recorded again. Check the Payment column.</span><button className="btn btn-sm btn-soft" onClick={() => setUnpaid([])}>Close</button></div>}
      {!calls ? !error && <p className="muted">Loading…</p> : (
        <>
          {!calls.length && <p className="ev-first">Nobody to call yet. Type the first person into the row below, or <button className="linklike" onClick={() => setImporting(true)}>import a list</button>.</p>}
          <div className="ev-sheet">
          {calls.length > 0 && <div className="ev-sheet__bar"><div className="ev-tabs">{tabs.map(([t, label]) => <button key={t} className={tab === t ? "is-on" : ""} onClick={() => setTab(t)}>{label} <em>{calls.filter((k) => inTab(k, t)).length}</em></button>)}</div>
          <label className="ev-search"><Search size={18} /><input type="search" placeholder="Search the list" aria-label="Search the call list" value={find} onChange={(e) => setFind(e.target.value)} /></label></div>}
          <div className="ev-grid"><table>
            <thead><tr>{columns.map((f) => <Fragment key={f.id}><th className={f.id === "name" ? "is-name" : ""} title={f.label}>{f.label}</th>{paying && f.id === "phone" && <th>Payment</th>}</Fragment>)}<th>Added by</th><th className="is-act">Guest list</th><th className="is-del" aria-label="Remove" /></tr></thead>
            <tbody>
              <NewRow columns={columns} calls={calls} open={open} paying={paying} onAdd={add} onClose={() => setOpen(0)} />
              {list.slice(0, rows).map((k) => <CallRow key={k.id} k={k} columns={columns} act={act} base={`${base}/e/${ev.id}`} closed={ev.status === "cancelled"} found={k.id === wanted} price={ev.price ?? 0} paying={paying} />)}
            </tbody>
          </table></div>
          {calls.length > 0 && !list.length && <p className="ev-sheet__none">{find ? "Nobody matches your search." : "Nobody here yet."}</p>}
          {list.length > 0 && <div className="ev-sheet__foot"><span>Showing {Math.min(rows, list.length)} of {list.length} {list.length > rows && <button className="linklike" onClick={() => setShown(rows + 200)}>Show more</button>}</span><span role="status">{saving > 0 ? "Saving…" : "Click a cell to edit. Changes save automatically."}</span></div>}
          </div>
        </>
      )}
      {importing && calls && <Import ev={ev} fields={fields} calls={calls} admin={admin} onClose={() => setImporting(false)} onDone={(n, guests, already) => { setImporting(false); setUnpaid(already); setTab("all"); setFind(""); load(); reload(); toast(`${n === 1 ? "1 person" : `${n} people`} imported${guests ? `, ${guests} added to the guest list with a payment` : ""}`); }} />}
      {target && (target.guest_id && adding!.pay
        ? <PayModal key={`${target.id}${target.paid}`} k={target} onClose={() => setAdding(null)} onStale={stale} onDone={(g) => { setCalls((l) => l?.map((x) => (x.id === target.id ? { ...x, price: g.price, paid: g.paid } : x)) ?? null); setAdding(null); toast("Payment recorded"); }} />
        : <ToGuests k={target} ev={ev} must={Boolean(adding!.pay)} onClose={() => setAdding(null)} onDone={done} onStale={() => stale()} />)}
    </>
  );
}
const NEEDED = ["name", "phone"];
/** The sheet's columns can become any field this event's call list has. */
function Import({ ev, fields, calls, admin, onClose, onDone }: { ev: Ev; fields: CallField[]; calls: Call[]; admin: boolean; onClose: () => void; onDone: (n: number, guests: number, unpaid: string[]) => void }) {
  const [method, setMethod] = useState<Method>("bank_transfer");
  const price = ev.price ?? 0;
  const targets = useMemo<Target[]>(() => [{ id: "name", label: "Name", kind: "name" }, { id: "phone", label: "Contact number", kind: "phone" },
    ...(price ? [{ id: "paid", label: "Amount paid", kind: "money" } as Target] : []),
    ...fields.filter((f) => !isFile(f)).map((f): Target => ({ id: f.id, label: f.label, options: f.options, max: f.id === "last_call" ? today() : undefined, kind: (f.id === "interest" ? f.id : f.type) as Target["kind"] }))], [fields, price]);
  const check = useCallback((v: Record<string, string>) => (Number(v.paid || 0) > price ? `paid ${lkr(Number(v.paid))}, which is more than the price (${lkr(price)})` : null), [price]);
  const taken = useMemo(() => new Set(calls.flatMap((k) => sameAs(k, false))), [calls]);
  const written = fields.filter((f) => !isFile(f)); // files can't be in a sheet
  const kinds: Partial<Record<CallField["type"], string>> = { phone: "0777654321", email: "nimal@example.com", link: "https://example.com", time: "14:30", date: today() };
  const sample: Record<string, string> = { email: "nimal@example.com", interest: "Interested", last_call: today(), in_group: "No" };
  return (
    <ImportSheet title="Import people to call" sub="Use any Excel (.xlsx) or CSV file. The columns can have any title and any order. Only a name and a contact number are needed." noun={["person", "people"]}
      targets={targets} needed={NEEDED} check={check} taken={taken} max={2000} onClose={onClose}
      other={[has(fields, "remark") && "A column that doesn't fit anywhere can go into Remark. Its title is kept.", admin && "To give it a place of its own, add it with Edit fields first."].filter(Boolean).join(" ")}
      example={{ file: "call list example.csv", rows: [["Name", "Contact number", ...(price ? ["Amount paid"] : []), ...written.map((f) => f.label)], ["Nimal Perera", "0771234567", ...(price ? [String(price)] : []), ...written.map((f) => sample[f.id] ?? kinds[f.type] ?? (f.type === "select" ? f.options![0] : ""))]] }}
      extra={(rows) => { const n = rows.filter((r) => Number(r.values.paid) > 0).length; return n > 0 && <><p>{n === 1 ? "1 person has" : `${n} people have`} paid. Whoever isn't a guest yet is added to the guest list too, with their payment.</p><MethodField value={method} onChange={setMethod} /></>; }}
      onSave={async (rows, force) => {
        const calls = rows.map(({ line, values }) => {
          const { in_group, ...v } = values;
          const mine = Object.entries(v).filter(([id]) => id.startsWith("f_"));
          return { ...Object.fromEntries(Object.entries(v).filter(([id]) => !id.startsWith("f_"))), in_group: in_group === "yes", extra: Object.fromEntries(mine), method: Number(v.paid) > 0 ? method : undefined, line };
        });
        const r = await api<{ added: number; guests: number; unpaid: string[] }>("POST", `/events/${ev.id}/calls/import`, { calls, force });
        onDone(r.added, r.guests, r.unpaid);
      }} />
  );
}

/** Moves nobody: they stay on the call list and get a pass and a seat as well. A removed guest is put back with the pass and payments they had. */
function ToGuests({ k, ev, must, onClose, onDone, onStale }: { k: Call; ev: Ev; must: boolean; onClose: () => void; onDone: (k: Call, still: boolean) => void; onStale: () => void }) {
  const back = Boolean(k.guest_id);
  const [twin, setTwin] = useState<Twin | null>(k.twin ?? null);
  const [early] = useState(Boolean(k.twin)); // asked before the form was seen
  const [other, setOther] = useState(false); // they said it is someone else
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const { paid, method, box } = usePaid(ev.price ?? 0, { must });
  async function add(body: { link?: string; anyway?: boolean }) {
    setBusy(true);
    setError(null);
    try { onDone(await api<Call>("POST", `/calls/${k.id}/guest`, { anyway: other, ...body, force: full, ...(paid && !body.link && !back ? { paid, method } : {}) }), Boolean(body.link && (paid || must))); return; } catch (e) {
      const d = e instanceof ApiError ? e.data : {};
      if (d.twin) setTwin(d.twin as Twin);
      else if (d.full) { setFull(true); setError(`${(e as Error).message} Press the button again to go on anyway.`); }
      else if (e instanceof ApiError && e.status === 409) { toast(e.message, true); onStale(); return; }
      else setError((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <Modal title={twin ? "Already on the guest list?" : back ? `Put ${k.name} back on the guest list?` : must ? `Payment from ${k.name}` : `Add ${k.name} to the guest list?`} onClose={onClose}
      sub={twin ? undefined : back ? `They get a seat again, with the same register number and pass.${k.paid ? ` The ${lkr(k.paid)} they paid counts again.` : ""}` : `${must ? "This also adds them to the guest list. " : ""}They get a pass, a door code and a register number, and hold a seat. They stay on the call list too.`}>
      <form onSubmit={(e) => { e.preventDefault(); add(twin ? { link: twin.id } : {}); }}>
      {twin && <p><b>{twin.name}</b> (No. {num(twin.number)}) has the same contact. {twin.taken ? "That guest is connected to someone else on the call list." : "If it's the same person, connect them instead of adding them twice."}</p>}
      {k.interest === "no" && has(fieldsOf(ev).filter((f) => f.on), "interest") && !twin && <div className="alert alert-warn">They are marked as not interested.</div>}
      {!twin && !back && box}
      <ErrorBox text={error} />
      <div className="ev-foot">
        <button type="button" className="btn btn-md btn-soft" onClick={onClose}>Cancel</button>
        {twin && <button type="button" className={`btn btn-md ${twin.taken ? "btn-primary" : "btn-soft"}`} disabled={busy} onClick={() => { setOther(true); if (early) setTwin(null); else add({ anyway: true }); }}>{back ? "Someone else, put them back" : "Add as a new guest"}</button>}
        {!twin?.taken && <button className="btn btn-md btn-primary" disabled={busy || (must && !paid && !twin && !back)}>{busy ? "Saving…" : twin ? "Same person, connect" : full ? (back ? "Put back anyway" : "Add anyway") : back ? "Put back" : must ? "Add and record payment" : "Add to guests"}</button>}
      </div>
      </form>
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
