import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { NAV_LINKS } from "../data/content";
import CallButton from "./CallButton";
import { pageLink } from "../config";

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // close the mobile menu whenever the route changes
  useEffect(() => setOpen(false), [pathname, hash]);

  const links = NAV_LINKS.map((l) => {
    const to = pageLink(l.to);
    const section = to.split("#")[1];
    return (
      <NavLink
        key={l.to}
        to={to}
        end={l.to === "/"}
        onClick={() => setOpen(false)}
        className={({ isActive }) => (isActive && !section ? "is-active" : "")}
      >
        {l.label}
      </NavLink>
    );
  });
  const button = (cls: string) =>
    <CallButton className={cls} onClick={() => setOpen(false)} label={<span className="nav__call">Contact to register:</span>} />;

  return (
    <header className={`nav ${scrolled ? "scrolled" : ""}`}>
      <div className="container nav__inner">
        <Link to="/" className="brand" aria-label="Schools of Branding home">
          <img src="/brand/logo-transparent.png" alt="Schools of Branding" />
        </Link>

        <nav className="nav__links" aria-label="Primary">
          {links}
        </nav>

        <div className="nav__actions">
          {button("btn-primary btn-sm")}
          <button
            className="nav__toggle"
            aria-label="Toggle menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <div className={`nav__mobile ${open ? "open" : ""}`}>
        {links}
        {button("btn-primary")}
      </div>
    </header>
  );
}
