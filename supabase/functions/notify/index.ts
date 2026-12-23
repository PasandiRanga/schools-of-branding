// Sends event emails triggered by the database (pg_net), authenticated with the Vault webhook secret.
//
// Events:
//   { type: "programme_cancelled", programme_id, booking_ids: [...] }  -> emails each affected attendee
//   { type: "contact_message", message_id }                           -> forwards the message to the team
//
// Secrets: RESEND_API_KEY, TICKET_FROM_EMAIL, SITE_URL, CONTACT_INBOX_EMAIL (where enquiries go)
// Without RESEND_API_KEY nothing is sent (the data is still saved and visible in Admin).
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function adminKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const k = JSON.parse(keys).default;
      if (k) return k;
    } catch { /* fall back to the legacy key */ }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Colombo", dateStyle: "full", timeStyle: "short" });

const shell = (title: string, inner: string) => `<!doctype html><html><body style="margin:0;background:#F6F2E9;font-family:Arial,Helvetica,sans-serif;color:#141B24">
  <div style="max-width:560px;margin:0 auto;padding:28px 16px">
    <div style="background:#fff;border-radius:20px;overflow:hidden;border:1px solid #e8e1d0">
      <div style="background:#1B75BC;color:#fff;padding:22px 26px">
        <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.85">Schools of Branding</div>
        <div style="font-size:22px;font-weight:700;margin-top:6px">${esc(title)}</div>
      </div>
      <div style="padding:24px 26px;line-height:1.55">${inner}</div>
    </div>
  </div></body></html>`;

async function send(to: string, subject: string, html: string, replyTo?: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("TICKET_FROM_EMAIL") ?? "Schools of Branding <onboarding@resend.dev>",
      to: [to],
      subject,
      html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
  if (!res.ok) console.error("notify: Resend error", res.status, await res.text());
  return res.ok;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });

  const secret = req.headers.get("x-webhook-secret");
  if (!secret) return json({ error: "Forbidden" }, 403);
  const { data: ok } = await admin.rpc("verify_webhook_secret", { p_secret: secret });
  if (!ok) return json({ error: "Forbidden" }, 403);

  const body = await req.json().catch(() => ({}));
  if (!Deno.env.get("RESEND_API_KEY")) {
    console.warn("notify: RESEND_API_KEY not set; skipped", body?.type);
    return json({ skipped: "email not configured" });
  }
  const siteUrl = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");

  try {
    if (body.type === "programme_cancelled") {
      const { data: prog } = await admin.from("programmes").select("title, starts_at").eq("id", body.programme_id).single();
      const { data: bookings } = await admin
        .from("bookings")
        .select("id, user_id, refund_status, amount_lkr")
        .in("id", body.booking_ids ?? []);
      let sent = 0;
      for (const b of bookings ?? []) {
        const { data: p } = await admin.from("profiles").select("full_name, email").eq("id", b.user_id).single();
        if (!p?.email) continue;
        const refund = b.refund_status === "due"
          ? `<p>You paid LKR ${Number(b.amount_lkr).toLocaleString("en-LK")}. We'll refund it in full and contact you about the details.</p>`
          : "";
        const html = shell(`Cancelled: ${prog?.title ?? "programme"}`, `
          <p>Hi ${esc(p.full_name || "there")},</p>
          <p>We're sorry: <strong>${esc(prog?.title)}</strong> on ${esc(prog ? when(prog.starts_at) : "")} (Sri Lanka time) has been cancelled, so your booking is cancelled too.</p>
          ${refund}
          <p>We'll let you know when we run it again.${siteUrl ? ` You can also <a href="${esc(siteUrl)}/programmes">see other programmes</a>.` : ""}</p>
          <p>If you have any questions, just reply to this email.</p>`);
        if (await send(p.email, `Cancelled: ${prog?.title ?? "your programme"}`, html, Deno.env.get("CONTACT_INBOX_EMAIL") ?? undefined)) sent++;
      }
      return json({ sent });
    }

    if (body.type === "contact_message") {
      const inbox = Deno.env.get("CONTACT_INBOX_EMAIL");
      if (!inbox) return json({ skipped: "CONTACT_INBOX_EMAIL not set" });
      const { data: m } = await admin.from("contact_messages").select("*").eq("id", body.message_id).single();
      if (!m) return json({ error: "Message not found" }, 404);
      const html = shell(`New message: ${m.topic || "General"}`, `
        <p><strong>${esc(m.name)}</strong> &lt;${esc(m.email)}&gt;${m.phone ? ` · ${esc(m.phone)}` : ""}</p>
        <p style="white-space:pre-wrap;background:#F6F2E9;border-radius:12px;padding:14px">${esc(m.message)}</p>
        <p style="font-size:13px;color:#6b6457">Reply to this email to answer them directly.${siteUrl ? ` All messages: <a href="${esc(siteUrl)}/admin/messages">Admin › Messages</a>` : ""}</p>`);
      const ok = await send(inbox, `Website enquiry from ${m.name}${m.topic ? ` (${m.topic})` : ""}`, html, m.email);
      return json({ sent: ok ? 1 : 0 });
    }

    return json({ error: "Unknown event" }, 400);
  } catch (err) {
    console.error("notify failed", err);
    return json({ error: "Could not send" }, 500);
  }
});
