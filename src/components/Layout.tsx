import { lazy, Suspense, useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Nav from "./Nav";
import Footer from "./Footer";
import { PAGES_ON } from "../config";
import { useReveal } from "../hooks/useReveal";
import { setPageMeta, STATIC_TITLES } from "../lib/usePageTitle";

const MessageBox = lazy(() => import("../event/MessageBox"));

export default function Layout() {
  const { pathname, hash, key } = useLocation();
  useReveal(pathname);
  const last = useRef({ pathname: "", key: "", hash: "" });

  // Tab title + description for fixed pages; data pages (programme, ticket, booking) set their own.
  useEffect(() => {
    const fixed = STATIC_TITLES[pathname.replace(/\/+$/, "") || "/"];
    if (fixed && (PAGES_ON || pathname === "/")) setPageMeta(fixed[0], fixed[1]);
    else if (pathname.startsWith("/admin")) setPageMeta("Admin");
    else if (!/^\/(programmes|ticket|bookings|pass)\//.test(pathname)) setPageMeta("Page not found");
  }, [pathname]);

  // New page: start at the top, or at the #section the link points to.
  useEffect(() => {
    const samePage = last.current.pathname === pathname && last.current.key !== key;
    const wasMessage = last.current.pathname === pathname && last.current.hash === "#message";
    last.current = { pathname, key, hash };
    if (hash === "#message" || (wasMessage && !hash)) return; // the message box opens and closes over the page
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    const id = decodeURIComponent(hash.slice(1));
    const go = (behavior: ScrollBehavior) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior });
    if (samePage) {
      const t = setTimeout(() => go("smooth"), 50);
      return () => clearTimeout(t);
    }
    // Lists above the section load a moment later and push it down: hold it in place until the visitor moves.
    go("instant");
    const timer = setInterval(() => go("instant"), 120);
    const stop = () => clearInterval(timer);
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    const end = setTimeout(stop, 2500);
    return () => {
      clearTimeout(end);
      stop();
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [pathname, hash, key]);

  return (
    <>
      <Nav />
      <main>
        <Outlet />
      </main>
      <Footer />
      {hash === "#message" && <Suspense fallback={null}><MessageBox /></Suspense>}
    </>
  );
}
