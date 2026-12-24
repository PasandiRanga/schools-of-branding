import type { Enums } from "./database.types";

const TZ = "Asia/Colombo";

export const formatLKR = (n: number) =>
  n === 0 ? "Free" : `LKR ${Number(n).toLocaleString("en-LK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" });

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" });

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

/** ISO -> value for <input type="datetime-local"> in Sri Lanka time. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}`;
}

/** <input type="datetime-local"> value (Sri Lanka time, UTC+05:30) -> ISO. */
/** "2027-01-16T19:00" (or with seconds) in Sri Lanka time → ISO string. Returns null for anything unreadable. */
export const fromLocalInput = (v: string) => {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2})?/.exec(v?.trim() ?? "");
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}${m[3] ?? ":00"}+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export const MODE_LABEL: Record<Enums<"programme_mode">, string> = {
  online: "Online",
  in_person: "In person",
  hybrid: "Online & in person",
};

export const STATUS_LABEL: Record<Enums<"booking_status">, string> = {
  pending_payment: "Awaiting payment",
  pending_approval: "Payment being checked",
  confirmed: "Confirmed",
  rejected: "Payment rejected",
  cancelled: "Cancelled",
};

/** How long an unpaid booking keeps its seat. Must match seats_taken() in the database. */
export const HOLD_MS = { payhere: 30 * 60e3, bank_transfer: 48 * 3600e3 } as const;

type HoldInfo = { status: Enums<"booking_status">; payment_method: Enums<"payment_method">; created_at: string };

/** An unpaid booking whose seat hold has run out. The database already stops counting it. */
export const holdExpired = (b: HoldInfo) =>
  b.status === "pending_payment" &&
  b.payment_method !== "free" &&
  Date.now() - new Date(b.created_at).getTime() > HOLD_MS[b.payment_method];

/** When the hold ends (null for anything that isn't an unpaid hold). */
export const holdEndsAt = (b: HoldInfo) =>
  b.status === "pending_payment" && b.payment_method !== "free"
    ? new Date(new Date(b.created_at).getTime() + HOLD_MS[b.payment_method])
    : null;

/** Status text, with lapsed holds shown as expired instead of "Awaiting payment". */
export const bookingStatusLabel = (b: HoldInfo) => (holdExpired(b) ? "Hold expired" : STATUS_LABEL[b.status]);

export const bookingBadge = (b: HoldInfo) =>
  holdExpired(b)
    ? "badge-grey"
    : b.status === "confirmed"
    ? "badge-green"
    : b.status === "pending_approval"
    ? "badge-blue"
    : b.status === "pending_payment"
    ? "badge-yellow"
    : b.status === "rejected"
    ? "badge-red"
    : "badge-grey";

export const METHOD_LABEL: Record<Enums<"payment_method">, string> = {
  free: "Free",
  payhere: "Card (PayHere)",
  bank_transfer: "Bank transfer",
};

export const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** True once a programme is over. Without an end time, it counts as over 6 hours after it starts. */
export const hasEnded = (p: { starts_at: string; ends_at: string | null }) =>
  (p.ends_at ? new Date(p.ends_at).getTime() : new Date(p.starts_at).getTime() + 6 * 3600e3) < Date.now();
