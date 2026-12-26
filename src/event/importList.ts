export type ImportRow = { name: string; email: string; phone: string; paid: string; price: string; notes: string };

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
const COLUMNS: [keyof ImportRow, RegExp][] = [
  ["email", /e-?mail/i], ["phone", /phone|mobile|whats|contact|tel/i], ["paid", /paid|payment|advance|deposit/i],
  ["price", /price|fee|total/i], ["notes", /note|remark|comment/i], ["name", /name|guest|customer/i],
];
/** Reads names, emails, phones and payments out of a CSV or Excel file. */
export async function readList(file: File): Promise<ImportRow[]> {
  let rows: unknown[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    rows = (await readSheet(file)) as unknown[][];
  } else if (/\.xls$/i.test(file.name)) throw new Error("This is an old Excel file. In Excel, choose Save As, then .xlsx or CSV.");
  else rows = parseCsv(await file.text());
  const text = rows.map((r) => r.map((c) => (c == null ? "" : String(c).trim()))).filter((r) => r.some(Boolean));
  const headAt = text.findIndex((r) => r.some((c) => /\bname\b/i.test(c)));
  if (headAt < 0) throw new Error("Add a first row with column titles: Name, Email, Phone, Paid. Only Name is needed.");
  const map = text[headAt].map((h) => COLUMNS.find(([, re]) => re.test(h))?.[0]);
  const out = text.slice(headAt + 1).map((r) => {
    const g: ImportRow = { name: "", email: "", phone: "", paid: "", price: "", notes: "" };
    r.forEach((v, i) => {
      const k = map[i];
      if (!k || !v) return;
      if (k === "name") g.name = `${g.name} ${v}`.trim(); // First name + Last name
      else if (k === "paid" || k === "price") g[k] = v.replace(/lkr|rs\.?|,|\s/gi, "");
      else if (k === "phone") g.phone ||= /^\d{9}$/.test(v) ? `0${v}` : v; // Excel drops the first 0
      else g[k] ||= v;
    });
    return g;
  }).filter((g) => g.name || g.email || g.phone);
  if (!out.length) throw new Error("No guests were found in this file.");
  return out;
}
