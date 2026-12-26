import { ONLINE_BOOKING, PAGES_ON, pageLink } from "../config";
import { Link } from "react-router-dom";
import { Instagram, Facebook, Linkedin, Youtube, Music2 } from "lucide-react";
import { BUSINESS, NAV_LINKS, SOCIAL_LINKS } from "../data/content";

const SOCIAL = [
  { key: "instagram", label: "Instagram", Icon: Instagram },
  { key: "facebook", label: "Facebook", Icon: Facebook },
  { key: "linkedin", label: "LinkedIn", Icon: Linkedin },
  { key: "youtube", label: "YouTube", Icon: Youtube },
  { key: "tiktok", label: "TikTok", Icon: Music2 },
] as const;

export default function Footer() {
  const social = SOCIAL.filter((s) => SOCIAL_LINKS[s.key]);
  return (
    <footer className="footer">
      <div className="container">
        <div className={`footer__top ${ONLINE_BOOKING ? "" : "footer__top--three"}`}>
          <div className="footer__brand">
            <img src="/brand/logo-white.png" alt="Schools of Branding" />
            <p>
              Practical workshops and programmes in branding, marketing, content
              creation, social media and packaging design for budding
              entrepreneurs ready to start.
            </p>
            {social.length > 0 && (
              <div className="footer__social">
                {social.map(({ key, label, Icon }) => (
                  <a key={key} href={SOCIAL_LINKS[key]} aria-label={label} target="_blank" rel="noreferrer">
                    <Icon size={18} />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="footer__col">
            <h4>Explore</h4>
            {NAV_LINKS.map((l) => (
              <Link key={l.to} to={pageLink(l.to)}>
                {l.label}
              </Link>
            ))}
          </div>

          {ONLINE_BOOKING && (
            <div className="footer__col">
              <h4>Account</h4>
              <Link to="/signup">Create account</Link>
              <Link to="/login">Log in</Link>
              <Link to="/account">My account</Link>
              <Link to="/passes">My passes</Link>
            </div>
          )}

          <div className="footer__col">
            <h4>Get in touch</h4>
            <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
            {BUSINESS.phone && <a href={`tel:${BUSINESS.phone.replace(/\D/g, "").replace(/^0/, "+94")}`}>{BUSINESS.phone}</a>}
            <Link to={pageLink("/contact")}>{PAGES_ON ? "Contact form" : "Send a message"}</Link>
            <Link to={pageLink("/pricing")} state={{ topic: "Hosting a session" }}>Host a session</Link>
          </div>
        </div>

        <div className="footer__bottom">
          <span>© {new Date().getFullYear()} Schools of Branding. All rights reserved.</span>
          {PAGES_ON && (
            <span className="footer__legal">
              <Link to="/terms">Terms</Link>
              <Link to="/privacy">Privacy</Link>
              <Link to="/refunds">Refunds</Link>
            </span>
          )}
        </div>
      </div>
    </footer>
  );
}
