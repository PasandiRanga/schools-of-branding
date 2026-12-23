// PayHere server-to-server payment notification (notify_url).
// Verifies md5sig with the merchant secret; only status_code 2 (success) confirms the booking.
// Called by PayHere, not by users, so there is no JWT: the signature is the authentication.
//
// Secrets: PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET
import { createClient } from "npm:@supabase/supabase-js@2";
import { crypto } from "jsr:@std/crypto@1";
import { encodeHex } from "jsr:@std/encoding@1/hex";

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
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const merchantId = Deno.env.get("PAYHERE_MERCHANT_ID");
  const merchantSecret = Deno.env.get("PAYHERE_MERCHANT_SECRET");
  if (!merchantId || !merchantSecret) {
    console.error("payhere-notify: PayHere secrets are not set");
    return new Response("Not configured", { status: 503 });
  }

  const form = await req.formData().catch(() => null);
  if (!form) return new Response("Bad request", { status: 400 });
  const f = (k: string) => String(form.get(k) ?? "");

  const orderId = f("order_id");
  const amount = f("payhere_amount");
  const currency = f("payhere_currency");
  const statusCode = f("status_code");

  const expected = await md5Upper(
    f("merchant_id") + orderId + amount + currency + statusCode + (await md5Upper(merchantSecret)),
  );
  if (f("merchant_id") !== merchantId || expected !== f("md5sig").toUpperCase()) {
    console.warn("payhere-notify: signature mismatch", { orderId });
    return new Response("Invalid signature", { status: 400 });
  }

  // 0 pending, -1 cancelled, -2 failed, -3 charged back: nothing to confirm.
  if (statusCode !== "2") {
    console.log("payhere-notify: non-success status", { orderId, statusCode, message: f("status_message") });
    return new Response("OK");
  }
  if (currency !== "LKR") {
    console.warn("payhere-notify: unexpected currency", { orderId, currency });
    return new Response("Unexpected currency", { status: 400 });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), {
    auth: { persistSession: false },
  });
  const { error } = await admin.rpc("confirm_payhere_payment", {
    p_order_id: orderId,
    p_payment_id: f("payment_id"),
    p_amount: Number(amount),
  });
  if (error) {
    console.error("payhere-notify: confirm failed", { orderId, error: error.message });
    return new Response("Could not confirm", { status: 500 });
  }
  return new Response("OK");
});
