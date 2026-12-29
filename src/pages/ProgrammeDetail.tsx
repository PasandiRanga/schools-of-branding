import { ONLINE_BOOKING } from "../config";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, Clock, MapPin, MonitorPlay, Users } from "lucide-react";
import Gallery from "../components/Gallery";
import { supabase, errorMessage, type Booking, type Programme } from "../lib/supabase";
import { BUSINESS } from "../data/content";
import { useAuth } from "../lib/auth";
import { startPayHere } from "../lib/payhere";
import { usePageTitle } from "../lib/usePageTitle";
import { hasEnded, formatDate, formatLKR, formatTime, holdExpired, MODE_LABEL, STATUS_LABEL } from "../lib/format";

type Method = "payhere" | "bank_transfer";

export default function ProgrammeDetail() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();

  const [programme, setProgramme] = useState<Programme | null | undefined>(undefined);
  const [seatsLeft, setSeatsLeft] = useState<number | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [method, setMethod] = useState<Method>("payhere");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: p } = await supabase.from("programmes").select("*").eq("slug", slug ?? "").maybeSingle();
    setProgramme(p ?? null);
    if (!p) return;
    const { data: avail } = await supabase.rpc("programme_availability");
    setSeatsLeft(avail?.find((a) => a.programme_id === p.id)?.seats_left ?? null);
    if (user) {
      const { data: b } = await supabase
        .from("bookings")
        .select("*")
        .eq("programme_id", p.id)
        .eq("user_id", user.id)
        .not("status", "in", "(rejected,cancelled)")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      // A lapsed unpaid hold no longer holds a seat: show the normal join options (booking again replaces it).
      setBooking(b && !holdExpired(b) ? b : null);
    } else {
      setBooking(null);
    }
  }, [slug, user]);

  useEffect(() => {
    load();
  }, [load]);

  usePageTitle(
    programme === undefined ? undefined : programme?.title ?? "Programme not found",
    programme ? programme.summary || programme.description?.slice(0, 200) : null,
  );

  if (programme === undefined) {
    return <div className="app-page container"><p className="muted">Loading…</p></div>;
  }
  if (programme === null) {
    return (
      <div className="app-page container">
        <h1 className="app-title">Programme not found</h1>
        <p className="app-sub">It may have been removed. <Link to="/programmes">See all programmes</Link>.</p>
      </div>
    );
  }

  const p = programme;
  const isFree = p.price_lkr === 0;
  const started = new Date(p.starts_at).getTime() <= Date.now();
  const full = seatsLeft === 0;
  const needsPhone = !isFree && method === "payhere" && !profile?.phone;

  async function join() {
    setError(null);
    setBusy(true);
    try {
      if (needsPhone) {
        if (!/^[+0-9 ()-]{9,16}$/.test(phone.trim())) throw new Error("Please enter a valid mobile number.");
        const { error } = await supabase.from("profiles").update({ phone: phone.trim() }).eq("id", user!.id);
        if (error) throw error;
        await refreshProfile();
      }
      const { data: b, error } = await supabase.rpc("book_programme", {
        p_programme_id: p.id,
        ...(isFree ? {} : { p_method: method }),
      });
      if (error) throw error;
      if (b.status === "confirmed" && b.ticket_code) {
        navigate(`/ticket/${b.ticket_code}`);
      } else if (b.payment_method === "payhere") {
        await startPayHere(b.id); // leaves the site
      } else {
        navigate(`/bookings/${b.id}`);
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      load();
    }
  }

  async function continuePayment() {
    if (!booking) return;
    setError(null);
    setBusy(true);
    try {
      await startPayHere(booking.id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function switchToBank() {
    setError(null);
    setBusy(true);
    const { data: b, error } = await supabase.rpc("book_programme", { p_programme_id: p.id, p_method: "bank_transfer" });
    setBusy(false);
    if (error) setError(errorMessage(error));
    else navigate(`/bookings/${b.id}`);
  }

  const next = encodeURIComponent(`/programmes/${p.slug}`);

  if (p.status === "published" && hasEnded(p)) return <PastEvent p={p} booking={booking} />;

  return (
    <div className="app-page container">
      <Link to="/programmes" className="back-link"><ArrowLeft size={16} /> All programmes</Link>
      <div className="pdetail">
        <div>
          {p.image_url && (
            <div className="pdetail__hero"><img src={p.image_url} alt="" /></div>
          )}
          <div className="row">
            <span className="badge badge-blue">{MODE_LABEL[p.mode]}</span>
            {p.category && <span className="badge">{p.category}</span>}
            {p.status === "cancelled" && <span className="badge badge-red">Cancelled</span>}
          </div>
          <h1 className="app-title" style={{ marginTop: "0.9rem" }}>{p.title}</h1>
          {p.summary && <p className="app-sub" style={{ fontSize: "var(--fs-lead)" }}>{p.summary}</p>}
          {p.description && <div className="pdetail__desc">{p.description}</div>}
        </div>

        <aside className="card join-panel">
          <div className="price" style={{ fontSize: "1.8rem" }}>{formatLKR(p.price_lkr)}</div>
          <div className="facts">
            <div><CalendarDays size={18} /> {formatDate(p.starts_at)}</div>
            <div>
              <Clock size={18} /> {formatTime(p.starts_at)}
              {p.ends_at ? ` to ${formatTime(p.ends_at)}` : ""} (Sri Lanka time)
            </div>
            {p.mode !== "in_person" && <div><MonitorPlay size={18} /> Meeting link sent after you register</div>}
            {p.mode !== "online" && <div><MapPin size={18} /> {p.venue || "Venue to be announced"}</div>}
            {p.capacity && (
              <div><Users size={18} /> {full ? "No seats left" : `${seatsLeft ?? p.capacity} of ${p.capacity} seats left`}</div>
            )}
          </div>

          {params.get("payment") === "cancelled" && (
            <div className="alert alert-warn">Payment was cancelled. Your seat is held for a short while, so you can try again.</div>
          )}
          {error && <div className="alert alert-error">{error}</div>}

          {p.status === "cancelled" ? (
            <div className="alert alert-warn">This programme has been cancelled.</div>
          ) : booking ? (
            <ExistingBooking booking={booking} busy={busy} onPay={continuePayment} onBank={switchToBank} />
          ) : started ? (
            <div className="alert alert-info">This programme has already started.</div>
          ) : full ? (
            <div className="alert alert-warn">Fully booked. Follow us for the next intake.</div>
          ) : !ONLINE_BOOKING ? (
            <div className="stack">
              {BUSINESS.phone && (
                <a className="btn btn-lg btn-primary btn-block" href={`tel:${BUSINESS.phone.replace(/\s/g, "")}`}>Call {BUSINESS.phone}</a>
              )}
              <Link
                className={`btn btn-lg btn-block ${BUSINESS.phone ? "btn-outline" : "btn-primary"}`}
                to={`/contact?event=${encodeURIComponent(`${p.title}, ${formatDate(p.starts_at)}`)}#message-form`}
              >
                Register by message
              </Link>
              <p className="small muted">We'll reserve your seat and send you a QR pass to show at the entrance.</p>
            </div>
          ) : !user ? (
            <div className="stack">
              <Link className="btn btn-lg btn-primary btn-block" to={`/login?next=${next}`}>Log in to join</Link>
              <Link className="btn btn-lg btn-outline btn-block" to={`/signup?next=${next}`}>Create an account</Link>
            </div>
          ) : isFree ? (
            <button className="btn btn-lg btn-primary btn-block" onClick={join} disabled={busy}>
              {busy ? "Reserving your seat…" : "Join for free"}
            </button>
          ) : (
            <>
              <div className="method-choice" role="radiogroup" aria-label="Payment method">
                <label className={method === "payhere" ? "is-on" : ""}>
                  <input type="radio" name="method" checked={method === "payhere"} onChange={() => setMethod("payhere")} />
                  <span>
                    <strong>Pay online</strong>
                    <span className="small muted">Visa, Mastercard, eZ Cash and more via PayHere. Pass issued instantly.</span>
                  </span>
                </label>
                <label className={method === "bank_transfer" ? "is-on" : ""}>
                  <input type="radio" name="method" checked={method === "bank_transfer"} onChange={() => setMethod("bank_transfer")} />
                  <span>
                    <strong>Bank transfer</strong>
                    <span className="small muted">Transfer, upload the slip, and we'll confirm your pass.</span>
                  </span>
                </label>
              </div>
              {needsPhone && (
                <div className="field">
                  <label htmlFor="phone">Mobile number (for PayHere)</label>
                  <input id="phone" type="tel" placeholder="07X XXX XXXX" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
              )}
              <button className="btn btn-lg btn-primary btn-block" onClick={join} disabled={busy}>
                {busy ? "Please wait…" : method === "payhere" ? `Pay ${formatLKR(p.price_lkr)}` : "Reserve & get bank details"}
              </button>
              <p className="small muted join-panel__terms">
                By booking you agree to our <Link to="/terms">terms</Link> and{" "}
                <Link to="/refunds">refund policy</Link>.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function PastEvent({ p, booking }: { p: Programme; booking: Booking | null }) {
  const cover = p.image_url || p.gallery[0];
  return (
    <div className="app-page container">
      <Link to="/programmes#past" className="back-link"><ArrowLeft size={16} /> Past events</Link>
      <div className="pdetail">
        <div>
          {cover && <div className="pdetail__hero"><img src={cover} alt="" /></div>}
          <div className="row">
            <span className="badge badge-grey">Past event</span>
            <span className="badge badge-blue">{MODE_LABEL[p.mode]}</span>
            {p.category && <span className="badge">{p.category}</span>}
          </div>
          <h1 className="app-title" style={{ marginTop: "0.9rem" }}>{p.title}</h1>
          {p.summary && <p className="app-sub" style={{ fontSize: "var(--fs-lead)" }}>{p.summary}</p>}
          {p.recap && (
            <>
              <h2 className="pdetail__h">What happened</h2>
              <div className="pdetail__desc">{p.recap}</div>
            </>
          )}
          {p.gallery.length > 0 && (
            <>
              <h2 className="pdetail__h">Photos</h2>
              <Gallery photos={p.gallery} title={p.title} />
            </>
          )}
          {p.description && (
            <>
              <h2 className="pdetail__h">About the programme</h2>
              <div className="pdetail__desc">{p.description}</div>
            </>
          )}
        </div>
        <aside className="card join-panel">
          <h2 style={{ fontSize: "1.3rem" }}>This event has ended</h2>
          <div className="facts">
            <div><CalendarDays size={18} /> {formatDate(p.starts_at)}</div>
            {p.mode !== "in_person" && <div><MonitorPlay size={18} /> Held online</div>}
            {p.mode !== "online" && p.venue && <div><MapPin size={18} /> {p.venue}</div>}
          </div>
          {booking?.checked_in_at && <div className="alert alert-ok">You attended this event.</div>}
          <div className="stack">
            <Link className="btn btn-lg btn-primary btn-block" to="/programmes#upcoming">See upcoming programmes</Link>
            <Link className="btn btn-lg btn-outline btn-block" to="/pricing">Host one like this</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ExistingBooking({ booking, busy, onPay, onBank }: { booking: Booking; busy: boolean; onPay: () => void; onBank: () => void }) {
  if (booking.status === "confirmed" && booking.ticket_code) {
    return (
      <div className="stack">
        <div className="alert alert-ok">You're booked in. See you there!</div>
        <Link className="btn btn-lg btn-primary btn-block" to={`/ticket/${booking.ticket_code}`}>View my pass</Link>
      </div>
    );
  }
  if (booking.status === "pending_payment" && booking.payment_method === "payhere") {
    return (
      <div className="stack">
        <div className="alert alert-info">Your seat is held. Finish paying to get your pass.</div>
        <button className="btn btn-lg btn-primary btn-block" onClick={onPay} disabled={busy}>
          {busy ? "Opening PayHere…" : "Continue to payment"}
        </button>
        <button className="btn btn-lg btn-outline btn-block" onClick={onBank} disabled={busy}>Pay by bank transfer instead</button>
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="alert alert-info">{STATUS_LABEL[booking.status]}</div>
      <Link className="btn btn-lg btn-primary btn-block" to={`/bookings/${booking.id}`}>
        {booking.status === "pending_payment" ? "Bank details & upload slip" : "View booking"}
      </Link>
    </div>
  );
}
