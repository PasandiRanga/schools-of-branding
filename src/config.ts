/**
 * Customer accounts and online booking. While this is false, admins register customers
 * themselves (Admin area > Events > Customers) and the public site asks people to get in touch.
 * To bring online booking back, set this to true and run the "grant" line at the bottom of
 * supabase/migrations/20261226000010_customer_registrations.sql.
 */
export const ONLINE_BOOKING: boolean = false;

/** While this is false, the live pages are home and those in src/pages/LivePages.tsx. Set it to true to bring back the older pages (accounts, pricing, about, policies). */
export const PAGES_ON: boolean = false;

/** The reviews in TESTIMONIALS (src/data/content.ts) are placeholders. Put real ones in, with permission, before setting this to true. */
export const SHOW_REVIEWS: boolean = false;

/** Links to a page that is switched off lead to the contact page instead. */
export const pageLink = (to: string) => (!PAGES_ON && to.startsWith("/pricing") ? "/contact" : to);
