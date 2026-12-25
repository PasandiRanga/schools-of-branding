import { callFunction } from "./supabase";

type Checkout = { action: string; fields: Record<string, string> };

/**
 * Ask our server to sign the PayHere request for this booking, then post the
 * browser to PayHere's hosted checkout. PayHere confirms the payment to our
 * server (payhere-notify) and sends the user back to /payment/return.
 */
export async function startPayHere(bookingId: string) {
  const { action, fields } = await callFunction<Checkout>("payhere-checkout", { booking_id: bookingId });
  const form = document.createElement("form");
  form.method = "POST";
  form.action = action;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = String(value);
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

/** Short, human-friendly booking reference for bank transfers. */
export const bookingRef = (id: string) => `SOB-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
