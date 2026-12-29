import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase, errorMessage, type Programme } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import {
  Sparkles,
  Megaphone,
  PenTool,
  Share2,
  Package,
  Rocket,
  Target,
  MessageSquare,
  Heart,
  Users,
  Mail,
  Check,
  Monitor,
  BarChart3,
  ArrowRight,
  Send,
  type LucideIcon,
} from "lucide-react";
import {
  PROGRAMME_DETAILS,
  VALUES,
  MENTORS,
  CONTACT_METHODS,
  PLANS,
} from "../data/content";

const ICONS: Record<string, LucideIcon> = {
  Sparkles,
  Megaphone,
  PenTool,
  Share2,
  Package,
  Rocket,
  Target,
  MessageSquare,
  Heart,
  Users,
  Mail,
};

function Icon({ name, size = 24 }: { name: string; size?: number }) {
  const C = ICONS[name] ?? Sparkles;
  return <C size={size} strokeWidth={2.2} />;
}

/* ---------------- Detailed programmes list ---------------- */
export function ProgrammesList({ open }: { open: Programme[] }) {
  return (
    <section className="section" id="topics">
      <div className="container">
        <div className="section-head" style={{ marginBottom: "2rem" }}>
          <h2 className="reveal">
            What we <span className="hl">teach</span>
          </h2>
          <p className="reveal" data-delay="60">
            The topics our programmes cover. Dates you can book are under Upcoming programmes.
          </p>
        </div>
        <div className="proglist">
        {PROGRAMME_DETAILS.map((p, i) => (
          <article
            className="progrow reveal"
            key={p.title}
            style={{ background: p.tint }}
          >
            <div className={`progrow__media ${i % 2 ? "is-right" : ""}`}>
              <img src={p.img} alt="" loading="lazy" />
            </div>
            <div className="progrow__body">
              <div className="progrow__icon">
                <Icon name={p.icon} />
              </div>
              <h2>{p.title}</h2>
              <div className="progrow__meta">
                <span>
                  <Monitor size={15} /> {p.format}
                </span>
                <span>
                  <BarChart3 size={15} /> {p.level}
                </span>
              </div>
              <p>{p.desc}</p>
              <ul className="progrow__outcomes">
                {p.outcomes.map((o) => (
                  <li key={o}>
                    <Check size={17} strokeWidth={3} /> {o}
                  </li>
                ))}
              </ul>
              {open.some((o) => o.category === p.category) ? (
                <Link to="/programmes#upcoming" className="btn btn-lg btn-primary">
                  See open dates <ArrowRight size={16} />
                </Link>
              ) : (
                <p className="progrow__none">No dates open right now</p>
              )}
            </div>
          </article>
        ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Values grid ---------------- */
export function ValuesGrid() {
  return (
    <section className="section section--band">
      <div className="container">
        <div className="section-head center">
          <h2 className="reveal" data-delay="60">
            How we <span className="hl">teach</span>
          </h2>
        </div>
        <div className="whyus">
          {VALUES.map((v, i) => (
            <div className="feature reveal" key={v.title} data-delay={(i % 4) * 80}>
              <div className="feature__icon">
                <Icon name={v.icon} size={22} />
              </div>
              <h3>{v.title}</h3>
              <p>{v.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Full mentors grid ---------------- */
export function MentorsGrid() {
  return (
    <section className="section">
      <div className="container">
        <div className="people">
          {MENTORS.map((p, i) => (
            <article className="person reveal" key={p.name} data-delay={(i % 3) * 80}>
              <div className="person__photo">
                <img src={p.img} alt={p.name} loading="lazy" />
              </div>
              <div className="person__body">
                <span className="person__role">{p.role}</span>
                <h3>{p.name}</h3>
                <p>{p.bio}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Contact section (methods + form) ---------------- */
const TOPICS = ["A programme", "A free session", "Reserving a physical seat", "Hosting a session", "Partnership", "Payments or refunds", "Something else"];

export function ContactSection() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user, profile } = useAuth();
  const [params] = useSearchParams();
  const askedTopic = params.get("topic");
  const plan = PLANS.find((x) => x.name.toLowerCase() === params.get("plan")?.toLowerCase());
  const starter = plan
    ? `We'd like to host: ${plan.name}
Organisation: 
Topic: 
Preferred date: 
Online or at our venue (where): 
Number of people: `
    : params.get("event")
    ? `I'd like to register for: ${params.get("event")!.slice(0, 150)}
Number of people: `
    : "";
  const initialTopic = TOPICS.find((t) => t.toLowerCase() === askedTopic?.toLowerCase()) ?? "A programme";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    if (String(fd.get("website") ?? "")) return setSent(true); // hidden field only bots fill in
    const msg = {
      name: String(fd.get("name") ?? "").trim(),
      email: String(fd.get("email") ?? "").trim(),
      phone: String(fd.get("phone") ?? "").trim() || null,
      topic: String(fd.get("topic") ?? "") || null,
      message: String(fd.get("message") ?? "").trim(),
    };
    if (msg.message.length < 5) return setError("Please write a little more so we can help.");
    setBusy(true);
    const { error } = await supabase.from("contact_messages").insert(msg);
    setBusy(false);
    if (error) {
      setError(
        /check constraint/i.test(error.message)
          ? "Please check your email address and message."
          : errorMessage(error),
      );
      return;
    }
    setSent(true);
  }

  return (
    <section className="section">
      <div className="container contact">
        <div className="contact__info">
          <div className="section-head">
            <h2 className="reveal" data-delay="60" style={{ fontSize: "var(--fs-h2)" }}>
              Let's talk
            </h2>
            <p className="reveal" data-delay="120" style={{ marginTop: "1.1rem" }}>
              Questions about a programme, reserving a seat, or hosting a session
              for your people? Send us a note and we'll get back to you.
            </p>
          </div>
          <div className="contact__methods">
            {CONTACT_METHODS.map((m, i) => (
              <div className="contact-method reveal" key={m.title} data-delay={i * 70}>
                <div className="contact-method__icon">
                  <Icon name={m.icon} size={20} />
                </div>
                <div>
                  <b>{m.title}</b>
                  <span>{m.detail}</span>
                  <small>{m.sub}</small>
                </div>
              </div>
            ))}
          </div>
        </div>

        <form
          id="message-form"
          className="contact__form reveal"
          data-delay="120"
          onSubmit={onSubmit}
        >
          {sent ? (
            <div className="contact__sent">
              <div className="contact__sent-icon">
                <Check size={30} strokeWidth={3} />
              </div>
              <h3>Thanks, message received!</h3>
              <p>
                We'll reply to you by email soon. In the meantime, feel free to
                browse our programmes.
              </p>
              <Link to="/programmes" className="btn btn-lg btn-accent">
                View programmes
              </Link>
            </div>
          ) : (
            <>
              <h3>Send a message</h3>
              {error && <div className="alert alert-error" role="alert">{error}</div>}
              <div className="field">
                <label htmlFor="name">Your name</label>
                <input id="name" name="name" type="text" required maxLength={120} autoComplete="name"
                  defaultValue={profile?.full_name ?? ""} key={`n-${user?.id ?? "guest"}`} placeholder="Jane Founder" />
              </div>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" name="email" type="email" required maxLength={200} autoComplete="email"
                  defaultValue={profile?.email ?? ""} key={`e-${user?.id ?? "guest"}`} placeholder="you@email.com" />
              </div>
              <div className="field">
                <label htmlFor="cphone">Phone (optional)</label>
                <input id="cphone" name="phone" type="tel" maxLength={30} autoComplete="tel"
                  defaultValue={profile?.phone ?? ""} key={`p-${user?.id ?? "guest"}`} placeholder="07X XXX XXXX" />
              </div>
              <div className="field">
                <label htmlFor="topic">I'm interested in</label>
                <select id="topic" name="topic" defaultValue={initialTopic} key={initialTopic}>
                  {TOPICS.map((t) => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="message">Message</label>
                <textarea id="message" name="message" rows={starter ? 8 : 4} required maxLength={4000} defaultValue={starter} key={`m-${starter}`} placeholder="Tell us a little about what you're working on…" />
              </div>
              {/* Bots fill in every field; people never see this one. */}
              <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}>
                <label htmlFor="website">Website</label>
                <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
              </div>
              <button type="submit" className="btn btn-lg btn-primary" disabled={busy}>
                {busy ? "Sending…" : <>Send message <Send size={16} /></>}
              </button>
              <p className="contact__note">
                We usually reply within one working day. See how we handle your details in our{" "}
                <Link to="/privacy">privacy policy</Link>.
              </p>
            </>
          )}
        </form>
      </div>
    </section>
  );
}
