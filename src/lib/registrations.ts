import QRCode from "qrcode";
import type { Tables } from "./database.types";
import type { Programme } from "./supabase";
import { formatDate, formatTime } from "./format";

export type Registration = Tables<"registrations">;
export type RegistrationWithEvent = Registration & { programmes: Programme | null };

export const PAY_LABEL: Record<Registration["payment_status"], string> = {
  free: "Free",
  paid: "Fully paid",
  partial: "Part paid",
  unpaid: "Not paid",
};
export const PAY_BADGE: Record<Registration["payment_status"], string> = {
  free: "badge-blue",
  paid: "badge-green",
  partial: "badge-yellow",
  unpaid: "badge-red",
};
export const PAY_METHODS = { cash: "Cash", bank_transfer: "Bank transfer", card: "Card", other: "Other" } as const;

export const money = (n: number) => `LKR ${Number(n).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
export const balance = (r: Pick<Registration, "price_lkr" | "paid_lkr">) => Number(r.price_lkr) - Number(r.paid_lkr);

/** The QR code holds this address, so a normal phone camera can open it too. */
export const passUrl = (code: string) => `${window.location.origin}/pass/${code}`;

/** Accepts a scanned pass address or a typed code. */
export const readCode = (text: string) => {
  const code = text.trim().split(/[?#]/)[0].split("/").filter(Boolean).pop()?.toUpperCase() ?? "";
  return /^SOB-[0-9A-F]{10}$/.test(code) ? code : null;
};

/** 077 123 4567 -> 94771234567, the form WhatsApp needs. */
export function whatsappNumber(phone: string) {
  const d = phone.replace(/\D/g, "").replace(/^00/, "");
  if (d.startsWith("0")) return `94${d.slice(1)}`;
  return d.length === 9 ? `94${d}` : d;
}

export function passMessage(r: Registration, p: Programme, meetingLink?: string | null) {
  const due = balance(r);
  return [
    `Hi ${r.full_name}, you're registered for ${p.title}.`,
    `Date: ${formatDate(p.starts_at)}, ${formatTime(p.starts_at)}`,
    p.mode !== "online" && p.venue ? `Venue: ${p.venue}` : "",
    p.mode !== "in_person" && meetingLink ? `Join online: ${meetingLink}` : "",
    `Pass code: ${r.pass_code}`,
    due > 0 ? `Paid: ${money(r.paid_lkr)}. Balance to pay: ${money(due)}` : "",
    "Please show your QR pass at the entrance.",
    "Schools of Branding",
  ].filter(Boolean).join("\n");
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  const out = lines.slice(0, maxLines);
  if (lines.length > maxLines) out[maxLines - 1] += "…";
  return out.map((l) => {
    let s = l;
    while (s.length > 2 && ctx.measureText(s).width > width) s = `${s.slice(0, -2)}…`;
    return s;
  });
}

/** The pass as a picture, ready to send to the customer. Payment isn't printed because it can change. */
export async function passImage(r: Registration, p: Programme): Promise<File> {
  const W = 800;
  const H = 1240;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily;
  const css = getComputedStyle(document.documentElement);
  const blue = css.getPropertyValue("--blue-ink").trim() || "#0e4e86";

  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, W, H);
  x.fillStyle = blue;
  x.fillRect(0, 0, W, 300);
  const logo = await loadImage("/brand/logo-white.png").catch(() => null);
  if (logo) x.drawImage(logo, 56, 40, 190, (190 * logo.height) / logo.width);
  x.fillStyle = "#ffffff";
  x.font = `800 46px ${font}`;
  wrap(x, p.title, W - 112, 2).forEach((l, i) => x.fillText(l, 56, 200 + i * 56));

  x.fillStyle = "#141b24";
  x.font = `800 42px ${font}`;
  x.fillText(wrap(x, r.full_name, W - 112, 1)[0], 56, 375);
  x.fillStyle = "#46515d";
  x.font = `500 28px ${font}`;
  x.fillText(`${formatDate(p.starts_at)}, ${formatTime(p.starts_at)}`, 56, 425);
  const place = p.mode === "online" ? "Online" : p.venue || "Venue to be announced";
  x.fillText(wrap(x, place, W - 112, 1)[0], 56, 465);

  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, passUrl(r.pass_code), { width: 560, margin: 2, errorCorrectionLevel: "M" });
  x.imageSmoothingEnabled = false;
  x.drawImage(qr, (W - 560) / 2, 505, 560, 560);
  x.textAlign = "center";
  x.fillStyle = blue;
  x.font = "800 40px monospace";
  x.fillText(r.pass_code, W / 2, 1120);
  x.fillStyle = "#46515d";
  x.font = `500 26px ${font}`;
  x.fillText("Show this QR code at the entrance", W / 2, 1172);

  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  if (!blob) throw new Error("Couldn't make the pass picture.");
  const name = r.full_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "customer";
  return new File([blob], `pass-${name}.png`, { type: "image/png" });
}
