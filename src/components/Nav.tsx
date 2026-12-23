import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { NAV_LINKS } from "../data/content";
import { useAuth } from "../lib/auth";

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, isAdmin, signOut } = useAuth();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // close the mobile menu whenever the route changes
  useEffect(() => setOpen(false), [pathname]);

  // leave protected pages first, so their login guard doesn't fire on sign-out
  const logout = () => {
    navigate("/");
    signOut();
  };

  return (
    <header className={`nav ${scrolled ? "scrolled" : ""}`}>
      <div className="container nav__inner">
        <Link to="/" className="brand" aria-label="Schools of Branding home">
          <img src="/brand/logo-transparent.png" alt="Schools of Branding" />
        </Link>

        <nav className="nav__links" aria-label="Primary">
          {NAV_LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) => (isActive ? "is-active" : "")}
              end={l.to === "/"}
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="nav__actions">
          {user ? (
            <>
              {isAdmin && (
                <Link to="/admin" className="nav__login">
                  Admin
                </Link>
              )}
              <Link to="/account" className="btn btn-primary btn-sm">
                My tickets
              </Link>
            </>
          ) : (
            <>
              <Link to="/login" className="nav__login">
                Log in
              </Link>
              <Link to="/signup" className="btn btn-primary btn-sm">
                Create account
              </Link>
            </>
          )}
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
        {NAV_LINKS.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.to === "/"}
            className={({ isActive }) => (isActive ? "is-active" : "")}
          >
            {l.label}
          </NavLink>
        ))}
        {user ? (
          <>
            {isAdmin && <Link to="/admin">Admin</Link>}
            <button type="button" onClick={logout} className="linklike-plain" style={{ textAlign: "left" }}>
              Log out
            </button>
            <Link to="/account" className="btn btn-primary">
              My tickets
            </Link>
          </>
        ) : (
          <>
            <Link to="/login">Log in</Link>
            <Link to="/signup" className="btn btn-primary">
              Create account
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
