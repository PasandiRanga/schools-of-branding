import { isDay, readLink } from "../../server/callfields";
import { isEmail, isPhone } from "../../server/contact";

/** Something a column can be imported as. `max` is the latest day a date can have. */
export type Target = { id: string; label: string; kind: "name" | "phone" | "email" | "text" | "long" | "money" | "number" | "date" | "time" | "link" | "yesno" | "interest" | "select"; options?: string[]; max?: string };
export type Sheet = { name: string; rows: string[][] };
export type Row = { line: number; values: Record<string, string> };
export type Remark = { line: number; who: string; why: string };

function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "");
  const first = t.split(/\r?\n/, 1)[0];
  const sep = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (t[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  return rows;
}
const cellText = (c: unknown) => {
  if (c == null) return "";
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? "" : c.getUTCFullYear() < 1901 ? c.toISOString().slice(11, 16) : c.toISOString().slice(0, 10);
  // Our own exports put ' in front of +94… so Excel doesn't read it as a formula.
  return String(c).replace(/\r+\n?/g, "\n").replace(/\u00A0/g, " ").trim().replace(/^'(?=[=+\-@])/, "");
};

/** Every sheet in the file that has something in it. */
export async function readFile(file: File): Promise<Sheet[]> {
  let sheets: { sheet: string; data: unknown[][] }[];
  if (/\.xls$/i.test(file.name)) throw new Error("This is an old Excel file. In Excel, choose Save As, then .xlsx or CSV.");
  if (/\.xlsx$/i.test(file.name)) {
    const { default: read } = await import("read-excel-file/browser");
    try { sheets = (await read(file)) as typeof sheets; } catch { throw new Error("This file couldn't be opened. If it has a password, remove it. Otherwise open it in Excel, choose Save As, then .xlsx."); }
  } else if (/\.(csv|txt)$/i.test(file.name)) sheets = [{ sheet: file.name, data: parseCsv(await file.text()) }];
  else throw new Error("Choose an Excel (.xlsx) or CSV file.");
  const out = sheets.map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map(cellText)) })).filter((s) => s.rows.some((r) => r.some(Boolean)));
  if (!out.length) throw new Error("This file is empty.");
  return out;
}

/* ---------- working out what each column is ---------- */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const PART = /\b(first|last|middle|given|family|sur) ?name\b|^surname$/;
const TITLES: [string, RegExp][] = [
  ["in_group", /whats ?app group|^group$|in (the )?group|added to (the )?(whats|group)/],
  ["last_call", /last call|call(ed)? (date|on)|date called|last contacted/],
  ["interest", /^int(e)?rest(ed)?( or not)?$|not int(e)?rested/],
  ["email", /\be ?mail|ඊ ?මේල්|විද්‍යුත්|மின்னஞ்சல்/],
  ["name", /^((full|guest|customer|person|participant|student|attendee|client|contact|lead) ?)?names?\b|\b(first|last|middle|given|family|sur|full) ?name\b|^(surname|guest|customer|person|participant|student|attendee|client|lead|contact person)$|^name\b|^නම|^பெயர்/],
  ["phone", /phone|mobile|whats ?app|^contact( (no|number|num|details))?$|\btel\b|^(number|cell)$|දුරකථන|தொலைபேசி/],
  ["paid", /\bpaid\b(?! by)|^payments?$|advance|deposit/],
  ["price", /price|\bfee\b|^total( amount)?$/],
  ["remark", /note|remark|comment|feedback/], ["notes", /note|remark|comment|feedback/],
];
/** The best match for a column title. Fields named by the admin come before the general words. */
function byTitle(title: string, targets: Target[]): string {
  const t = plain(title);
  if (!t || t.length > 60) return "";
  const same = targets.find((x) => plain(x.label) === t);
  if (same) return same.id;
  const known = TITLES.find(([id, re]) => re.test(t) && targets.some((x) => x.id === id));
  if (known) return known[0];
  const words = ` ${t} `;
  return targets.find((x) => x.id.startsWith("f_") && plain(x.label).length > 3 && (words.includes(` ${plain(x.label)} `) || (t.length > 3 && ` ${plain(x.label)} `.includes(words))))?.id ?? "";
}
const looksLikeData = (r: string[]) => r.some((c) => isEmail(c) || isPhone(c));

/** The row with the column titles, or -1 when the sheet starts with people straight away. */
export function findTitles(rows: string[][], targets: Target[]): number {
  let best = -1, most = 0;
  rows.slice(0, 20).forEach((r, i) => {
    if (looksLikeData(r)) return;
    const hits = r.map((c) => byTitle(c, targets)).filter(Boolean);
    const score = new Set(hits).size;
    if ((score > 1 || hits.includes("name")) && score > most) { best = i; most = score; }
  });
  return best;
}
/** A first guess for every column, which the person can change. */
export function guess(rows: string[][], head: number, targets: Target[]): string[] {
  const width = Math.max(...rows.map((r) => r.length));
  const map = Array<string>(width).fill("");
  const used = new Set<string>();
  const body = rows.slice(head + 1, head + 41);
  const mostly = (i: number, ok: (s: string) => boolean) => { const v = body.map((r) => r[i]).filter(Boolean); return v.length > 0 && v.filter(ok).length > v.length / 2; };
  if (head >= 0) for (let i = 0; i < width; i++) {
    const title = rows[head][i] ?? "";
    const id = byTitle(title, targets);
    if (id === "paid" && !mostly(i, (s) => /^\d+(\.\d+)?$/.test(MONEY(s)))) continue; // "Part paid" is not an amount
    // First and last name belong together, and a second phone column fills the gaps of the first. Anything else is used once.
    if (id && (!used.has(id) || id === "phone" || (id === "name" && PART.test(plain(title))))) { map[i] = id; used.add(id); }
  }
  // What the titles didn't tell is worked out from what is in the columns.
  const tests: [string, (s: string) => boolean][] = [["email", isEmail], ["phone", (s) => isPhone(tidyPhone(s).first)], ["name", (s) => /^\p{L}[^\d@]*$/u.test(s) && s.length > 2 && s.length < 80]];
  for (const [id, ok] of tests) {
    if (used.has(id) || !targets.some((t) => t.id === id)) continue;
    const i = map.findIndex((m, n) => !m && mostly(n, ok));
    if (i >= 0) { map[i] = id; used.add(id); }
  }
  return map;
}

/* ---------- reading the answers ---------- */
function tidyPhone(v: string): { first: string; more: boolean } {
  const fix = (s: string) => {
    const t = s.trim().replace(/^'/, "").replace(/\.0$/, "");
    const d = t.replace(/\D/g, "");
    if (/[^\d ()./-]/.test(t)) return t;
    return d.length === 9 && d[0] !== "0" ? `0${t}` : d.length === 11 && d.startsWith("94") ? `+${t}` : t; // Excel drops the first 0 and the +
  };
  const parts = v.split(/[/,;|&\n]|\bor\b/i).map(fix).filter((s) => s.replace(/\D/g, "").length >= 9);
  return parts.length > 1 ? { first: parts[0], more: true } : { first: fix(v), more: false };
}
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
/** Reads the usual ways to write a date. 05/01/2027 is 5 January, as in Sri Lanka. */
function readDay(v: string): string | null {
  const s = v.trim().toLowerCase().replace(/[t ]\d{1,2}:\d\d.*$/, "").replace(/(\d)(st|nd|rd|th)\b/, "$1");
  if (/^[3-6]\d{4}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5).toISOString().slice(0, 10); // how Excel stores days
  let y = "", m = 0, d = 0, x = s.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/);
  if (x) { y = x[1]; m = Number(x[2]); d = Number(x[3]); }
  else if ((x = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d\d)$/))) { y = x[3]; d = Number(x[1]); m = Number(x[2]); if (m > 12) [d, m] = [m, d]; }
  else if ((x = s.match(/^(\d{1,2})[-/. ]*([a-z]{3,9})[-/., ]*(\d{4}|\d\d)$/))) { y = x[3]; d = Number(x[1]); m = MONTHS.indexOf(x[2].slice(0, 3)) + 1; }
  else if ((x = s.match(/^([a-z]{3,9})[-/. ]*(\d{1,2})[-/., ]+(\d{4}|\d\d)$/))) { y = x[3]; d = Number(x[2]); m = MONTHS.indexOf(x[1].slice(0, 3)) + 1; }
  const out = `${y.length === 2 ? `20${y}` : y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isDay(out) ? out : null;
}
/** 14:30, 2.30 pm or 2pm, or the part of a day that Excel stores. */
function readTime(v: string): string | null {
  const s = v.trim().toLowerCase().replace(/\./g, (_, i: number, all: string) => (/\d/.test(all[i - 1] ?? "") && /\d/.test(all[i + 1] ?? "") ? ":" : ""));
  if (/^0?\.\d+$/.test(v.trim())) { const n = Math.round(Number(v) * 1440) % 1440; return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`; }
  const x = s.match(/^(\d{1,2})(?::(\d\d))?(?::\d\d)?\s*(am|pm)?$/);
  if (!x || (!x[2] && !x[3])) return null;
  let h = Number(x[1]);
  if (x[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (x[3] === "pm" ? 12 : 0); }
  return h < 24 && Number(x[2] ?? 0) < 60 ? `${String(h).padStart(2, "0")}:${x[2] ?? "00"}` : null;
}
const YES = ["yes", "y", "true", "1", "added", "done", "joined", "ok", "✓", "✔", "ඔව්", "ஆம்"];
const NO = ["no", "n", "false", "0", "not added", "not yet", "not joined", "නැත", "නෑ", "இல்லை"];
const NOTHING = ["-", "–", "n/a", "na", "nil", "not set", "not called yet"];
const MONEY = (s: string) => s.replace(/lkr|rs\.?|\/[-=]|,|\s/gi, "");

/** One answer in the form the lists keep it. `null` means it couldn't be understood. */
function read(t: Target, raw: string): string | null {
  const s = raw.trim(), low = s.toLowerCase();
  if (NOTHING.includes(low)) return "";
  switch (t.kind) {
    case "email": return s.replace(/^mailto:/i, "").split(/[\s,;<>]+/).map((x) => x.toLowerCase()).find(isEmail) ?? null;
    case "phone": { const p = tidyPhone(s).first; return isPhone(p) ? p : null; }
    case "money": { const n = MONEY(s); return n && Number.isFinite(Number(n)) && Number(n) >= 0 && Number(n) <= 9_999_999 ? n : null; }
    case "number": { const n = s.replace(/,/g, ""); return n && Number.isFinite(Number(n)) ? n : null; }
    case "date": { const d = readDay(s); return d && (!t.max || d <= t.max) ? d : null; }
    case "time": return readTime(s);
    case "link": return readLink(s);
    case "yesno": return YES.includes(low) ? "yes" : NO.includes(low) ? "no" : null;
    case "interest": return YES.includes(low) || /^int(e)?rested$/.test(low) ? "yes" : NO.includes(low) || /^(not |un)int(e)?rested$/.test(low) ? "no" : null;
    case "select": return t.options?.find((o) => plain(o) === plain(s) && plain(s)) ?? t.options?.find((o) => o.toLowerCase() === low) ?? null;
    default: return s;
  }
}

/** Turns the sheet into people. Rows that can't be used and answers that don't fit are reported, never dropped quietly. */
export function build(rows: string[][], head: number, map: string[], targets: Target[], needed: string[], check?: (values: Record<string, string>) => string | null) {
  const ready: Row[] = [], skipped: Remark[] = [], left: Remark[] = [];
  const titles = head >= 0 ? rows[head] : [];
  rows.forEach((r, n) => {
    if (n <= head) return;
    const values: Record<string, string> = {};
    const why: string[] = [], names: string[] = [], last: string[] = []; // the surname goes last, wherever its column is
    map.forEach((id, i) => {
      const t = targets.find((x) => x.id === id);
      const raw = (r[i] ?? "").trim();
      if (!t || !raw) return;
      if (t.kind === "name") { (/\b(last|family|sur) ?name\b/.test(plain(titles[i] ?? "")) ? last : names).push(raw.replace(/\s+/g, " ")); return; }
      const v = read(t, raw);
      if (v === null) { why.push(t.max && readDay(raw) ? `${t.label} "${raw.slice(0, 40)}" is in the future` : `${t.label} "${raw.slice(0, 40)}" wasn't understood`); return; }
      if (!v) return;
      if (t.kind === "long" || t.kind === "text") {
        const title = titles[i] && byTitle(titles[i], targets) !== id ? `${titles[i]}: ` : ""; // another column sent to the notes keeps its title
        values[id] = [values[id], title + v].filter(Boolean).join("\n");
        return;
      }
      if (t.kind === "phone" && tidyPhone(raw).more) why.push(`only the first number of "${raw.slice(0, 40)}" is used`);
      if (!values[id]) values[id] = v;
      else if (values[id].replace(/\D/g, "").slice(-9) !== v.replace(/\D/g, "").slice(-9) || t.kind !== "phone") why.push(`a second ${t.label.toLowerCase()} "${raw.slice(0, 40)}" is left out`);
    });
    if (names.length + last.length) values.name = [...names, ...last].join(" ");
    if (!Object.keys(values).length && !why.length) return;
    const line = n + 1, who = values.name || values.phone || values.email || "No name";
    for (const t of targets) {
      const most = t.kind === "name" ? 120 : 2000;
      if ((values[t.id]?.length ?? 0) > most) { values[t.id] = values[t.id].slice(0, most); why.push(`${t.label} was shortened to ${most} characters`); }
    }
    const no = targets.find((t) => needed.includes(t.id) && !values[t.id]);
    const wrong = no ? why.find((w) => w.startsWith(no.label)) ?? `no ${no.label.toLowerCase()}` : check?.(values);
    if (wrong) skipped.push({ line, who, why: wrong });
    else { ready.push({ line, values }); why.forEach((w) => left.push({ line, who, why: w })); }
  });
  return { ready, skipped, left };
}
