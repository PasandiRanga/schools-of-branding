/** The format of an event's call list. Used by the server and the screens. Name and contact number are always there. */
export const TYPES = { text: "Short text", long: "Long text", select: "Dropdown", yesno: "Yes or no", date: "Date", number: "Number" } as const;
export type FieldType = keyof typeof TYPES;
/** A field that is off is hidden. What was already written in it is kept, and shows again when it is put back. */
export type CallField = { id: string; label: string; type: FieldType; on: boolean; options?: string[] };

/** The fields every event starts with. Their answers have their own places in the database, the others are kept together in `extra`. */
export const BUILT_IN: readonly CallField[] = [
  { id: "email", label: "Email", type: "text", on: true },
  { id: "interest", label: "Interested", type: "select", on: true, options: ["Interested", "Not interested"] },
  { id: "remark", label: "Remark", type: "long", on: true },
  { id: "last_call", label: "Last call", type: "date", on: true },
  { id: "in_group", label: "WhatsApp group", type: "yesno", on: true },
];
export const isBuiltIn = (id: string) => BUILT_IN.some((b) => b.id === id);
export const fieldsOf = (e: { call_fields?: CallField[] | null }): CallField[] => e.call_fields ?? BUILT_IN.map((b) => ({ ...b }));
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
    // The kind of answer can't change later, or the answers already given would no longer fit.
    const type = old.find((o) => o.id === id)?.type ?? x.type;
    if (!type || !Object.keys(TYPES).includes(type)) throw new Error(`Choose the kind of answer for "${label}".`);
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
  if (f.type === "yesno" && s !== "yes" && s !== "no") throw new Error(`Choose yes or no for ${f.label}.`);
  if (f.type === "select" && !f.options?.includes(s)) throw new Error(`Choose one of the options for ${f.label}.`);
  if (f.type === "number" && !Number.isFinite(Number(s))) throw new Error(`${f.label} must be a number.`);
  if (f.type === "date" && !isDay(s)) throw new Error(`Check the date in ${f.label}.`);
  return s;
}
export const isDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
