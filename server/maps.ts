/** Google Maps helpers shared by the server and the website. None of them need a Google key. */
type Place = { online?: boolean; location?: string | null; map_url?: string | null };

/** Only real Google Maps links are accepted, because guests are sent to them. */
export function isMapUrl(text: string) {
  try {
    const u = new URL(text);
    if (u.protocol !== "https:" || u.username || u.port) return false;
    const google = /^(www\.|maps\.)?google\.(com|lk)$/.test(u.hostname);
    return u.hostname === "maps.app.goo.gl" || (u.hostname === "goo.gl" && u.pathname.startsWith("/maps/")) || (google && (u.pathname.startsWith("/maps") || u.hostname.startsWith("maps.")));
  } catch {
    return false;
  }
}
/** What to open for directions: the exact link if one was added, otherwise a search for the address. */
export const mapLink = (e: Place) =>
  e.online ? null : e.map_url || (e.location ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}` : null);

/** The small map shown inside the admin area. Uses the exact pin when the link contains one. */
export function mapEmbed(e: Place) {
  if (e.online) return null;
  const pin = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(e.map_url ?? "") ?? /[@=](-?\d+\.\d+),(-?\d+\.\d+)/.exec(e.map_url ?? "");
  const find = pin ? `${pin[1]},${pin[2]}` : e.location?.trim();
  return find ? `https://www.google.com/maps?q=${encodeURIComponent(find)}&z=16&output=embed` : null;
}
