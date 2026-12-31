import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, CircleCheck, ExternalLink, FileText, ImageIcon, Paperclip, Phone, Plus, Trash2, Undo2, UserCheck, UserPlus, Wallet, X } from "lucide-react";
import { isBuiltIn, isFile, type CallField } from "../../server/callfields";
import { ACCEPT, readyFile, type Ready } from "../lib/upload";
import { dayOf, due, fileUrl, lkr, num, type Call } from "./api";
import { Money } from "./Pay";

export const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "").slice(-9);
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" }); // 2027-01-16
const NAME: CallField = { id: "name", label: "Name", type: "text", on: true };
const PHONE: CallField = { id: "phone", label: "Contact number", type: "phone", on: true };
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
  if (f.type === "time") return <><span className={`ev-date ${value ? "" : "is-empty"}`} aria-hidden="true">{value || "Add time"}</span><input type="time" {...p}
    onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* older browsers: they can still type it */ } }} /></>;
  if (f.type === "number") return <input type="number" step="any" inputMode="decimal" {...p} />;
  if (f.type === "long") return <textarea ref={area} rows={1} maxLength={2000} {...p} />;
  // Names and short texts wrap instead of being cut off, but stay one line of text.
  if (f.type === "text") return <textarea ref={area} rows={1} maxLength={f.id === "name" ? 120 : 2000} {...p} onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))} />;
  return <input type={f.type === "phone" ? "tel" : f.type === "link" ? "url" : "text"} inputMode={f.type === "email" ? "email" : undefined} autoComplete="off" autoCapitalize={f.type === "phone" ? undefined : "none"} maxLength={f.type === "phone" ? 25 : f.type === "link" ? 2000 : 200} {...p} />;
};
/** Enter goes to the same column one row down, as in Excel. */
const down = (el: HTMLElement) => {
  const td = el.closest("td")!;
  const next = td.parentElement!.nextElementSibling as HTMLTableRowElement | null;
  const to = next?.cells[td.cellIndex]?.querySelector<HTMLElement>("input, textarea, select");
  if (to) to.focus(); else el.blur();
};
const kind = (f: CallField) => `is-${own(f.id) ? f.id : isFile(f) ? "file" : f.type}`;

/** An upload field: a button to choose a file, or the file with a way to take it off. A file can also be dropped on it. */
function FileBox({ f, who, file, busy, problem, onPick, onRemove }: { f: CallField; who: string; file?: { name: string; url?: string; type?: string }; busy: boolean; problem: string | null; onPick: (r: Ready) => void; onRemove: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  async function pick(x?: File) {
    if (!x || busy) return;
    setWrong(null);
    try { onPick(await readyFile(x, f.type)); } catch (e) { setWrong((e as Error).message); }
  }
  const say = wrong ?? problem;
  const Icon = /pdf/.test(file?.type ?? "") || /\.pdf$/i.test(file?.name ?? "") ? FileText : ImageIcon;
  return (
    <span className="ev-cell" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!file) pick(e.dataTransfer.files[0]); }}>
      <span className="ev-file">
        {busy ? <span className="muted">Uploading…</span> : file ? <>
          {file.url ? <a href={file.url} target="_blank" rel="noreferrer" title={file.name}><Icon size={16} /><span>{file.name}</span></a> : <span className="ev-file__name" title={file.name}><Icon size={16} /><span>{file.name}</span></span>}
          <button type="button" onClick={onRemove} aria-label={`Remove ${f.label} of ${who}`} title="Remove file"><X size={15} /></button>
        </> : <button type="button" className="ev-file__add" aria-label={`${f.label}, ${who}`} onClick={() => input.current!.click()}><Paperclip size={15} /> {f.type === "image" ? "Add image" : f.type === "pdf" ? "Add PDF" : "Add file"}</button>}
      </span>
      <input ref={input} hidden type="file" accept={ACCEPT[f.type]} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {say && <small className="ev-bad" role="alert">{say}</small>}
    </span>
  );
}
function FileCell({ k, f, act }: { k: Call; f: CallField; act: Act }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const file = k.files[f.id];
  async function go(work: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try { await work(); } catch (e) { setProblem((e as Error).message); }
    setBusy(false);
  }
  return (
    <td data-l={f.label} className={kind(f)}>
      <FileBox f={f} who={k.name} busy={busy} problem={problem} file={file && { ...file, url: fileUrl(file) }} onPick={(r) => go(() => act.upload(k.id, f.id, r))}
        onRemove={() => { if (confirm(`Remove ${file.name}? It can't be brought back.`)) go(() => act.unfile(k.id, f.id)); }} />
    </td>
  );
}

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
  const free = f.id !== "name" && (f.type === "text" || f.type === "long"); // nothing here can be half right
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
      {f.type === "phone" && value && <a className="ev-call" href={`tel:${value.replace(/[^+\d]/g, "")}`} aria-label={`Call ${k.name}`} title="Call"><Phone size={15} /></a>}
      {f.type === "link" && value && <a className="ev-call" href={value} target="_blank" rel="noreferrer" aria-label={`Open ${f.label} of ${k.name}`} title="Open the link"><ExternalLink size={15} /></a>}
      {f.id === "last_call" && draft !== today() && <button type="button" className={`ev-now ${draft ? "is-icon" : ""}`} aria-label="Last call today" title="Called today" onClick={() => { setDraft(today()); commit(today()); }}>{draft ? <CalendarCheck size={16} /> : "Today"}</button>}
      {problem && <small className="ev-bad" role="alert">{problem}</small>}
    </span></td>
  );
}

export type Act = { save: (id: string, c: object) => Promise<Call>; upload: (id: string, field: string, file: Ready) => Promise<Call>; unfile: (id: string, field: string) => Promise<Call>; toGuests: (k: Call) => void; pay: (k: Call) => void; remove: (k: Call) => void };
/** What they have paid, straight from the guest list. Pressing it records a payment. */
function PayCell({ k, act, base, closed, price }: { k: Call; act: Act; base: string; closed: boolean; price: number }) {
  const g = k.guest_id ? { price: k.price!, paid: k.paid } : null;
  const what = !g ? <span className="ev-paycell__add"><Wallet size={15} /> Add payment</span> : k.guest_removed ? <span>{k.paid > 0 ? `${lkr(k.paid)} paid` : "Nothing paid"}</span> : <Money g={g} />;
  const label = `Payment, ${k.name}`;
  return (
    <td data-l="Payment" className="is-pay">
      {!g && !price ? <span className="ev-paycell">Free</span>
        : g && (k.guest_removed || closed || !due(g)) ? <Link className="ev-paycell" to={`${base}/guests?g=${k.guest_id}`} title="Open in the guest list">{what}</Link>
        : <button type="button" className="ev-paycell" disabled={closed} aria-label={g ? undefined : label} title="Record a payment" onClick={() => act.pay(k)}>{what}</button>}
    </td>
  );
}
export const CallRow = memo(function CallRow({ k, columns, act, base, closed, found, price, paying }: { k: Call; columns: CallField[]; act: Act; base: string; closed: boolean; found: boolean; price: number; paying: boolean }) {
  const row = useRef<HTMLTableRowElement>(null);
  useEffect(() => { // opened from the guest list
    if (!found) return;
    row.current!.scrollIntoView({ block: "center" });
    row.current!.querySelector<HTMLElement>("textarea")!.focus({ preventScroll: true });
  }, [found]);
  return (
    <tr ref={row} className={found ? "is-found" : ""}>
      {columns.map((f) => <Fragment key={f.id}>{isFile(f) ? <FileCell k={k} f={f} act={act} /> : <Cell k={k} f={f} save={act.save} />}
        {paying && f.id === "phone" && <PayCell k={k} act={act} base={base} closed={closed} price={price} />}</Fragment>)}
      <td data-l="Added by" className="is-by">{k.added_by}</td>
      <td data-l="Guest list" className="is-act">{k.guest_id && !k.guest_removed ? <Link className="ev-onlist" to={`${base}/guests?g=${k.guest_id}`} title="Open in the guest list"><CircleCheck size={17} /> Guest No. {num(k.guest_number!)}</Link>
        : <span className="ev-guestact">{k.guest_id && <Link className="ev-onlist is-off" to={`${base}/guests?g=${k.guest_id}`} title="Open in the guest list">Removed guest</Link>}
          <button className="btn btn-sm btn-quiet" disabled={closed} title={k.twin ? `${k.twin.name} on the guest list has the same contact` : undefined} onClick={() => act.toGuests(k)}>
            {k.twin ? <><UserCheck size={16} /> Same guest?</> : k.guest_id ? <><Undo2 size={16} /> Put back</> : <><UserPlus size={16} /> Add to guests</>}</button></span>}</td>
      <td className="is-del"><button className="icon-btn icon-btn-sm" onClick={() => act.remove(k)} aria-label={`Remove ${k.name} from the call list`} title="Remove"><Trash2 size={16} /></button></td>
    </tr>
  );
});

/** The empty row at the top. Enter or Save person saves it, and so does moving on to something else once it has a name and a number. */
export function NewRow({ columns, calls, open, paying, onAdd, onClose }: { columns: CallField[]; calls: Call[]; open: number; paying: boolean; onAdd: (body: object, files: Record<string, Ready>) => Promise<unknown>; onClose: () => void }) {
  const blank = () => Object.fromEntries(columns.map((f) => [f.id, f.id === "in_group" ? "no" : ""]));
  const [v, setV] = useState<Record<string, string>>(blank);
  const [files, setFiles] = useState<Record<string, Ready>>({}); // sent once the person is saved
  const [round, setRound] = useState(0); // a fresh row also forgets what was wrong with a file
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ id?: string; text: string } | null>(null);
  const row = useRef<HTMLTableRowElement>(null);
  const focus = (id: string) => row.current?.querySelector<HTMLElement>(`[data-f="${id}"] :is(input, textarea, select)`)?.focus();
  useEffect(() => { if (open) { row.current!.scrollIntoView({ block: "center" }); focus("name"); } }, [open]);
  const typed = columns.some((f) => f.id !== "in_group" && v[f.id]?.trim()) || Object.keys(files).length > 0;
  const twin = calls.find((x) => (digits(v.phone).length === 9 && digits(x.phone) === digits(v.phone)) || (v.email && x.email === v.email.trim().toLowerCase()));
  async function add(next: boolean) {
    if (busy) return;
    const empty = !v.name.trim() ? NAME : !v.phone.trim() ? PHONE : null;
    if (empty) { setError({ id: empty.id, text: `Enter their ${empty.label.toLowerCase()}.` }); focus(empty.id); return; }
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = {}, extra: Record<string, string> = {};
    for (const f of columns) if (own(f.id)) Object.assign(body, change(f.id, (v[f.id] ?? "").trim())); else if (!isFile(f)) extra[f.id] = v[f.id] ?? "";
    try { await onAdd({ ...body, extra }, files); setV(blank()); setFiles({}); setRound((n) => n + 1); if (next) focus("name"); } catch (e) { setError({ text: (e as Error).message }); }
    setBusy(false);
  }
  function leave(e: FocusEvent<HTMLTableRowElement>) {
    const to = e.relatedTarget as Node | null;
    if (to && !e.currentTarget.contains(to) && v.name.trim() && v.phone.trim()) add(false);
  }
  return (
    <>
      <tr ref={row} className={`ev-newrow ${open || typed ? "is-open" : ""}`} onBlur={leave} aria-label="New person">
        {columns.map((f) => <Fragment key={f.id}>{isFile(f) ? <td key={`${f.id}${round}`} data-l={f.label} data-f={f.id} className={kind(f)}><FileBox f={f} who="new person" busy={busy && Boolean(files[f.id])} problem={null} file={files[f.id]} onPick={(r) => setFiles((o) => ({ ...o, [f.id]: r }))} onRemove={() => setFiles(({ [f.id]: _, ...o }) => o)} /></td> : (
          <td data-l={f.label} data-f={f.id} className={kind(f)}><span className="ev-cell">{f.id === "name" && <Plus className="ev-plus" size={17} />}
            <Field f={f} who="new person" value={v[f.id] ?? ""} bad={error?.id === f.id} hint={f.id === "name" ? "Add a person" : f.id === "phone" ? "07X XXX XXXX" : undefined}
              onChange={(x) => { setV((o) => ({ ...o, [f.id]: x })); setError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && e.currentTarget.tagName !== "SELECT" && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing) { e.preventDefault(); add(true); } }} />
            {f.id === "last_call" && v.last_call !== today() && <button type="button" className="ev-now" onClick={() => setV((o) => ({ ...o, last_call: today() }))}>Today</button>}
          </span></td>)}{paying && f.id === "phone" && <td className="is-by" />}</Fragment>)}
        <td className="is-by" />
        <td className="is-act"><button className="btn btn-sm btn-primary" disabled={busy} onClick={() => add(true)}>{busy ? "Saving…" : "Save person"}</button></td>
        <td className="is-del">{(typed || open > 0) && <button className="icon-btn icon-btn-sm" onClick={() => { setV(blank()); setFiles({}); setRound((n) => n + 1); setError(null); onClose(); }} aria-label="Clear the new row" title="Clear"><X size={16} /></button>}</td>
      </tr>
      {(error || twin) && <tr className="ev-rowsay"><td colSpan={columns.length + (paying ? 4 : 3)}><span role="alert" className={error ? "ev-bad" : ""}>{error?.text ?? `${twin!.name} is already on the call list with the same contact.`}</span></td></tr>}
    </>
  );
}
