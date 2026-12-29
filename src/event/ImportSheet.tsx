import { useMemo, useRef, useState, type ReactNode } from "react";
import { FileUp } from "lucide-react";
import { downloadCsv } from "../lib/csv";
import { ApiError } from "./api";
import { build, findTitles, guess, readFile, type Remark, type Row, type Sheet, type Target } from "./importList";
import { ErrorBox, Field, Modal } from "./ui";

const letter = (i: number): string => (i > 25 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const digits = (s?: string | null) => { const d = (s ?? "").replace(/\D/g, "").slice(-9); return d.length === 9 ? d : ""; };
/** What makes two people the same: their number or email, and for guests their name too, since families share a number. */
export const sameAs = (p: { name: string; phone?: string | null; email?: string | null }, withName: boolean) => {
  const name = withName ? p.name.trim().toLowerCase() : "";
  const list = [digits(p.phone), p.email?.toLowerCase()].filter(Boolean).map((c) => `${name}|${c}`);
  return list.length || !withName ? list : [`${name}|`];
};

/** Imports people from any Excel or CSV sheet. The columns are matched by themselves and can be changed before anything is saved. */
export default function ImportSheet({ title, sub, noun, targets, needed, check, taken, withName = false, max, example, other, extra, onSave, onClose }: {
  title: string; sub: string; noun: [string, string]; targets: Target[]; needed: string[]; check?: (values: Record<string, string>) => string | null; taken: Set<string>; withName?: boolean; max: number;
  example: { file: string; rows: string[][] }; other?: string; extra?: (rows: Row[]) => ReactNode; onSave: (rows: Row[], force: boolean) => Promise<void>; onClose: () => void;
}) {
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [at, setAt] = useState(0);
  const [head, setHead] = useState(-1);
  const [map, setMap] = useState<string[]>([]);
  const [skipTwins, setSkipTwins] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const rows = sheets?.[at].rows;
  function start(list: Sheet[], i: number, titles?: number) {
    const h = titles ?? findTitles(list[i].rows, targets);
    setSheets(list); setAt(i); setHead(h); setMap(guess(list[i].rows, h, targets)); setError(null); setFull(false);
  }
  async function pick(f?: File) {
    if (!f) return;
    // A workbook can have several sheets, so start with the one that looks like a list of people.
    try { const l = await readFile(f); start(l, Math.max(0, l.findIndex((s) => findTitles(s.rows, targets) >= 0))); } catch (e) { setSheets(null); setError((e as Error).message); }
  }
  const r = useMemo(() => (rows ? build(rows, head, map, targets, needed, check) : null), [rows, head, map, targets, needed, check]);
  const { fresh, twins } = useMemo(() => {
    const seen = new Set<string>(), fresh: Row[] = [], twins: Remark[] = [];
    for (const x of r?.ready ?? []) {
      const keys = sameAs({ name: x.values.name, phone: x.values.phone, email: x.values.email }, withName);
      const here = keys.some((k) => taken.has(k));
      if (here || keys.some((k) => seen.has(k))) twins.push({ line: x.line, who: x.values.name, why: here ? "already on the list" : "more than once in the sheet" });
      else fresh.push(x);
      keys.filter((k) => !k.endsWith("|")).forEach((k) => seen.add(k));
    }
    return { fresh, twins };
  }, [r, taken, withName]);
  const list = skipTwins ? fresh : r?.ready ?? [];
  const lines = new Set(list.map((x) => x.line));
  const left = r?.left.filter((x) => lines.has(x.line)) ?? [];
  const missing = targets.filter((t) => needed.includes(t.id) && !map.includes(t.id));
  const columns = rows ? map.map((_, i) => ({ i, title: head >= 0 ? rows[head][i] ?? "" : "", sample: rows.slice(head + 1).map((x) => x[i]).find(Boolean) })).filter((c) => c.sample) : [];
  const count = (n: number) => `${n} ${noun[n === 1 ? 0 : 1]}`;
  const say = error ?? (list.length > max ? `Import up to ${max} at a time. Split this sheet into smaller ones.` : null);

  async function save() {
    setBusy(true);
    setError(null);
    try { await onSave(list, full); } catch (e) {
      const isFull = e instanceof ApiError && Boolean(e.data.full);
      setFull(isFull);
      setError(`${(e as Error).message}${isFull ? " Press the button again to import them anyway." : ""}`);
      setBusy(false);
    }
  }
  return (
    <Modal title={title} sub={sub} onClose={onClose}>
      <button type="button" className={`ev-drop ${rows ? "is-small" : ""}`} onClick={() => input.current!.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}><FileUp />{rows ? "Choose another file" : "Choose a file or drop it here"}</button>
      <input ref={input} hidden type="file" accept=".csv,.xlsx,.xls,.txt" aria-label="Excel or CSV file" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {!rows && <button className="linklike small" onClick={() => downloadCsv(example.file, example.rows)}>Download an example file</button>}
      {rows && <>
        {sheets!.length > 1 && <Field label="Sheet"><select value={at} onChange={(e) => start(sheets!, Number(e.target.value))}>{sheets!.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select></Field>}
        <h3 className="ev-cols__title">Check the columns</h3>
        <label className="ev-tickline"><input type="checkbox" checked={head >= 0} onChange={(e) => start(sheets!, at, e.target.checked ? Math.max(findTitles(rows, targets), rows.findIndex((x) => x.some(Boolean))) : -1)} />
          {head > 0 ? `Row ${head + 1} has the column titles` : "The first row has column titles"}</label>
        <ul className="ev-cols">{columns.map((c) => (
          <li key={c.i}><span><b>{c.title || `Column ${letter(c.i)}`}</b><small>{c.sample}</small></span>
            <select className={map[c.i] ? "" : "is-off"} aria-label={`Import ${c.title || `column ${letter(c.i)}`} as`} value={map[c.i]} onChange={(e) => { setMap(map.map((m, i) => (i === c.i ? e.target.value : m))); setFull(false); setError(null); }}>
              <option value="">Don't import</option>{targets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select></li>))}</ul>
        {other && columns.some((c) => !map[c.i]) && <p className="muted small ev-cols__other">{other}</p>}
        {missing.length > 0 ? <div className="alert alert-warn">Choose which column has the {missing.map((t) => t.label.toLowerCase()).join(" and the ")}.</div> : <>
          <p><b>{count(list.length)} ready to import.</b>{list.length > 0 && " The first few:"}</p>
          {list.length > 0 && <div className="ev-table ev-table--mini"><table><tbody>{list.slice(0, 4).map((x) => <tr key={x.line}><td><b>{x.values.name}</b></td><td>{x.values.phone || x.values.email || "No contact"}</td></tr>)}</tbody></table></div>}
          {twins.length > 0 && <label className="ev-tickline"><input type="checkbox" checked={skipTwins} onChange={(e) => setSkipTwins(e.target.checked)} />Leave out {count(twins.length)} already on the list or repeated</label>}
          {twins.length > 0 && skipTwins && <Report title="See who is left out" list={twins} />}
          {r!.skipped.length > 0 && <Report title={`${r!.skipped.length} ${r!.skipped.length === 1 ? "row" : "rows"} can't be imported`} list={r!.skipped} />}
          {left.length > 0 && <Report title={`${left.length} ${left.length === 1 ? "answer needs" : "answers need"} a look`} list={left} note="These people are imported, without the answers that don't fit." />}
          {extra?.(list)}
        </>}
      </>}
      <ErrorBox text={say} />
      <div className="ev-foot"><button className="btn btn-plain btn-sm" onClick={onClose}>Cancel</button><button className="btn btn-primary btn-sm" disabled={!list.length || missing.length > 0 || list.length > max || busy} onClick={save}>{busy ? "Importing…" : full ? "Import anyway" : list.length && !missing.length ? `Import ${count(list.length)}` : "Import"}</button></div>
    </Modal>
  );
}
const Report = ({ title, list, note }: { title: string; list: Remark[]; note?: string }) => (
  <details className="ev-report"><summary>{title}</summary>{note && <p>{note}</p>}
    <ul>{list.slice(0, 100).map((x, i) => <li key={i}>Row {x.line}, {x.who}: {x.why}</li>)}{list.length > 100 && <li>and {list.length - 100} more</li>}</ul></details>
);
