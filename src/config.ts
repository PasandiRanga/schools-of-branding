/**
 * Customer accounts and online booking. While this is false, admins register customers
 * themselves (Admin area > Events > Customers) and the public site asks people to get in touch.
 * To bring online booking back, set this to true and run the "grant" line at the bottom of
 * supabase/migrations/20261226000010_customer_registrations.sql.
 */
export const ONLINE_BOOKING: boolean = false;

/** While this is false, only the home page and the admin area are live. Set it to true to bring the other pages back. */
export const PAGES_ON: boolean = false;

/** The numbers in STATS (src/data/content.ts) are placeholders. Put the real ones in before setting this to true. */
export const SHOW_STATS: boolean = false;

/** The reviews in TESTIMONIALS (src/data/content.ts) are placeholders. Put real ones in, with permission, before setting this to true. */
export const SHOW_REVIEWS: boolean = false;

/** Where the home page's links lead. With the other pages off, they go to a section or open the message box. */
export const pageLink = (to: string) => {
  if (to === "/events") return "/#events"; // always a section of the home page
  if (PAGES_ON) return to;
  if (to === "/programmes" || to === "/mentors" || to === "/about") return `/#${to.slice(1)}`;
  return to === "/" ? to : "/#message";
};
