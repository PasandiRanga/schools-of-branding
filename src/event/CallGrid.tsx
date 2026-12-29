import { memo, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, CircleCheck, Phone, Plus, Trash2, UserPlus, X } from "lucide-react";
import { isBuiltIn, type CallField } from "../../server/callfields";
import { dayOf, num, type Call } from "./api";

export const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "").slice(-9);
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" }); // 2027-01-16
const NAME: CallField = { id: "name", label: "Name", type: "text", on: true };
const PHONE: CallField = { id: "phone", label: "Contact number", type: "text", on: true };
export const columnsOf = (fields: CallField[]) => [NAME, PHONE, ...fields];

const own = (id: string) => id === "name" || id === "phone" || isBuiltIn(id);
export const read = (k: Call, id: string): string => (id === "in_group" ? (k.in_group ? "yes" : "no") : String((own(id) ? k[id as "name"] : k.extra[id]) ?? ""));
/** The change to send for one column. */
const change = (id: string, v: string) => (id === "in_group" ? { in_group: v === "yes" } : own(id) ? { [id]: v || null } : { extra: { [id]: v || null } });

type InputProps = { f: CallField; who: string; value: string; onChange: (v: string) => void; onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void; onBlur?: () => void; bad?: boolean; hint?: string };
const Field = ({ f, who, value, onChange, onKeyDown, onBlur, bad, hint }: InputProps) => {
  const area = useRef<HTMLTextAreaElement>(null);
  // Long text grows with what is written, up to a few lines.
  useLayoutEffect(() => {
    const a = area.current;
    if (!a || CSS.supports("field-sizing", "content")) return;
    a.style.height = "auto";
    a.style.height = `${a.scrollHeight}px`;
  }, [value]);
  const p = { value, onKeyDown, onBlur, placeholder: hint, className: `${bad ? "is-bad" : ""} ${value ? "" : "is-empty"}`, "data-v": f.id === "interest" ? value : undefined, "aria-label": `${f.label}, ${who}`, "aria-invalid": bad || undefined, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  if (f.id === "interest") return <select {...p}><option value="">Not set</option><option value="yes">Interested</option><option value="no">Not interested</option></select>;
  if (f.id === "in_group") return <select {...p}><option value="no">No</option><option value="yes">Yes</option></select>;
  if (f.type === "yesno") return <select {...p}><option value="">Not set</option><option value="yes">Yes</option><option value="no">No</option></select>;
  if (f.type === "select") return <select {...p}><option value="">Not set</option>{f.options!.map((o) => <option key={o}>{o}</option>)}{value && !f.options!.includes(value) && <option>{value}</option>}</select>;
  // The day is written out (29 Dec 2026) until the cell is opened, and an empty one stays quiet.
  if (f.type === "date") return <><span className={`ev-date ${value ? "" : "is-empty"}`} aria-hidden="true">{value ? dayOf(value) : "Add date"}</span><input type="date" max={f.id === "last_call" ? today() : "9999-12-31"} {...p}
    onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* older browsers: they can still type it */ } }} /></>;
  if (f.type === "number") return <input type="number" step="any" inputMode="decimal" {...p} />;
  if (f.type === "long") return <textarea ref={area} rows={1} maxLength={2000} {...p} />;
  // Names and short texts wrap instead of being cut off, but stay one line of text.
  if (f.id !== "phone" && f.id !== "email") return <textarea ref={area} rows={1} maxLength={f.id === "name" ? 120 : 2000} {...p} onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))} />;
  return <input type={f.id === "phone" ? "tel" : "text"} inputMode={f.id === "email" ? "email" : undefined} autoComplete="off" autoCapitalize={f.id === "email" ? "none" : undefined} maxLength={f.id === "phone" ? 25 : 200} {...p} />;
};
/** Enter goes to the same column one row down, as in Excel. */
const down = (el: HTMLElement) => {
  const td = el.closest("td")!;
  const next = td.parentElement!.nextElementSibling as HTMLTableRowElement | null;
  const to = next?.cells[td.cellIndex]?.querySelector<HTMLElement>("input, textarea, select");
  if (to) to.focus(); else el.blur();
};
const kind = (f: CallField) => `is-${own(f.id) ? f.id : f.type}`;

/** One answer. It saves when the person leaves it or presses Enter (longer text also when they stop typing for a moment), and Escape puts back what was there. */
function Cell({ k, f, save }: { k: Call; f: CallField; save: Act["save"] }) {
  const value = read(k, f.id);
  const [draft, setDraft] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const was = useRef(value);
  const sent = useRef(value);
  const here = () => Boolean(box.current?.contains(document.activeElement)); // still typing, so the text isn't touched
  useEffect(() => { // someone else's change, or the saved version of this one
    setDraft((d) => (d === was.current || !here() ? value : d));
    was.current = sent.current = value;
  }, [value]);
  async function commit(v: string) {
    if (v.trim() === sent.current) { if (v !== sent.current && !here()) setDraft(sent.current); setProblem(null); return; }
    sent.current = v.trim();
    try {
      const fresh = read(await save(k.id, change(f.id, v.trim())), f.id);
      setProblem(null);
      setDraft((d) => (d === v && !here() ? fresh : d));
    } catch (e) { sent.current = was.current; setProblem((e as Error).message); } // what they typed stays, so it can be corrected
  }
  const latest = useRef(() => {});
  latest.current = () => { if (draft !== value && draft.trim() !== sent.current) commit(draft); };
  useEffect(() => () => latest.current(), []); // the page was left with the cell still open
  const free = f.id !== "name" && f.id !== "phone" && f.id !== "email" && (f.type === "text" || f.type === "long"); // nothing here can be half right
  useEffect(() => {
    if (!free) return;
    const t = setTimeout(() => latest.current(), 1200);
    return () => clearTimeout(t);
  }, [draft, free]);
  const now = f.type === "select" || f.type === "yesno";
  return (
    <td data-l={f.label} className={kind(f)}><span className="ev-cell" ref={box} title={problem ?? undefined}>
      <Field f={f} who={k.name} value={draft} bad={Boolean(problem)} onBlur={() => commit(draft)}
        onChange={(v) => { setDraft(v); if (now || (f.type === "date" && v > "2000")) commit(v); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setDraft(was.current); setProblem(null); }
          else if (e.key === "Enter" && !now && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing) { e.preventDefault(); down(e.currentTarget); }
        }} />
      {f.id === "phone" && k.phone && <a className="ev-call" href={`tel:${k.phone.replace(/[^+\d]/g, "")}`} aria-label={`Call ${k.name}`} title="Call"><Phone size={15} /></a>}
      {f.id === "last_call" && draft !== today() && <button type="button" className={`ev-now ${draft ? "is-icon" : ""}`} aria-label="Last call today" title="Called today" onClick={() => { setDraft(today()); commit(today()); }}>{draft ? <CalendarCheck size={16} /> : "Today"}</button>}
      {problem && <small className="ev-bad" role="alert">{problem}</small>}
    </span></td>
  );
}

export type Act = { save: (id: string, c: object) => Promise<Call>; toGuests: (k: Call) => void; remove: (k: Call) => void };
export const CallRow = memo(function CallRow({ k, columns, act, base, closed, found }: { k: Call; columns: CallField[]; act: Act; base: string; closed: boolean; found: boolean }) {
  const row = useRef<HTMLTableRowElement>(null);
  useEffect(() => { // opened from the guest list
    if (!found) return;
    row.current!.scrollIntoView({ block: "center" });
    row.current!.querySelector<HTMLElement>("textarea")!.focus({ preventScroll: true });
  }, [found]);
  return (
    <tr ref={row} className={found ? "is-found" : ""}>
      {columns.map((f) => <Cell key={f.id} k={k} f={f} save={act.save} />)}
      <td data-l="Added by" className="is-by">{k.added_by}</td>
      <td data-l="Guest list" className="is-act">{k.guest_id ? <Link className={`ev-onlist ${k.guest_removed ? "is-off" : ""}`} to={`${base}/guests?g=${k.guest_id}`} title="Open in the guest list">{k.guest_removed ? "Removed guest" : <><CircleCheck size={17} /> Guest No. {num(k.guest_number!)}</>}</Link>
        : <button className="btn btn-sm btn-quiet" disabled={closed} onClick={() => act.toGuests(k)}><UserPlus size={16} /> Add to guests</button>}</td>
      <td className="is-del"><button className="icon-btn icon-btn-sm" onClick={() => act.remove(k)} aria-label={`Remove ${k.name} from the call list`} title="Remove"><Trash2 size={16} /></button></td>
    </tr>
  );
});

/** The empty row at the top. Enter or Save person saves it, and so does moving on to something else once it has a name and a number. */
export function NewRow({ columns, calls, open, onAdd, onClose }: { columns: CallField[]; calls: Call[]; open: number; onAdd: (body: object) => Promise<Call>; onClose: () => void }) {
  const blank = () => Object.fromEntries(columns.map((f) => [f.id, f.id === "in_group" ? "no" : ""]));
  const [v, setV] = useState<Record<string, string>>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ id?: string; text: string } | null>(null);
  const row = useRef<HTMLTableRowElement>(null);
  const focus = (id: string) => row.current?.querySelector<HTMLElement>(`[data-f="${id}"] :is(input, textarea, select)`)?.focus();
  useEffect(() => { if (open) { row.current!.scrollIntoView({ block: "center" }); focus("name"); } }, [open]);
  const typed = columns.some((f) => f.id !== "in_group" && v[f.id]?.trim());
  const twin = calls.find((x) => (digits(v.phone).length === 9 && digits(x.phone) === digits(v.phone)) || (v.email && x.email === v.email.trim().toLowerCase()));
  async function add(next: boolean) {
    if (busy) return;
    const empty = !v.name.trim() ? NAME : !v.phone.trim() ? PHONE : null;
    if (empty) { setError({ id: empty.id, text: `Enter their ${empty.label.toLowerCase()}.` }); focus(empty.id); return; }
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = {}, extra: Record<string, string> = {};
    for (const f of columns) if (own(f.id)) Object.assign(body, change(f.id, (v[f.id] ?? "").trim())); else extra[f.id] = v[f.id] ?? "";
    try { await onAdd({ ...body, extra }); setV(blank()); if (next) focus("name"); } catch (e) { setError({ text: (e as Error).message }); }
    setBusy(false);
  }
  function leave(e: FocusEvent<HTMLTableRowElement>) {
    const to = e.relatedTarget as Node | null;
    if (to && !e.currentTarget.contains(to) && v.name.trim() && v.phone.trim()) add(false);
  }
  return (
    <>
      <tr ref={row} className={`ev-newrow ${open || typed ? "is-open" : ""}`} onBlur={leave} aria-label="New person">
        {columns.map((f) => (
          <td key={f.id} data-l={f.label} data-f={f.id} className={kind(f)}><span className="ev-cell">{f.id === "name" && <Plus className="ev-plus" size={17} />}
            <Field f={f} who="new person" value={v[f.id] ?? ""} bad={error?.id === f.id} hint={f.id === "name" ? "Add a person" : f.id === "phone" ? "07X XXX XXXX" : undefined}
              onChange={(x) => { setV((o) => ({ ...o, [f.id]: x })); setError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && e.currentTarget.tagName !== "SELECT" && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing) { e.preventDefault(); add(true); } }} />
            {f.id === "last_call" && v.last_call !== today() && <button type="button" className="ev-now" onClick={() => setV((o) => ({ ...o, last_call: today() }))}>Today</button>}
          </span></td>))}
        <td className="is-by" />
        <td className="is-act"><button className="btn btn-sm btn-primary" disabled={busy} onClick={() => add(true)}>{busy ? "Saving…" : "Save person"}</button></td>
        <td className="is-del">{(typed || open > 0) && <button className="icon-btn icon-btn-sm" onClick={() => { setV(blank()); setError(null); onClose(); }} aria-label="Clear the new row" title="Clear"><X size={16} /></button>}</td>
      </tr>
      {(error || twin) && <tr className="ev-rowsay"><td colSpan={columns.length + 3}><span role="alert" className={error ? "ev-bad" : ""}>{error?.text ?? `${twin!.name} is already on the call list with the same contact.`}</span></td></tr>}
    </>
  );
}
