import "./pass.css";
import QRCode from "qrcode";
import { mapLink } from "../../server/maps";
import { num, placeOf, whenOf, type Ev } from "./api";

export type PassInfo = { name: string; number: number; code: string };
type PassEvent = Pick<Ev, "title" | "starts_at" | "ends_at" | "online" | "location"> & { map_url?: string | null };

function wrap(x: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    const next = line ? `${line} ${w}` : w;
    if (line && x.measureText(next).width > width) { out.push(line); line = w; } else line = next;
  }
  out.push(line);
  const cut = out.slice(0, max);
  if (out.length > max) cut[max - 1] += "…";
  return cut.map((l) => {
    let s = l;
    while (s.length > 2 && x.measureText(s).width > width) s = `${s.replace(/…$/, "").slice(0, -1)}…`;
    return s;
  });
}

/** Lines of text at the largest size that fits the space, starting from the size in the design. */
function fit(x: CanvasRenderingContext2D, text: string, weight: number, size: number, width: number, height: number, max: number) {
  for (let s = size; ; s -= 2) {
    x.font = `${weight} ${s}px ${SANS}`;
    const lines = wrap(x, text, width, 99);
    const fits = lines.length <= max && lines.length * s * 1.2 <= height && !lines.some((l) => l.endsWith("…") && !text.includes("…"));
    if (fits || s <= size * 0.45) return { lines: fits ? lines : wrap(x, text, width, max), size: s, weight };
  }
}
const SANS = `Poppins, "Noto Sans Sinhala", sans-serif`;
const BLUE = "#0063ba";

/**
 * Draws the pass as a picture, on the team's Canva design (public/brand/pass.webp is that design with the guest's details left out).
 * The same picture is shown on the site, downloaded, shared and emailed.
 */
export async function passFile(g: PassInfo, e: PassEvent): Promise<File> {
  const when = whenOf(e).replace(" · ", ", "), place = placeOf(e), code = `600 44px "Martian Mono", Consolas, Menlo, monospace`;
  const back = new Image();
  back.src = "/brand/pass.webp";
  // Without the right letters the pass still works, so a font that can't be loaded doesn't stop it.
  await Promise.all([back.decode(), ...[[`600 80px ${SANS}`, e.title], [`400 40px ${SANS}`, when + place + num(g.number)], [`700 40px ${SANS}`, g.name], [code, g.code]]
    .map(([f, t]) => document.fonts?.load(f, t).catch(() => []))]);
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1584;
  const x = c.getContext("2d")!;
  x.drawImage(back, 0, 0, 1080, 1584);
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  const put = (t: string, y: number, f: string, color: string) => { x.font = f; x.fillStyle = color; x.fillText(t, 540, y); };

  // The event: name, date and place, together in the middle of the space above the card.
  const blocks = [{ ...fit(x, e.title, 600, 62, 800, 130, 2), lead: 1.12 }, { ...fit(x, when, 400, 33, 800, 60, 1), lead: 1.42 }, ...(place ? [{ ...fit(x, place, 400, 33, 800, 84, 2), lead: 1.3 }] : [])];
  let y = 322 - blocks.reduce((n, b) => n + b.lines.length * b.size * b.lead, 0) / 2;
  for (const b of blocks) for (const l of b.lines) {
    y += b.size * b.lead;
    put(l, y - b.size * (b.lead - 1) / 2 - b.size * 0.14, `${b.weight} ${b.size}px ${SANS}`, BLUE);
  }

  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, g.code, { scale: 1, margin: 0, errorCorrectionLevel: "M" });
  const size = Math.floor(462 / qr.width) * qr.width; // whole dots only, so the code stays sharp
  x.imageSmoothingEnabled = false;
  x.drawImage(qr, 540 - Math.round(size / 2), 860 - Math.round(size / 2), size, size);

  const name = fit(x, g.name, 700, 42, 780, 110, 2);
  name.lines.forEach((l, i) => put(l, 1203 + (i - (name.lines.length - 1) / 2) * name.size * 1.2, `700 ${name.size}px ${SANS}`, BLUE));
  put(g.code, 1384, code, "#000");
  put(`Register number ${num(g.number)}`, 1436, `400 31px ${SANS}`, BLUE);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("The pass picture couldn't be made. Try again.");
  return new File([blob], `pass-${num(g.number)}-${g.code}.png`, { type: "image/png" });
}
export async function toBase64(b: Blob) {
  const u = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
  return u.slice(u.indexOf(",") + 1);
}
export function download(file: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/** 077 123 4567 -> 94771234567, the form WhatsApp needs. */
export function waNumber(phone: string) {
  const d = phone.replace(/\D/g, "").replace(/^00/, "");
  return d.startsWith("0") ? `94${d.slice(1)}` : d.length === 9 ? `94${d}` : d;
}
export const passText = (g: PassInfo, e: PassEvent) =>
  [`Hi ${g.name}, you're on the guest list for ${e.title}.`, whenOf(e), placeOf(e), "",
    // The pass link comes before the map, because WhatsApp shows a picture of the first link only.
    `Your entry pass: ${window.location.origin}/pass/${g.code}`, `Door code: ${g.code}`, `Register number: ${num(g.number)}`, "", mapLink(e) ? `Directions: ${mapLink(e)}` : "", "", "Schools of Branding"]
    .filter((l, i, a) => l || a[i - 1]).join("\n");
