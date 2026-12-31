import type { CallField } from "../../server/callfields";
export { doorDay, doorSay } from "../../server/day";

/** "member" looks after guests on every event, "staff" is door staff on their own events. The owner is the one main admin. */
export type Role = "admin" | "member" | "staff";
export type User = { id: string; email: string; name: string; role: Role; owner: boolean };
export type Me = { user: User | null; needsSetup: boolean; mail: boolean; localDb: boolean };
export type Ev = {
  id: string; title: string; status: "draft" | "live" | "cancelled"; starts_at: string | null; ends_at: string | null;
  programme_id: string | null; online: boolean; location: string | null; description: string | null; agenda: string | null;
  pass_note: string | null; age_limit: number | null; price: number; capacity: number | null; image_id: string | null; map_url: string | null;
  guests?: number; checked_in?: number; calls?: number;
  /** The call list format. Empty means the usual fields. */
  call_fields?: CallField[] | null;
};
/** What anyone can see on the home page. */
export type PublicEvent = Pick<Ev, "id" | "title" | "starts_at" | "ends_at" | "programme_id" | "online" | "location" | "map_url" | "description" | "agenda" | "age_limit" | "price" | "image_id"> & { full: boolean; programme: string | null };
/** A course: what is taught. Its dates are events. */
export type Programme = {
  id: string; title: string; live: boolean; summary: string | null; details: string | null; content: string | null; outcomes: string | null;
  level: string | null; duration: string | null; format: string | null; icon: string | null; image_id: string | null; image_url: string | null; events?: number;
};
export type HomeData = { programmes: Programme[]; next: PublicEvent[]; past: PublicEvent[] };
export const lines = (t: string | null) => (t ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
/** What door staff receive. */
export type DoorGuest = {
  id: string; number: number; code: string; name: string; price: number; paid: number;
  checked_in_at: string | null; removed_at: string | null;
};
export type Guest = DoorGuest & {
  event_id: string; email: string | null; phone: string | null; notes: string | null; source: "added" | "import" | "walkin";
  pass_status: "none" | "sent" | "failed"; pass_sent_at: string | null; created_at: string;
  /** Money given back after they were removed. It is not part of `paid`. */
  refunded: number;
  /** Names of the people who registered them and checked them in. Empty for older guests. */
  added_by: string | null; checked_in_by: string | null;
  /** Set when they came from the call list. */
  call: Pick<Call, "id" | "interest" | "in_group" | "last_call" | "extra" | "files"> | null;
  /** Files they had on the call list, kept after they were taken off it. */
  kept_files: (CallFile & { label: string })[];
};
/** Someone to call before an event. Name, phone, email and remark are the guest's own once they are on the guest list. */
export type Call = {
  id: string; guest_id: string | null; guest_number: number | null; guest_removed: boolean; name: string; phone: string | null; email: string | null;
  interest: "yes" | "no" | null; remark: string | null; last_call: string | null; in_group: boolean; added_by: string; created_at: string;
  /** The guest's own price and payments. The price is empty until they are on the guest list. */
  price: number | null; paid: number;
  /** Answers to the fields an admin added to this event, by field id. */
  extra: Record<string, string | null>;
  /** What is in the upload fields, by field id. */
  files: Record<string, CallFile>;
  /** A guest with the same contact but another name, so the team is asked if it is the same person. */
  twin?: Twin | null;
};
export type Twin = { id: string; name: string; number: number; taken: boolean };
export type CallFile = { id: string; name: string; type: string };
/** Opens only for people who are logged in and may see the call list. */
export const fileUrl = (f: CallFile) => `/api/call-files/${f.id}`;
export type Payment = { id: string; amount: number; method: Method; at: string; taken_by: string | null; guest?: string; number?: number; guest_id?: string; phone?: string | null; removed_at?: string | null;
  refunded_at: string | null; refunded_by_name: string | null };
export const METHODS = { cash: "Cash", bank_transfer: "Bank transfer", card: "Card", other: "Other" } as const;
export type Method = keyof typeof METHODS;

export class ApiError extends Error {
  constructor(public status: number, message: string, public data: Record<string, unknown> = {}) {
    super(message);
  }
}
/** Status 0 means the phone couldn't reach the server at all. */
export async function api<T = { ok: true }>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, wait = 30000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method,
      headers: { "x-sob": "1", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(wait),
    });
  } catch {
    throw new ApiError(0, "No connection. Check the internet and try again.");
  }
  const data = await r.json().catch(() => null);
  if (!r.ok || data === null) throw new ApiError(r.status, data?.error ?? "Something went wrong. Please try again.", data ?? {});
  return data as T;
}

export const lkr = (n: number) => `LKR ${Number(n).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
export const due = (g: { price: number; paid: number }) => Math.max(0, Math.round((g.price - g.paid) * 100) / 100);
export const num = (n: number) => String(n).padStart(3, "0");
export const photoOf = (p: Pick<Programme, "image_id" | "image_url">) => (p.image_id ? imageUrl(p.image_id) : p.image_url);
export const imageUrl = (id: string) => `/api/images/${id}`;
export const payState = (g: { price: number; paid: number }): [string, string] =>
  g.price === 0 ? ["Free", ""] : due(g) === 0 ? ["Fully paid", "is-good"] : g.paid > 0 ? ["Part paid", "is-part"] : ["Not paid", "is-bad"];

const TZ = "Asia/Colombo";
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-GB", { timeZone: TZ, ...o });
export const timeOf = (iso: string) => fmt(iso, { hour: "2-digit", minute: "2-digit" });
export const dayOf = (iso: string) => fmt(iso, { day: "numeric", month: "short", year: "numeric" });
/** Runs over more than one day, so the last day has to be shown too. */
const longEvent = (from: string, to: string) => new Date(to).getTime() - new Date(from).getTime() > 18 * 36e5;
export const whenOf = (e: { starts_at: string | null; ends_at: string | null }) =>
  e.starts_at
    ? `${fmt(e.starts_at, { day: "numeric", month: "long", year: "numeric" })} · ${timeOf(e.starts_at)}${e.ends_at ? ` to ${longEvent(e.starts_at, e.ends_at) ? `${fmt(e.ends_at, { day: "numeric", month: "long" })}, ` : ""}${timeOf(e.ends_at)}` : ""}`
    : "Date not set";
/** Only the day, or the first and last day. Used for past events. */
export const daysOf = (e: { starts_at: string | null; ends_at: string | null }) => {
  const long: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
  if (!e.starts_at) return "";
  return e.ends_at && longEvent(e.starts_at, e.ends_at) ? `${fmt(e.starts_at, { day: "numeric", month: "long" })} to ${fmt(e.ends_at, long)}` : fmt(e.starts_at, long);
};
export const placeOf = (e: { online: boolean; location: string | null }) => e.location || (e.online ? "Online" : "");
export const isOver = (e: Pick<Ev, "starts_at" | "ends_at">) => Boolean(e.starts_at) && new Date(e.ends_at ?? new Date(e.starts_at!).getTime() + 6 * 36e5).getTime() < Date.now();
