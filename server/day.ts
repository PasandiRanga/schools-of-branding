/** Used by the server and the screens, so both agree on when guests can be checked in. */
type Dates = { starts_at?: string | Date | null; ends_at?: string | Date | null };
const day = (d: string | Date) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" }); // 2027-01-16
/** Guests can be checked in all day on the event's day, or on every day from the first to the last. */
export function doorDay(e: Dates, at: Date = new Date()): "none" | "before" | "open" | "after" {
  if (!e.starts_at) return "none";
  const now = day(at);
  return now < day(e.starts_at) ? "before" : now > day(e.ends_at ?? e.starts_at) ? "after" : "open";
}
/** Why guests can't be checked in now. Empty on the event's day. */
export function doorSay(e: Dates): string {
  const long = (d: string | Date) => new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "long", year: "numeric" });
  const s = doorDay(e);
  return s === "none" ? "Set the event date before checking guests in."
    : s === "before" ? `Check in opens on ${long(e.starts_at!)}, the day of the event.`
    : s === "after" ? `Check in closed after ${long(e.ends_at ?? e.starts_at!)}, the day of the event.` : "";
}
