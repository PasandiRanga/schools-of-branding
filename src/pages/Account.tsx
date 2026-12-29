import { ONLINE_BOOKING } from "../config";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase, errorMessage } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useMyBookings, type MyBooking } from "../lib/useMyBookings";
import { bookingBadge, bookingStatusLabel, formatDateTime, formatLKR, hasEnded, holdExpired } from "../lib/format";

export default function Account() {
  const { user, profile, isAdmin, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const { rows, error } = useMyBookings();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [news, setNews] = useState(false);
  const [saved, setSaved] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setName(profile?.full_name ?? "");
    setPhone(profile?.phone ?? "");
    setNews(profile?.marketing_opt_in ?? false);
  }, [profile]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: name.trim(), phone: phone.trim(), marketing_opt_in: news })
      .eq("id", user!.id);
    setSaved(error ? { ok: false, text: errorMessage(error) } : { ok: true, text: "Saved." });
    if (!error) refreshProfile();
  }

  const upcoming = rows?.filter((r) => r.programmes && !hasEnded(r.programmes)) ?? [];
  const past = rows?.filter((r) => !upcoming.includes(r)) ?? [];

  return (
    <div className="app-page container app-page--mid">
      <div className="app-head">
        <div>
          <h1 className="app-title">My account</h1>
          <p className="app-sub">Hi {profile?.full_name || "there"}. {ONLINE_BOOKING ? "See the programmes you've joined and keep your details up to date." : "Keep your details up to date."}</p>
        </div>
        <div className="row">
          {ONLINE_BOOKING && <Link to="/passes" className="btn btn-md btn-primary">My passes</Link>}
          {isAdmin && <Link to="/admin" className="btn btn-md btn-outline">Admin area</Link>}
          <button type="button" className="btn btn-md btn-soft" onClick={() => { navigate("/"); signOut(); }}>
            Log out
          </button>
        </div>
      </div>

      {!ONLINE_BOOKING && !isAdmin && (
        <div className="alert alert-info">Your account doesn't have staff access yet. Ask an admin to add your email.</div>
      )}
      {ONLINE_BOOKING && <h2 className="account-h">Programmes I've joined</h2>}
      {!ONLINE_BOOKING ? null : rows === null ? (
        <p className="muted">Loading…</p>
      ) : error ? (
        <div className="empty">We couldn't load your programmes. Please refresh in a moment.</div>
      ) : rows.length === 0 ? (
        <div className="empty">
          <p>You haven't joined a programme yet.</p>
          <Link to="/programmes#upcoming" className="btn btn-md btn-primary" style={{ marginTop: "1rem" }}>Find a programme</Link>
        </div>
      ) : (
        <>
          {upcoming.length > 0 ? <BookingList rows={upcoming} /> : <div className="empty">Nothing upcoming.</div>}
          {past.length > 0 && (
            <>
              <h3 style={{ fontSize: "1.15rem", margin: "1.8rem 0 0.9rem" }}>Past</h3>
              <BookingList rows={past} />
            </>
          )}
        </>
      )}

      <form className="card" style={{ marginTop: "2.4rem" }} onSubmit={saveProfile}>
        <h2>Profile details</h2>
        {saved && <div className={`alert ${saved.ok ? "alert-ok" : "alert-error"}`} role="status">{saved.text}</div>}
        <div className="field-row">
          <div className="field">
            <label htmlFor="n">Full name</label>
            <input id="n" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ph">Mobile number</label>
            <input id="ph" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>
        <p className="muted small" style={{ marginBottom: "1rem" }}>Email: {profile?.email}</p>
        {ONLINE_BOOKING && (
          <label className="checkbox">
            <input type="checkbox" checked={news} onChange={(e) => setNews(e.target.checked)} />
            <span>Email me about new programmes and free sessions.</span>
          </label>
        )}
        <div className="row" style={{ marginTop: "1.2rem" }}>
          <button className="btn btn-md btn-primary">Save details</button>
          <Link className="btn btn-md btn-soft" to="/reset-password">Change password</Link>
        </div>
      </form>
    </div>
  );
}

function BookingList({ rows }: { rows: MyBooking[] }) {
  return (
    <div className="booking-list">
      {rows.map((r) => {
        const p = r.programmes;
        const ended = p ? hasEnded(p) : false;
        return (
          <div className="card booking-item" key={r.id} style={{ marginTop: 0 }}>
            <div>
              <span className={`badge ${bookingBadge(r)}`}>{r.checked_in_at ? "Attended" : bookingStatusLabel(r)}</span>
              <h3 style={{ marginTop: "0.5rem" }}>{p?.title ?? "Programme"}</h3>
              <p className="muted small">
                {p ? `${formatDateTime(p.starts_at)} · ` : ""}{formatLKR(r.amount_lkr)}
              </p>
            </div>
            {ended && p && p.status === "published" ? (
              <Link className="btn btn-md btn-outline" to={`/programmes/${p.slug}`}>See the event</Link>
            ) : r.status === "confirmed" && r.ticket_code ? (
              <Link className="btn btn-md btn-primary" to={`/ticket/${r.ticket_code}`}>View pass</Link>
            ) : holdExpired(r) && p ? (
              <Link className="btn btn-md btn-outline" to={`/programmes/${p.slug}`}>Book again</Link>
            ) : (
              <Link className="btn btn-md btn-outline" to={`/bookings/${r.id}`}>
                {r.status === "pending_payment" ? "Complete payment" : "Details"}
              </Link>
            )}
          </div>
        );
      })}
    </div>
  );
}
