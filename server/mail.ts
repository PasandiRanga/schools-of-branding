import nodemailer from "nodemailer";
import QRCode from "qrcode";
import type { Row } from "./db.js";
import { mapLink } from "./maps.js";
import { HttpError } from "./auth.js";

export const mailReady = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const lines = (s: unknown) => esc(s).replace(/\r?\n/g, "<br>");

type Attachment = { filename: string; content: Buffer; contentType: string; cid?: string };
async function send(to: string, subject: string, html: string, text: string, attachments: Attachment[] = [], replyTo?: { name: string; address: string }) {
  if (!mailReady()) throw new HttpError(503, "Email isn't set up yet. Add SMTP_USER and SMTP_PASS first.");
  const port = Number(process.env.SMTP_PORT || 465);
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com", port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS?.replace(/\s/g, "") },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
  });
  await t.sendMail({
    from: { name: "Schools of Branding", address: process.env.MAIL_FROM || process.env.SMTP_USER! },
    to, subject, html, text, attachments, replyTo,
  });
}

const page = (inner: string, brand = true) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f6f2e9;color:#141b24;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:36px 16px">
<table role="presentation" width="100%" style="max-width:520px" cellpadding="0" cellspacing="0"><tr><td align="center">
${brand ? `<p style="font-size:19px;font-weight:bold;color:#0e4e86;margin:0 0 26px">Schools of <span style="color:#b98a00">Branding</span></p>` : ""}${inner}
</td></tr></table></td></tr></table></body></html>`;

const TZ = "Asia/Colombo";
export function whenText(e: Row) {
  if (!e.starts_at) return "Date to be announced";
  const d = (x: string, o: Intl.DateTimeFormatOptions) => new Date(x).toLocaleString("en-GB", { timeZone: TZ, ...o });
  const t: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  const more = e.ends_at && new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime() > 18 * 36e5; // runs over several days
  return `${d(e.starts_at, { day: "numeric", month: "long", year: "numeric" })} · ${d(e.starts_at, t)}${e.ends_at ? ` to ${more ? `${d(e.ends_at, { day: "numeric", month: "long" })}, ` : ""}${d(e.ends_at, t)}` : ""}`;
}
export const numberText = (n: number) => String(n).padStart(3, "0");

export async function sendPass(g: Row, e: Row, png: Buffer | null) {
  const place = e.location || (e.online ? "Online" : "");
  const map = mapLink(e);
  // The pass picture shows everything. Without one, the same details are written out around a plain QR code.
  const top = png ? `<img src="cid:pass" width="520" alt="Entry pass for ${esc(g.name)}: ${esc(e.title)}, ${esc(whenText(e))}. Door code ${esc(g.code)}, register number ${numberText(g.number)}" style="display:block;width:100%;max-width:520px;height:auto;border-radius:14px">` : `
<h1 style="font-size:32px;line-height:1.2;margin:0 0 10px">${esc(e.title)}</h1>
<p style="font-size:17px;font-weight:bold;line-height:1.5;margin:0 0 24px">${esc(whenText(e))}${place ? ` · ${esc(place)}` : ""}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:2px solid #0e4e86;border-radius:18px">
<tr><td align="center" style="padding:24px 16px 10px;font-size:13px;font-weight:bold;letter-spacing:2px;color:#46515d">SHOW THIS AT THE DOOR</td></tr>
<tr><td align="center"><img src="cid:qr" width="240" height="240" alt="QR code ${esc(g.code)}" style="display:block"></td></tr>
<tr><td align="center" style="padding:8px 16px 18px;font-size:20px;font-weight:bold">${esc(g.name)}</td></tr>
<tr><td align="center" style="border-top:2px dashed #e4ddcd;padding:18px 16px">
<div style="font-family:Consolas,monospace;font-size:24px;font-weight:bold;letter-spacing:3px">${esc(g.code)}</div>
<div style="font-size:15px;color:#46515d;margin-top:6px">Register number <strong>${numberText(g.number)}</strong></div></td></tr></table>`;
  const html = page(`${top}
<p style="font-size:15px;line-height:1.6;color:#46515d;margin:22px 0 0">Hi ${esc(g.name)}, you're on the guest list for ${esc(e.title)}. If the QR code won't scan, give your door code <strong>${esc(g.code)}</strong> or register number <strong>${numberText(g.number)}</strong> at the door.</p>
${map ? `<p style="margin:18px 0 0"><a href="${esc(map)}" style="color:#1b75bc;font-size:16px;font-weight:bold">Get directions on Google Maps</a></p>` : ""}
${e.pass_note ? `<p style="font-size:15px;line-height:1.6;margin:16px 0 0">${lines(e.pass_note)}</p>` : ""}
${e.age_limit ? `<p style="font-size:14px;color:#46515d;margin:14px 0 0">This event is for ages ${Number(e.age_limit)} and over.</p>` : ""}`, !png);
  const text = [`Hi ${g.name}, you're on the guest list for ${e.title}.`, whenText(e), place, map && `Directions: ${map}`, `Door code: ${g.code}`,
    `Register number: ${numberText(g.number)}`, e.pass_note, "Schools of Branding"].filter(Boolean).join("\n");
  // Shown in the email itself, and attached as well so it's easy to save.
  const files: Attachment[] = png ? [{ filename: "pass.png", content: png, contentType: "image/png", cid: "pass" }, { filename: `pass-${numberText(g.number)}.png`, content: png, contentType: "image/png" }]
    : [{ filename: "qr.png", content: await QRCode.toBuffer(g.code, { width: 520, margin: 2, errorCorrectionLevel: "M" }), contentType: "image/png", cid: "qr" }];
  await send(g.email, `Your entry pass for ${e.title}`, html, text, files);
}

export const sendAnnouncement = (g: Row, e: Row, subject: string, message: string) =>
  send(g.email, subject, page(`<h1 style="font-size:26px;margin:0 0 6px">${esc(subject)}</h1>
<p style="font-size:15px;color:#46515d;margin:0 0 22px">${esc(e.title)} · ${esc(whenText(e))}</p>
<div style="background:#fff;border-radius:18px;padding:22px;text-align:left;font-size:16px;line-height:1.6">Hi ${esc(g.name)},<br><br>${lines(message)}</div>`),
  `Hi ${g.name},\n\n${message}\n\n${e.title}\nSchools of Branding`);

/** A contact form message, sent to the business inbox. Pressing Reply there answers the visitor. */
export const sendContact = (m: { name: string; email: string; phone: string | null; message: string }) =>
  send(process.env.CONTACT_EMAIL || "schoolsofbranding.info@gmail.com", `Website message from ${m.name}`,
    page(`<h1 style="font-size:26px;margin:0 0 18px">New message from the website</h1>
<div style="background:#fff;border-radius:18px;padding:22px;text-align:left;font-size:16px;line-height:1.6"><strong>${esc(m.name)}</strong><br>
<a href="mailto:${esc(m.email)}" style="color:#1b75bc">${esc(m.email)}</a>${m.phone ? `<br>${esc(m.phone)}` : ""}<br><br>${lines(m.message)}</div>
<p style="font-size:14px;color:#46515d;margin:18px 0 0">Reply to this email to answer ${esc(m.name)}.</p>`),
    `${m.name}\n${m.email}${m.phone ? `\n${m.phone}` : ""}\n\n${m.message}`, [], { name: m.name, address: m.email });

/**
 * Invites and password resets. Written like a normal letter with one visible link, and the same words
 * in both versions: a short note with a big button looks like phishing and lands in spam.
 */
export function sendLink(to: string, subject: string, before: string[], url: string, after: string[]) {
  const sign = ["Schools of Branding", "Phone: 070 732 3331"];
  const p = (inner: string) => `<p style="margin:0 0 16px">${inner}</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:20px;color:#141b24;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6"><div style="max-width:560px">
${before.map((x) => p(esc(x))).join("\n")}
${p(`<a href="${esc(url)}" style="color:#1b75bc;word-break:break-all">${esc(url)}</a>`)}
${after.map((x) => p(esc(x))).join("\n")}
${p(sign.map(esc).join("<br>"))}
</div></body></html>`;
  return send(to, subject, html, [...before, url, ...after, sign.join("\n")].join("\n\n"));
}
