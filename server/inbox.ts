import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { imapHost, replyAddress } from "./mail.js";

export type Incoming = { key: string; mailId: string; name: string; from: string; body: string; at: string };

/**
 * Finds customers' answers in the business inbox. Every conversation has its own reply address (name+mKEY@gmail.com),
 * so only emails sent to one of those are looked for. Nothing else is opened, and nothing is changed or marked as read.
 */
export async function fetchReplies(keys: string[], known: Set<string>): Promise<Incoming[]> {
  const port = Number(process.env.IMAP_PORT || 993);
  const client = new ImapFlow({
    host: imapHost(), port, secure: port === 993, logger: false,
    auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASS!.replace(/\s/g, "") },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
  });
  client.on("error", (e: Error) => console.error("inbox", e.message)); // without this a dropped connection would stop the server
  const found: Incoming[] = [];
  const address = new Map(keys.map((k) => [replyAddress(k).toLowerCase(), k]));
  await client.connect();
  try {
    // "All mail" also has what was archived. An answer that landed in spam still counts: a stranger can't know the address.
    const boxes = await client.list();
    const use = (flag: string) => boxes.find((b) => b.specialUse === flag)?.path;
    for (const box of new Set([use("\\All") ?? "INBOX", use("\\Junk")].filter(Boolean) as string[])) {
      const lock = await client.getMailboxLock(box, { readOnly: true });
      try {
        const to = [...address.keys()].map((a) => ({ to: a }));
        const uids = (await client.search(to.length > 1 ? { or: to } : to[0], { uid: true })) || [];
        if (!uids.length) continue;
        const wanted: { uid: number; key: string; id: string; files: number }[] = [];
        for await (const m of client.fetch(uids.slice(-60), { uid: true, envelope: true, bodyStructure: true, headers: ["to", "cc", "delivered-to"] }, { uid: true })) {
          const heads = m.headers?.toString().toLowerCase().replace(/\r?\n\s+/g, " ") ?? "";
          const hit = [...address].find(([a]) => heads.includes(a));
          const id = m.envelope?.messageId || `${box}:${m.uid}`;
          if (hit && !known.has(id)) wanted.push({ uid: m.uid, key: hit[1], id, files: attachments(m.bodyStructure) });
        }
        for (const w of wanted) {
          known.add(w.id);
          // The words come before any attachments, so the first part of a big email is enough.
          const m = await client.fetchOne(String(w.uid), { source: { start: 0, maxLength: 400_000 }, internalDate: true }, { uid: true });
          if (!m || !m.source) continue;
          const p = await simpleParser(m.source, { skipImageLinks: true });
          // A designed email with an attachment can come without plain words. On its own, the parser does turn the design into words.
          const text = p.text?.trim() ? p.text : p.html ? (await simpleParser(`Content-Type: text/html; charset=utf-8\r\n\r\n${p.html}`, { skipImageLinks: true })).text : "";
          const from = p.from?.value[0];
          const files = w.files ? `\n\n(${w.files} ${w.files === 1 ? "attachment" : "attachments"}: open the email in Gmail to see ${w.files === 1 ? "it" : "them"})` : "";
          const when = new Date(m.internalDate ?? p.date ?? Date.now());
          found.push({
            key: w.key, mailId: w.id, from: from?.address?.toLowerCase() ?? "", name: (from?.name || from?.address || "Unknown").replace(/\0/g, "").slice(0, 120),
            body: ((newText(text ?? "") || "(No text)").replace(/\0/g, "").slice(0, 10_000) + files).trim(), at: when.toISOString(),
          });
        }
      } finally {
        lock.release();
      }
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
  return found;
}

type Part = { disposition?: string; childNodes?: Part[] };
const attachments = (p?: Part): number => (p?.disposition === "attachment" ? 1 : 0) + (p?.childNodes ?? []).reduce((n, c) => n + attachments(c), 0);

/** Only what the customer wrote, without the copy of our email that their app puts underneath. */
export function newText(text: string) {
  const all = text.replace(/\r\n?/g, "\n").trim();
  const starts = [
    // "On Tue, 29 Dec 2026 at 09:05, Schools of Branding <...> wrote:", also when it is broken over a few lines
    /^[ >]*On [^\n]{4,200}(?:\n[^\n]{0,200}){0,2}?wrote:[ \t]*$/m,
    // The same line in another language still has our name or address in it, and a colon at the end
    /^[^\n]*(?:Schools of Branding|\+m[0-9a-f]{20}@)[^\n]*(?:\n[^\n]{0,120})?:[ \t]*$/m,
    /^-{2,} ?(?:Original Message|Forwarded message)/im,
    /^_{10,}[ \t]*$/m,
    /^\*?From:\*? .*\n\*?(?:Sent|Date|To):/m,
    /^>.*(?:\n>.*)*\s*$/m,
  ];
  const cut = Math.min(all.length, ...starts.map((r) => all.search(r)).filter((i) => i >= 0));
  // Some people write under the copy instead. Then it is better to show everything than to lose their answer.
  return (all.slice(0, cut).trim() || all).replace(/\n(?:Sent from my [^\n]{1,40}|Get Outlook for [^\n]{1,40})\s*$/i, "").trim();
}
