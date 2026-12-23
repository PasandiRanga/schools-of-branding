import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Nav from "./Nav";
import Footer from "./Footer";
import { useReveal } from "../hooks/useReveal";
import { setPageMeta, STATIC_TITLES } from "../lib/usePageTitle";

export default function Layout() {
  const { pathname, hash } = useLocation();
  useReveal(pathname);

  // Tab title + description for fixed pages; data pages (programme, ticket, booking) set their own.
  useEffect(() => {
    const fixed = STATIC_TITLES[pathname.replace(/\/+$/, "") || "/"];
    if (fixed) setPageMeta(fixed[0], fixed[1]);
    else if (pathname.startsWith("/admin")) setPageMeta("Admin");
    else if (!/^\/(programmes|ticket|bookings)\//.test(pathname)) setPageMeta("Page not found");
  }, [pathname]);

  // New page: start at the top, or at the #section the link points to.
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    const id = decodeURIComponent(hash.slice(1));
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 50);
    return () => clearTimeout(t);
  }, [pathname, hash]);

  return (
    <>
      <Nav />
      <main>
        <Outlet />
      </main>
      <Footer />
    </>
  );
}
