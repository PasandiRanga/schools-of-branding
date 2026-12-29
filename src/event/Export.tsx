import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, ExternalLink } from "lucide-react";
import { today } from "./CallGrid";
import { Modal, useToast } from "./ui";

/** Text stays text, so phone numbers keep their first 0. Numbers and dates can be added up and sorted. */
export type Column<T> = { title: string; width?: number; value: (row: T) => string | number | null | undefined; date?: boolean };
type Token = { access_token?: string; expires_in?: number; error?: string };
type Google = { accounts: { oauth2: { initTokenClient: (o: { client_id: string; scope: string; callback: (t: Token) => void; error_callback: (e: { type: string }) => void }) => { requestAccessToken: () => void } } } };

const CLIENT = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function toXlsx<T>(sheet: string, columns: Column<T>[], rows: T[]): Promise<Blob> {
  const { default: write } = await import("write-excel-file/browser");
  return write([
    columns.map((c) => ({ value: c.title, fontWeight: "bold" as const, backgroundColor: "#eaf1f8" })),
    ...rows.map((r) => columns.map((c) => {
      const v = c.value(r);
      if (v === null || v === undefined || v === "") return null;
      if (typeof v === "number") return { value: v, type: Number };
      if (c.date && /^\d{4}-\d\d-\d\d$/.test(v)) return { value: new Date(`${v}T00:00:00Z`), type: Date, format: "dd mmm yyyy" };
      return { value: v, type: String, wrap: (c.width ?? 0) > 30 };
    })),
  ], { sheet, columns: columns.map((c) => ({ width: c.width ?? 18 })), stickyRowsCount: 1 }).toBlob();
}

let script: Promise<Google> | null = null;
const google = () => script ??= new Promise<Google>((ok, no) => {
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client";
  s.onload = () => ok((window as unknown as { google: Google }).google);
  s.onerror = () => { script = null; s.remove(); no(new Error("Google couldn't be reached. Check the internet and try again.")); };
  document.head.append(s);
});

let token: { value: string; until: number } | null = null; // only in memory, gone when the page closes
/** Google asks which account to use. The site only ever gets access to the files it makes itself. Null when they close the window. */
async function signIn(): Promise<string | null> {
  if (token && token.until > Date.now()) return token.value;
  const g = await google();
  return new Promise((ok, no) => {
    g.accounts.oauth2.initTokenClient({
      client_id: CLIENT!, scope: "https://www.googleapis.com/auth/drive.file",
      callback: (t) => {
        if (!t.access_token) return t.error === "access_denied" ? ok(null) : no(new Error("Google didn't allow it. Please try again."));
        token = { value: t.access_token, until: Date.now() + ((t.expires_in ?? 3600) - 60) * 1000 };
        ok(t.access_token);
      },
      error_callback: (e) => (e.type === "popup_closed" ? ok(null) : no(new Error(e.type === "popup_failed_to_open" ? "Your browser blocked the Google window. Allow pop ups for this site and try again." : "Google didn't open. Please try again."))),
    }).requestAccessToken();
  });
}

/** Drive turns the Excel file into a real Google Sheet while saving it. */
async function toDrive(key: string, name: string, file: Blob): Promise<string> {
  const edge = `sob${crypto.randomUUID()}`;
  const body = new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`, JSON.stringify({ name, mimeType: "application/vnd.google-apps.spreadsheet" }),
    `\r\n--${edge}\r\nContent-Type: ${XLSX}\r\n\r\n`, file, `\r\n--${edge}--`]);
  const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=webViewLink", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": `multipart/related; boundary=${edge}` }, body, signal: AbortSignal.timeout(60000),
  }).catch(() => { throw new Error("Google Drive couldn't be reached. Check the internet and try again."); });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j.webViewLink;
  if (r.status === 401 || r.status === 403) token = null;
  const why = j.error?.errors?.[0]?.reason;
  throw new Error(why === "accessNotConfigured" ? "The Google Drive API isn't switched on in Google Cloud yet." : why === "storageQuotaExceeded" ? "That Google Drive is full." : r.status === 403 ? "Google Drive wasn't allowed. Try again and tick the Drive box." : "Google Drive couldn't save the sheet. Please try again.");
}

/** The Export button of a list: straight into Google Sheets, or an Excel file. */
export default function Export<T>({ name, sheet, columns, load, disabled }: { name: string; sheet: string; columns: Column<T>[]; load: () => Promise<T[]>; disabled?: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    if (CLIENT) google().catch(() => {}); // ready before the press, so the browser doesn't block Google's window
    const out = (e: PointerEvent) => { if (!box.current!.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current!.querySelector("button")!.focus(); } };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  async function go(toGoogle: boolean) {
    setOpen(false);
    setBusy(true);
    try {
      const key = toGoogle ? await signIn() : null;
      if (toGoogle && !key) return;
      const title = `${name} ${today()}`;
      const file = await toXlsx(sheet, columns, await load());
      if (key) setLink(await toDrive(key, title, file));
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = `${title.replace(/[\\/:*?"<>|]/g, " ")}.xlsx`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  }
  return (
    <div className="ev-export" ref={box}>
      <button className="btn btn-md btn-soft" disabled={disabled || busy} aria-expanded={open} onClick={() => setOpen(!open)}><Download size={16} /> {busy ? "Exporting…" : "Export"} <ChevronDown size={15} /></button>
      {open && <div className="ev-export__menu">
        <button disabled={!CLIENT} onClick={() => go(true)}><b>Google Sheets</b><small>{CLIENT ? "Saves a new sheet in your Google Drive" : "Google isn't connected to this site yet"}</small></button>
        <button onClick={() => go(false)}><b>Excel file</b><small>Downloads to this device</small></button>
      </div>}
      {link && <Modal title="Your Google Sheet is ready" sub="It's a copy of the list as it is now. Changes in the sheet don't come back here." onClose={() => setLink(null)}>
        <a className="btn btn-lg btn-primary" href={link} target="_blank" rel="noreferrer" onClick={() => setLink(null)}><ExternalLink size={17} /> Open the sheet</a>
      </Modal>}
    </div>
  );
}
