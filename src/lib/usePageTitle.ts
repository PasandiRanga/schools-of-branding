import { useEffect } from "react";

const SITE = "Schools of Branding";
const DEFAULT_DESC =
  "Schools of Branding offers practical workshops and programmes in branding, marketing, content creation, social media and packaging design for budding entrepreneurs.";

function setMeta(selector: string, attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = content;
}

/** Sets the browser tab title and the page description (used by Google and link previews). */
export function setPageMeta(title: string | null, description?: string | null) {
  const full = title ? `${title} | ${SITE}` : `${SITE} | Learn the craft of building brands`;
  const desc = (description || DEFAULT_DESC).replace(/\s+/g, " ").trim().slice(0, 300);
  document.title = full;
  setMeta('meta[name="description"]', "name", "description", desc);
  setMeta('meta[property="og:title"]', "property", "og:title", full);
  setMeta('meta[property="og:description"]', "property", "og:description", desc);
}

/** For pages whose title depends on loaded data (a programme, a ticket). */
export function usePageTitle(title: string | null | undefined, description?: string | null) {
  useEffect(() => {
    if (title === undefined) return; // still loading: keep whatever is there
    setPageMeta(title, description);
  }, [title, description]);
}

/** Titles for fixed pages. Pages not listed here set their own with usePageTitle. */
export const STATIC_TITLES: Record<string, [string | null, string?]> = {
  "/": [null],
  "/programmes": ["Programmes", "Practical programmes in branding, marketing, content, social media and packaging design. Online and in person in Sri Lanka."],
  "/events": ["Events", "Upcoming and past Schools of Branding events: dates, places and prices."],
  "/mentors": ["Mentors", "Meet the founders and mentors who teach at Schools of Branding."],
  "/about": ["About us", "Why we started Schools of Branding, and how we teach budding entrepreneurs to build brands."],
  "/pricing": ["Pricing", "Invite Schools of Branding to run a branding workshop or programme for your school, company or community."],
  "/contact": ["Contact us", "Questions about a programme, a workshop for your team, or partnering with us? Get in touch."],
  "/login": ["Log in"],
  "/signup": ["Create your account"],
  "/reset-password": ["Reset your password"],
  "/account": ["My account"],
  "/passes": ["My passes"],
  "/payment/return": ["Payment"],
  "/terms": ["Terms of service"],
  "/privacy": ["Privacy policy"],
  "/refunds": ["Refund and cancellation policy"],
};
