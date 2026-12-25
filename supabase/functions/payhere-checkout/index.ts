// Signs a PayHere checkout request for one of the caller's pending bookings.
// The merchant secret never leaves the server; the browser only gets the signed form fields.
//
// Secrets (Supabase Dashboard > Edge Functions > Secrets):
//   PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET, PAYHERE_MODE ("sandbox" | "live"), SITE_URL
import { createClient } from "npm:@supabase/supabase-js@2";
import { crypto } from "jsr:@std/crypto@1";
import { encodeHex } from "jsr:@std/encoding@1/hex";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const HOLD_MINUTES = 30; // must match seats_taken() in the database

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const md5Upper = async (s: string) =>
  encodeHex(await crypto.subtle.digest("MD5", new TextEncoder().encode(s))).toUpperCase();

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const merchantId = Deno.env.get("PAYHERE_MERCHANT_ID");
    const merchantSecret = Deno.env.get("PAYHERE_MERCHANT_SECRET");
    const siteUrl = Deno.env.get("SITE_URL")?.replace(/\/$/, "");
    const live = Deno.env.get("PAYHERE_MODE") === "live";
    if (!merchantId || !merchantSecret || !siteUrl) {
      return json({ error: "Card payments aren't set up yet. Please choose bank transfer for now." }, 503);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), {
      auth: { persistSession: false },
    });

    // Who is asking?
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: userData } = await admin.auth.getUser(token);
    const user = userData?.user;
    if (!user) return json({ error: "Please log in again." }, 401);

    const { booking_id } = await req.json().catch(() => ({}));
    if (!booking_id) return json({ error: "Missing booking." }, 400);

    const { data: booking } = await admin
      .from("bookings")
      .select("id, user_id, status, payment_method, amount_lkr, payhere_order_id, created_at, programmes(title, slug)")
      .eq("id", booking_id)
      .maybeSingle();

    if (!booking || booking.user_id !== user.id) return json({ error: "Booking not found." }, 404);
    if (booking.status === "confirmed") return json({ error: "This booking is already paid." }, 409);
    if (booking.status !== "pending_payment" || booking.payment_method !== "payhere") {
      return json({ error: "This booking isn't waiting for a card payment." }, 409);
    }
    if (Date.now() - new Date(booking.created_at).getTime() > HOLD_MINUTES * 60_000) {
      return json({ error: "Your seat hold expired. Please click Join again." }, 409);
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, phone, email")
      .eq("id", user.id)
      .single();
    if (!profile?.phone) return json({ error: "Please add your phone number to your account first." }, 400);

    // deno-lint-ignore no-explicit-any
    const programme = booking.programmes as any;
    const amount = Number(booking.amount_lkr).toFixed(2);
    const currency = "LKR";
    const hash = await md5Upper(
      merchantId + booking.payhere_order_id + amount + currency + (await md5Upper(merchantSecret)),
    );
    const [first, ...rest] = (profile.full_name || "Guest").trim().split(/\s+/);

    return json({
      action: live ? "https://www.payhere.lk/pay/checkout" : "https://sandbox.payhere.lk/pay/checkout",
      fields: {
        merchant_id: merchantId,
        return_url: `${siteUrl}/payment/return?booking=${booking.id}`,
        cancel_url: `${siteUrl}/programmes/${programme.slug}?payment=cancelled`,
        notify_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/payhere-notify`,
        order_id: booking.payhere_order_id,
        items: programme.title,
        currency,
        amount,
        first_name: first,
        last_name: rest.join(" ") || "-",
        email: profile.email ?? user.email,
        phone: profile.phone,
        address: "N/A",
        city: "Colombo",
        country: "Sri Lanka",
        custom_1: booking.id,
        hash,
      },
    });
  } catch (err) {
    console.error("payhere-checkout failed", err);
    return json({ error: "Could not start the payment. Please try again." }, 500);
  }
});
