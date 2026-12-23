import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase, errorMessage, type Booking, type Programme } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { bookingBadge, bookingStatusLabel, formatDateTime, formatLKR, holdExpired } from "../lib/format";

type Row = Booking & { programmes: Pick<Programme, "title" | "slug" | "starts_at" | "mode"> | null };

export default function Account() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    setName(profile?.full_name ?? "");
    setPhone(profile?.phone ?? "");
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("bookings")
      .select("*, programmes(title, slug, starts_at, mode)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        const all = (data as Row[]) ?? [];
        // hide cancelled holds that were replaced by another booking for the same programme
        const active = new Set(all.filter((r) => r.status !== "cancelled").map((r) => r.programme_id));
        setRows(all.filter((r) => r.status !== "cancelled" || !active.has(r.programme_id)));
      });
  }, [user]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: phone.trim() }).eq("id", user!.id);
    setSaved(error ? errorMessage(error) : "Saved.");
    refreshProfile();
  }

  const now = Date.now();
  const upcoming = rows?.filter((r) => r.programmes && new Date(r.programmes.starts_at).getTime() > now - 6 * 3600e3) ?? [];
  const past = rows?.filter((r) => !upcoming.includes(r)) ?? [];

  return (
    <div className="app-page container app-page--mid">
      <div className="app-head">
        <div>
          <h1 className="app-title">My tickets</h1>
          <p className="app-sub">Hi {profile?.full_name || "there"}. Your programmes and tickets live here.</p>
        </div>
        <div className="row">
          <Link to="/programmes#upcoming" className="btn btn-primary btn-sm">Find a programme</Link>
          <button type="button" className="btn btn-plain btn-sm" onClick={() => { navigate("/"); signOut(); }}>
            Log out
          </button>
        </div>
      </div>

      {rows === null ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="empty">You haven't joined a programme yet.</div>
      ) : (
        <>
          <BookingList rows={upcoming} empty="Nothing upcoming." />
          {past.length > 0 && (
            <>
              <h2 style={{ fontSize: "1.3rem", margin: "2rem 0 1rem" }}>Past</h2>
              <BookingList rows={past} empty="" />
            </>
          )}
        </>
      )}

      <form className="card" style={{ marginTop: "2.4rem" }} onSubmit={saveProfile}>
        <h2>Your details</h2>
        {saved && <div className="alert alert-ok">{saved}</div>}
        <div className="field-row">
          <div className="field">
            <label htmlFor="n">Full name</label>
            <input id="n" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ph">Mobile number</label>
            <input id="ph" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>
        <p className="muted small" style={{ marginBottom: "1rem" }}>Email: {profile?.email}</p>
        <button className="btn btn-ghost btn-sm">Save details</button>
      </form>
    </div>
  );
}

function BookingList({ rows, empty }: { rows: Row[]; empty: string }) {
  if (rows.length === 0) return empty ? <div className="empty">{empty}</div> : null;
  return (
    <div className="booking-list">
      {rows.map((r) => (
        <div className="card booking-item" key={r.id} style={{ marginTop: 0 }}>
          <div>
            <span className={`badge ${bookingBadge(r)}`}>{bookingStatusLabel(r)}</span>
            <h3 style={{ marginTop: "0.5rem" }}>{r.programmes?.title ?? "Programme"}</h3>
            <p className="muted small">
              {r.programmes ? formatDateTime(r.programmes.starts_at) : ""} · {formatLKR(r.amount_lkr)}
            </p>
          </div>
          {r.status === "confirmed" && r.ticket_code ? (
            <Link className="btn btn-primary btn-sm" to={`/ticket/${r.ticket_code}`}>View ticket</Link>
          ) : holdExpired(r) && r.programmes ? (
            <Link className="btn btn-ghost btn-sm" to={`/programmes/${r.programmes.slug}`}>Book again</Link>
          ) : (
            <Link className="btn btn-ghost btn-sm" to={`/bookings/${r.id}`}>
              {r.status === "pending_payment" ? "Complete payment" : "Details"}
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
