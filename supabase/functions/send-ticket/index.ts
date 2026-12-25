// Emails a confirmed booking's ticket (code + QR) to the attendee.
//
// Callers:
//  * the bookings trigger (pg_net) with header x-webhook-secret (secret lives in Vault)
//  * a signed-in admin or the ticket owner, to resend ({ booking_id, resend: true })
// Without `resend`, a ticket that was already emailed is skipped, so retries never double-send.
//
// Secrets: RESEND_API_KEY, TICKET_FROM_EMAIL (e.g. "Schools of Branding <tickets@yourdomain.lk>"), SITE_URL
import { createClient } from "npm:@supabase/supabase-js@2";
import QRCode from "npm:qrcode@1.5.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), {
    auth: { persistSession: false },
  });

  try {
    const body = await req.json().catch(() => ({}));
    const bookingId: string | undefined = body.booking_id;
    if (!bookingId) return json({ error: "Missing booking_id" }, 400);

    // --- authenticate the caller
    let resend = false;
    const secret = req.headers.get("x-webhook-secret");
    if (secret) {
      const { data: ok } = await admin.rpc("verify_webhook_secret", { p_secret: secret });
      if (!ok) return json({ error: "Forbidden" }, 403);
    } else {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: userData } = await admin.auth.getUser(token);
      const user = userData?.user;
      if (!user) return json({ error: "Please log in." }, 401);
      const { data: b } = await admin.from("bookings").select("user_id").eq("id", bookingId).maybeSingle();
      const { data: me } = await admin.from("profiles").select("role").eq("id", user.id).single();
      if (!b || (b.user_id !== user.id && me?.role !== "admin")) return json({ error: "Forbidden" }, 403);
      resend = body.resend === true;
    }

    // --- load the ticket
    const { data: booking } = await admin
      .from("bookings")
      .select(
        "id, user_id, status, ticket_code, ticket_emailed_at, payment_method, amount_lkr, programme_id, " +
          "programmes(title, starts_at, ends_at, mode, venue)",
      )
      .eq("id", bookingId)
      .maybeSingle();
    if (!booking) return json({ error: "Booking not found" }, 404);
    if (booking.status !== "confirmed" || !booking.ticket_code) {
      return json({ error: "Booking is not confirmed" }, 409);
    }
    if (booking.ticket_emailed_at && !resend) return json({ skipped: "already emailed" });

    const apiKey = Deno.env.get("RESEND_API_KEY");
    const siteUrl = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
    if (!apiKey || !siteUrl) {
      console.warn("send-ticket: RESEND_API_KEY / SITE_URL not set; ticket not emailed", { bookingId });
      return json({ skipped: "email not configured" });
    }

    const [{ data: profile }, { data: priv }] = await Promise.all([
      admin.from("profiles").select("full_name, email").eq("id", booking.user_id).single(),
      admin.from("programme_private").select("meeting_link").eq("programme_id", booking.programme_id).maybeSingle(),
    ]);
    if (!profile?.email) return json({ error: "Attendee has no email" }, 409);

    // deno-lint-ignore no-explicit-any
    const p = booking.programmes as any;
    const ticketUrl = `${siteUrl}/ticket/${booking.ticket_code}`;
    const qrDataUrl: string = await QRCode.toDataURL(ticketUrl, {
      margin: 1,
      width: 320,
      color: { dark: "#0E4E86", light: "#FFFFFF" },
    });
    const qrBase64 = qrDataUrl.split(",")[1];

    const where = p.mode === "online"
      ? "Online"
      : p.mode === "hybrid"
      ? `${esc(p.venue || "Venue to be announced")} (or online)`
      : esc(p.venue || "Venue to be announced");
    const meeting = priv?.meeting_link && p.mode !== "in_person"
      ? `<p style="margin:16px 0 0"><strong>Join online:</strong> <a href="${esc(priv.meeting_link)}">${esc(priv.meeting_link)}</a></p>`
      : "";

    const html = `<!doctype html><html><body style="margin:0;background:#F6F2E9;font-family:Arial,Helvetica,sans-serif;color:#141B24">
  <div style="max-width:560px;margin:0 auto;padding:28px 16px">
    <div style="background:#fff;border-radius:20px;overflow:hidden;border:1px solid #e8e1d0">
      <div style="background:#1B75BC;color:#fff;padding:22px 26px">
        <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.85">Schools of Branding · Ticket</div>
        <div style="font-size:24px;font-weight:700;margin-top:6px">${esc(p.title)}</div>
      </div>
      <div style="padding:24px 26px">
        <p style="margin:0 0 14px">Hi ${esc(profile.full_name || "there")}, you're in! Show this ticket at the door.</p>
        <p style="margin:0"><strong>When:</strong> ${esc(when(p.starts_at))} (Sri Lanka time)</p>
        <p style="margin:6px 0 0"><strong>Where:</strong> ${where}</p>
        ${meeting}
        <div style="text-align:center;margin:24px 0 8px">
          <img src="cid:ticket-qr" width="200" height="200" alt="Ticket QR code" style="display:inline-block">
          <div style="font-family:monospace;font-size:20px;font-weight:700;letter-spacing:.08em;margin-top:10px;color:#0E4E86">${esc(booking.ticket_code)}</div>
        </div>
        <p style="text-align:center;margin:18px 0 0"><a href="${esc(ticketUrl)}" style="display:inline-block;background:#FBC80B;color:#141B24;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">View your ticket</a></p>
      </div>
    </div>
    <p style="font-size:12px;color:#6b6457;text-align:center;margin-top:16px">If the QR image doesn't show, open the ticket link above or quote your code ${esc(booking.ticket_code)}.</p>
  </div></body></html>`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("TICKET_FROM_EMAIL") ?? "Schools of Branding <onboarding@resend.dev>",
        to: [profile.email],
        subject: `Your ticket: ${p.title}`,
        html,
        attachments: [
          { filename: `ticket-${booking.ticket_code}.png`, content: qrBase64, content_id: "ticket-qr" },
        ],
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      console.error("send-ticket: Resend error", res.status, detail);
      return json({ error: "Email provider rejected the message" }, 502);
    }

    await admin.from("bookings").update({ ticket_emailed_at: new Date().toISOString() }).eq("id", booking.id);
    return json({ sent: true });
  } catch (err) {
    console.error("send-ticket failed", err);
    return json({ error: "Could not send ticket" }, 500);
  }
});
