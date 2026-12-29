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

/* ---------- the team's email template, used for everything but the pass ---------- */
const BLUE = "#0063ba", FONT = "Poppins,Montserrat,Helvetica,Arial,sans-serif", LINK = "color:#0063ba;font-weight:bold";
const site = () => (process.env.SITE_URL || "https://www.schoolsofbranding.lk").replace(/\/+$/, "");
const FOLLOW: [icon: string, text: string, url?: string][] = [
  ["facebook", "Schools of Branding", "https://www.facebook.com/schoolsofbranding"],
  ["instagram", "Schools of Branding"],
  ["youtube", "Schools of Branding Official"],
];
const CONTACT: typeof FOLLOW = [
  ["whatsapp", "070 732 3331", "https://wa.me/94707323331"],
  ["email", "schoolsofbranding.info@gmail.com", "mailto:schoolsofbranding.info@gmail.com"],
  ["web", "www.schoolsofbranding.lk", "https://www.schoolsofbranding.lk"],
];
/** The pictures are loaded from the website (public/brand/email), so they add nothing to the size of the email. */
function branded(title: string, inner: string) {
  const pic = (name: string) => `${esc(site())}/brand/email/${name}.png`;
  // Table cells side by side on a computer; on a phone each part goes on its own line.
  const list = (head: string, rows: typeof FOLLOW, width: number) => `<div class="col" style="display:inline-block;vertical-align:middle;width:100%;max-width:${width}px;box-sizing:border-box;padding:0 0 0 14px;border-left:1px solid #ffffff;text-align:left">
<div style="font-size:12px;line-height:18px;font-weight:bold;color:#ffffff;margin:0 0 5px">${head}</div>
<table role="presentation" cellpadding="0" cellspacing="0">${rows.map(([icon, text, url]) => `<tr><td width="24" style="padding:3px 0"><img src="${pic(icon)}" width="16" height="16" alt="" style="display:block;border:0"></td><td style="padding:3px 0;font-size:11px;line-height:16px;color:#ffffff;white-space:nowrap">${url ? `<a href="${url}" style="color:#ffffff;text-decoration:none">${text}</a>` : text}</td></tr>`).join("")}</table></div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title>
<style>@media (max-width:599px){.col{max-width:230px!important;border-left:0!important;padding:0!important;margin:9px 0!important}.body{padding:28px 22px 30px!important}}</style></head>
<body style="margin:0;padding:0;background:#ffffff;color:#141b24;font-family:${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:600px;background:#ffffff" cellpadding="0" cellspacing="0">
<tr><td align="center" style="padding:26px 20px 22px"><a href="https://www.schoolsofbranding.lk"><img src="${pic("logo")}" width="252" height="100" alt="Schools of Branding" style="display:block;border:0;height:auto;font-size:24px;font-weight:bold;color:${BLUE}"></a></td></tr>
<tr><td style="height:13px;line-height:13px;font-size:0;background:${BLUE}">&nbsp;</td></tr>
<tr><td style="height:12px;line-height:12px;font-size:0;background:#ffcc00">&nbsp;</td></tr>
<tr><td class="body" background="${pic("pattern")}" style="background:#ffffff url('${pic("pattern")}') 0 0/300px 300px repeat;padding:36px 60px 40px;font-size:16px;line-height:1.65;text-align:left;color:#141b24;word-break:break-word">
<h1 style="font-size:25px;line-height:1.3;font-weight:bold;color:#000000;margin:0 0 20px">${esc(title)}</h1>
${inner}
</td></tr>
<tr><td align="center" bgcolor="${BLUE}" style="background:${BLUE};padding:20px 10px;font-size:0;text-align:center">
<div class="col" style="display:inline-block;vertical-align:middle;width:100%;max-width:164px;box-sizing:border-box;padding:0 14px 0 0;text-align:left"><img src="${pic("logo-white")}" width="136" alt="Schools of Branding" style="display:block;border:0;height:auto;font-size:16px;color:#ffffff"></div>${list("Follow Us On", FOLLOW, 200)}${list("Contact Us", CONTACT, 216)}
</td></tr></table></td></tr></table></body></html>`;
}
const para = (inner: string) => `<p style="margin:0 0 16px">${inner}</p>`;

export const sendAnnouncement = (g: Row, e: Row, subject: string, message: string) =>
  send(g.email, subject, branded(subject, `${para(`<strong>${esc(e.title)}</strong><br>${esc(whenText(e))}`)}${para(`Hi ${esc(g.name)},`)}${para(lines(message))}`),
    `Hi ${g.name},\n\n${message}\n\n${e.title}\nSchools of Branding`);

export const inbox = () => process.env.CONTACT_EMAIL || "schoolsofbranding.info@gmail.com";
export const imapHost = () => process.env.IMAP_HOST || "imap.gmail.com";
const same = (a: string) => a.trim().toLowerCase().replace(/\+.*@/, "@").replace(/^[^@]+(?=@(gmail|googlemail)\.com$)/, (n) => n.replace(/\./g, ""));
/** Answers can be read when they arrive in the same Gmail account that sends the emails, as that is the one we can open. */
export const canReadReplies = () => mailReady() && same(inbox()) === same(process.env.SMTP_USER!) && (Boolean(process.env.IMAP_HOST) || same(inbox()).endsWith("@gmail.com"));
/** Gmail delivers name+anything@gmail.com to name@gmail.com, so each conversation can have an address of its own. */
export const replyAddress = (key: string) => (canReadReplies() ? inbox().trim().replace(/(\+[^@]*)?@/, `+m${key}@`) : inbox());
/** An admin's answer to a contact form message. If the visitor writes back, it goes to the business inbox. */
export const sendReply = (m: Row, reply: string) =>
  send(m.email, "Reply from Schools of Branding", branded("Reply from Schools of Branding", `${para(lines(reply))}
<div style="margin:26px 0 0;padding:0 0 0 14px;border-left:3px solid #ffcc00;font-size:14px;color:#46515d"><strong>Your message to us</strong><br>${lines(m.message)}</div>`),
    `${reply}\n\nSchools of Branding\n\nYour message to us:\n${m.message}`, [], { name: "Schools of Branding", address: replyAddress(m.reply_key) });

/** A contact form message, sent to the business inbox. Pressing Reply there answers the visitor. */
export const sendContact = (m: { name: string; email: string; phone: string | null; message: string }) =>
  send(inbox(), `Website message from ${m.name}`,
    branded("New message from the website", `${para(`<strong>${esc(m.name)}</strong><br><a href="mailto:${esc(m.email)}" style="${LINK}">${esc(m.email)}</a>${m.phone ? `<br>${esc(m.phone)}` : ""}`)}${para(lines(m.message))}${para(`Reply to this email to answer ${esc(m.name)}.`)}`),
    `${m.name}\n${m.email}${m.phone ? `\n${m.phone}` : ""}\n\n${m.message}`, [], { name: m.name, address: m.email });

/**
 * Invites and password resets. Inside the template it is still written like a normal letter, with the full link
 * showing and the same words in both versions: a short note with a big button looks like phishing and lands in spam.
 */
export const sendLink = (to: string, subject: string, before: string[], url: string, after: string[]) =>
  send(to, subject, branded(subject, [...before.map((x) => para(esc(x))), para(`<a href="${esc(url)}" style="${LINK};word-break:break-all">${esc(url)}</a>`), ...after.map((x) => para(esc(x))), para("Schools of Branding")].join("\n")),
    [...before, url, ...after, "Schools of Branding\nPhone: 070 732 3331"].join("\n\n"));
