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

/** Draws the pass as a picture. The same picture is downloaded, shared and attached to the email. */
export async function passFile(g: PassInfo, e: PassEvent): Promise<File> {
  await document.fonts?.ready;
  const W = 1080;
  const c = document.createElement("canvas");
  const x = c.getContext("2d")!;
  const font = getComputedStyle(document.body).fontFamily;
  const title = `800 72px ${font}`, meta = `700 36px ${font}`, name = `800 46px ${font}`;
  x.font = title;
  const titles = wrap(x, e.title, 920, 3);
  x.font = meta;
  const metas = [...wrap(x, whenOf(e), 920, 1), ...(placeOf(e) ? wrap(x, placeOf(e), 920, 2) : [])];
  x.font = name;
  const names = wrap(x, g.name, 760, 2);
  const cardTop = 250 + titles.length * 88 + metas.length * 50;
  const cut = cardTop + 730 + names.length * 56;
  const H = cut + 360;
  c.width = W;
  c.height = H;

  x.fillStyle = "#f6f2e9";
  x.fillRect(0, 0, W, H);
  const logo = new Image();
  logo.src = "/brand/logo-transparent.png";
  await logo.decode().then(() => {
    const w = 270;
    x.drawImage(logo, (W - w) / 2, 56, w, (w * logo.naturalHeight) / logo.naturalWidth);
  }, () => {});
  x.textAlign = "center";
  const put = (t: string, y: number, f: string, color = "#141b24") => { x.font = f; x.fillStyle = color; x.fillText(t, W / 2, y); };
  titles.forEach((t, i) => put(t, 270 + i * 88, title));
  metas.forEach((t, i) => put(t, 250 + titles.length * 88 + i * 50, meta, "#0e4e86"));

  x.fillStyle = "#fff";
  x.strokeStyle = "#0e4e86";
  x.lineWidth = 4;
  x.beginPath();
  x.roundRect(120, cardTop, W - 240, H - cardTop - 90, 40);
  x.fill();
  x.stroke();
  x.letterSpacing = "4px";
  put("SHOW THIS AT THE DOOR", cardTop + 72, `700 28px ${font}`, "#46515d");
  x.letterSpacing = "0px";
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, g.code, { width: 540, margin: 2, errorCorrectionLevel: "M" });
  x.imageSmoothingEnabled = false;
  x.drawImage(qr, (W - 540) / 2, cardTop + 98, 540, 540);
  names.forEach((t, i) => put(t, cardTop + 698 + i * 56, name));
  x.setLineDash([14, 12]);
  x.strokeStyle = "#d9cfb8";
  x.beginPath();
  x.moveTo(122, cut);
  x.lineTo(W - 122, cut);
  x.stroke();
  x.letterSpacing = "6px";
  put(g.code, cut + 100, "800 54px Consolas, Menlo, monospace");
  x.letterSpacing = "0px";
  put(`Register number ${num(g.number)}`, cut + 175, `700 38px ${font}`, "#0e4e86");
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
  [`Hi ${g.name}, you're on the guest list for ${e.title}.`, whenOf(e), placeOf(e), mapLink(e) ? `Directions: ${mapLink(e)}` : "", "",
    `Your entry pass: ${window.location.origin}/pass/${g.code}`, `Door code: ${g.code}`, `Register number: ${num(g.number)}`, "", "Schools of Branding"]
    .filter((l, i, a) => l || a[i - 1]).join("\n");
