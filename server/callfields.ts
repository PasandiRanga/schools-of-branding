import { isEmail, isPhone } from "./contact.js";

/** The format of an event's call list. Used by the server and the screens. Name and contact number are always there. */
export const TYPES = {
  text: "Short text", long: "Long text", phone: "Contact number", email: "Email", link: "Web link", select: "Dropdown", yesno: "Yes or no",
  number: "Number", date: "Date", time: "Time", image: "Image upload", pdf: "PDF upload", file: "Image or PDF upload",
} as const;
export type FieldType = keyof typeof TYPES;
/** How the types are listed when an admin chooses one. */
export const TYPE_GROUPS: [string, FieldType[]][] = [
  ["Writing", ["text", "long"]], ["Contact", ["phone", "email", "link"]], ["Choices", ["select", "yesno"]], ["Numbers and dates", ["number", "date", "time"]], ["Files", ["image", "pdf", "file"]],
];
/** Files are kept in their own table (call_files), not with the other answers. */
export const isFile = (f: Pick<CallField, "type">) => f.type === "image" || f.type === "pdf" || f.type === "file";
export const MAX_FILE = 3_000_000; // Vercel accepts requests up to 4.5 MB, and a file grows by a third on the way
/** A field that is off is hidden. What was already written in it is kept, and shows again when it is put back. */
export type CallField = { id: string; label: string; type: FieldType; on: boolean; options?: string[] };

/** The fields every event starts with. Their answers have their own places in the database, the others are kept together in `extra`. */
export const BUILT_IN: readonly CallField[] = [
  { id: "email", label: "Email", type: "email", on: true },
  { id: "interest", label: "Interested", type: "select", on: true, options: ["Interested", "Not interested"] },
  { id: "remark", label: "Remark", type: "long", on: true },
  { id: "last_call", label: "Last call", type: "date", on: true },
  { id: "in_group", label: "WhatsApp group", type: "yesno", on: true },
];
export const isBuiltIn = (id: string) => BUILT_IN.some((b) => b.id === id);
export const fieldsOf = (e: { call_fields?: CallField[] | null }): CallField[] =>
  e.call_fields?.map((f) => ({ ...f, ...BUILT_IN.find((b) => b.id === f.id), on: f.on })) ?? BUILT_IN.map((b) => ({ ...b }));
export const MAX_FIELDS = 20;

/** Checks a format sent by an admin. `old` is the saved one and `used` the fields people have already written in. Throws a plain message. */
export function readFields(input: unknown, old: CallField[], used: Set<string>): CallField[] {
  if (!Array.isArray(input) || input.length > 100) throw new Error("Check the call list fields and try again.");
  const out: CallField[] = [];
  for (const x of input as Partial<CallField>[]) {
    const id = String(x?.id ?? "");
    if (out.some((o) => o.id === id)) throw new Error("Check the call list fields and try again.");
    const on = x.on !== false;
    const built = BUILT_IN.find((b) => b.id === id);
    if (built) { out.push({ ...built, on }); continue; }
    if (!/^f_[a-z0-9]{8}$/.test(id)) throw new Error("Check the call list fields and try again.");
    const label = String(x.label ?? "").trim().replace(/\s+/g, " ");
    if (!label) throw new Error("Give every call list field a name.");
    if (label.length > 60) throw new Error(`The field name "${label.slice(0, 30)}…" is too long (60 characters at most).`);
    // Once people have answered, the type can't change, or their answers would no longer fit.
    const type = (used.has(id) ? old.find((o) => o.id === id)?.type : null) ?? x.type;
    if (!type || !Object.keys(TYPES).includes(type)) throw new Error(`Choose the type of "${label}".`);
    const f: CallField = { id, label, type, on };
    if (type === "select") {
      f.options = [...new Set((Array.isArray(x.options) ? x.options : []).map((o) => String(o).trim()).filter(Boolean))];
      if (!f.options.length) throw new Error(`Add the choices for "${label}".`);
      if (f.options.length > 30 || f.options.some((o) => o.length > 80)) throw new Error(`"${label}" can have up to 30 choices of 80 characters each.`);
    }
    out.push(f);
  }
  for (const f of [...old, ...BUILT_IN]) if (!out.some((o) => o.id === f.id)) out.push({ ...f, on: false });
  const on = out.filter((f) => f.on);
  if (on.length > MAX_FIELDS) throw new Error(`A call list can have up to ${MAX_FIELDS} fields.`);
  const names = ["name", "contact number", ...on.map((f) => f.label.toLowerCase())];
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new Error(`Two call list fields are called "${twice}". Rename one of them.`);
  return out.filter((f) => f.on || isBuiltIn(f.id) || used.has(f.id));
}

/** Checks one answer to a field an admin added. Empty means no answer. */
export function readAnswer(f: CallField, v: unknown): string | null {
  const s = v == null ? "" : String(v).trim();
  if (!s) return null;
  if (s.length > 2000) throw new Error(`${f.label} is too long (2000 characters at most).`);
  if (isFile(f)) throw new Error(`Upload the file for ${f.label} instead.`);
  if (f.type === "phone" && !isPhone(s)) throw new Error(`"${s.slice(0, 40)}" isn't a valid phone number.`);
  if (f.type === "email") { if (!isEmail(s)) throw new Error(`"${s.slice(0, 40)}" isn't a valid email address.`); return s.toLowerCase(); }
  if (f.type === "link") { const l = readLink(s); if (!l) throw new Error(`"${s.slice(0, 40)}" isn't a web link.`); return l; }
  if (f.type === "time" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw new Error(`Check the time in ${f.label}.`);
  if (f.type === "yesno" && s !== "yes" && s !== "no") throw new Error(`Choose yes or no for ${f.label}.`);
  if (f.type === "select" && !f.options?.includes(s)) throw new Error(`Choose one of the options for ${f.label}.`);
  if (f.type === "number" && !Number.isFinite(Number(s))) throw new Error(`${f.label} must be a number.`);
  if (f.type === "date" && !isDay(s)) throw new Error(`Check the date in ${f.label}.`);
  return s;
}
/** A web address, with https:// added when it was left out. Null when it isn't one. */
export function readLink(s: string): string | null {
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d/.test(s) ? s : `https://${s}`);
    return /^https?:$/.test(u.protocol) && /[^.]\.[^.]/.test(u.hostname) && !/\s/.test(s) ? u.href : null;
  } catch { return null; }
}
export const isDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
