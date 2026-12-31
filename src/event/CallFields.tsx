import { useState } from "react";
import { ArrowDown, ArrowUp, PhoneCall, Plus, X } from "lucide-react";
import { BUILT_IN, isBuiltIn, isFile, MAX_FIELDS, TYPE_GROUPS, TYPES, type CallField, type FieldType } from "../../server/callfields";

/** A field that looks like it is meant for payments. The call list already has a real column for them. */
const isMoney = (f: CallField) => !isFile(f) && /\b(paid|pay|payments?|balance|advance|deposit)\b/i.test(f.label);
const newId = () => `f_${Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => "abcdefghijklmnopqrstuvwxyz234567"[n % 32]).join("")}`;
const sameAsUsual = (list: CallField[]) => { const on = list.filter((f) => f.on); return on.length === BUILT_IN.length && on.every((f, i) => f.id === BUILT_IN[i].id); };

/** Lets an admin choose what the team notes about each person they call for this event. */
export default function CallFields({ value, saved, used, onChange }: { value: CallField[]; saved: CallField[]; used: Set<string> | null; onChange: (v: CallField[]) => void }) {
  const [fresh, setFresh] = useState(""); // the field just added, so its name can be typed straight away
  const on = value.filter((f) => f.on);
  const off = value.filter((f) => !f.on);
  const isSaved = (f: CallField) => saved.some((s) => s.id === f.id);
  const locked = (f: CallField) => isSaved(f) && (!used || used.has(f.id)); // people have answered it, so its type stays
  const change = (id: string, x: Partial<CallField>) => onChange(value.map((f) => (f.id === id ? { ...f, ...x } : f)));
  const move = (i: number, by: number) => { const l = [...on]; [l[i], l[i + by]] = [l[i + by], l[i]]; onChange([...l, ...off]); };
  // A field that was never saved has no answers, so it just goes.
  const remove = (f: CallField) => (isBuiltIn(f.id) || isSaved(f) ? change(f.id, { on: false }) : onChange(value.filter((x) => x.id !== f.id)));
  const back = (f: CallField) => onChange([...on, { ...f, on: true }, ...off.filter((x) => x.id !== f.id)]);
  const add = () => { const id = newId(); setFresh(id); onChange([...on, { id, label: "", type: "text", on: true }, ...off]); };

  return (
    <div className="ev-new__box ev-fields" id="call-fields">
      <div className="ev-new__line"><PhoneCall size={19} /><b>What the team notes on each call</b></div>
      <small className="muted">Name and contact number are always there, and so is Payment when the event has a price. Add, remove or reorder the rest for this event. A field's type can change until someone has filled it in.</small>
      <ul>
        {on.map((f, i) => (
          <li key={f.id}>
            <div className="ev-fields__what">
              {isBuiltIn(f.id) ? <span><b>{f.label}</b><small>{TYPES[f.type]}</small></span> : <>
                <input aria-label="Field name" placeholder="Field name, e.g. Company" maxLength={60} autoFocus={f.id === fresh} value={f.label} onChange={(e) => change(f.id, { label: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                {locked(f) ? <small className="ev-fields__type">{TYPES[f.type]}</small> : (
                  <select aria-label={`Type of ${f.label || "the new field"}`} value={f.type} onChange={(e) => change(f.id, { type: e.target.value as FieldType })}>
                    {TYPE_GROUPS.map(([group, list]) => <optgroup key={group} label={group}>{list.map((t) => <option key={t} value={t}>{TYPES[t]}</option>)}</optgroup>)}
                  </select>)}
                {f.type === "select" && <textarea rows={3} aria-label={`Choices for ${f.label || "the new field"}`} placeholder={"One choice per line\nMorning\nEvening"} value={(f.options ?? []).join("\n")} onChange={(e) => change(f.id, { options: e.target.value.split("\n") })} />}
                {isMoney(f) && <small>Only a note. Real payments go in the Payment column, which the guest list shares, so you can remove this field.</small>}
                {isFile(f) && !locked(f) && <small>{f.type === "image" ? "One image for each person." : `One ${f.type === "pdf" ? "PDF" : "image or PDF"} for each person. A PDF can be up to 3 MB.`} Only admins and team members can open it.</small>}
              </>}
            </div>
            <span className="ev-fields__do">
              <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${f.label || "field"} up`}><ArrowUp size={18} /></button>
              <button type="button" className="icon-btn" disabled={i === on.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${f.label || "field"} down`}><ArrowDown size={18} /></button>
              <button type="button" className="icon-btn" onClick={() => remove(f)} aria-label={`Remove ${f.label || "field"}`} title="Remove"><X size={18} /></button>
            </span>
          </li>
        ))}
      </ul>
      <div className="row">
        <button type="button" className="btn btn-md btn-primary" disabled={on.length >= MAX_FIELDS} onClick={add}><Plus size={16} /> New field</button>
        {!sameAsUsual(value) && <button type="button" className="linklike small" onClick={() => onChange([...BUILT_IN.map((b) => ({ ...b })), ...value.filter((f) => !isBuiltIn(f.id) && isSaved(f)).map((f) => ({ ...f, on: false }))])}>Use the usual fields</button>}
      </div>
      {off.length > 0 && <>
        <p className="muted small">Removed. What was already written in them is kept, so you can put them back.</p>
        <div className="row">{off.map((f) => <button key={f.id} type="button" className="btn btn-md btn-quiet" onClick={() => back(f)}><Plus size={16} /> {f.label}</button>)}</div>
      </>}
    </div>
  );
}
