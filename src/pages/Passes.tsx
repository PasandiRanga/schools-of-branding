import { Link } from "react-router-dom";
import { CalendarDays, MapPin, MonitorPlay, QrCode } from "lucide-react";
import { useMyBookings, type MyBooking } from "../lib/useMyBookings";
import { formatDate, formatTime, hasEnded, holdExpired } from "../lib/format";

export default function Passes() {
  const { rows, error } = useMyBookings();
  const passes = rows?.filter((r) => r.status === "confirmed" && r.ticket_code && r.programmes) ?? [];
  const byDate = (a: MyBooking, b: MyBooking) => a.programmes!.starts_at.localeCompare(b.programmes!.starts_at);
  const valid = passes.filter((r) => !hasEnded(r.programmes!) && r.programmes!.status !== "cancelled").sort(byDate);
  const old = passes.filter((r) => !valid.includes(r)).sort(byDate).reverse();
  const waiting = rows?.filter((r) => (r.status === "pending_payment" && !holdExpired(r)) || r.status === "pending_approval") ?? [];

  return (
    <div className="app-page container app-page--mid">
      <div className="app-head">
        <div>
          <h1 className="app-title">My passes</h1>
          <p className="app-sub">Your entry passes for the programmes you've joined. Show the QR code at the door.</p>
        </div>
        <Link to="/account" className="btn btn-plain btn-sm">My account</Link>
      </div>

      {waiting.map((r) => (
        <div className="alert alert-warn" key={r.id}>
          <strong>{r.programmes?.title ?? "Programme"}:</strong>{" "}
          {r.status === "pending_payment" ? "your pass appears here once you've paid." : "we're checking your payment. Your pass appears here once it's approved."}{" "}
          <Link to={`/bookings/${r.id}`}>{r.status === "pending_payment" ? "Complete payment" : "See details"}</Link>
        </div>
      ))}

      {rows === null ? (
        <p className="muted">Loading…</p>
      ) : error ? (
        <div className="empty">We couldn't load your passes. Please refresh in a moment.</div>
      ) : valid.length === 0 ? (
        <div className="empty">
          <p>You have no passes for upcoming programmes.</p>
          <Link to="/programmes#upcoming" className="btn btn-primary btn-sm" style={{ marginTop: "1rem" }}>Find a programme</Link>
        </div>
      ) : (
        <div className="pass-list">{valid.map((r) => <PassCard key={r.id} r={r} />)}</div>
      )}

      {old.length > 0 && (
        <>
          <h2 style={{ fontSize: "1.3rem", margin: "2.2rem 0 1rem" }}>Past passes</h2>
          <div className="pass-list">{old.map((r) => <PassCard key={r.id} r={r} old />)}</div>
        </>
      )}
    </div>
  );
}

function PassCard({ r, old }: { r: MyBooking; old?: boolean }) {
  const p = r.programmes!;
  return (
    <Link to={`/ticket/${r.ticket_code}`} className={`pass${old ? " is-old" : ""}`}>
      <div className="pass__main">
        <h3>{p.title}</h3>
        <div className="facts">
          <div><CalendarDays size={18} /> {formatDate(p.starts_at)}, {formatTime(p.starts_at)}</div>
          {p.mode !== "online" && <div><MapPin size={18} /> {p.venue || "Venue to be announced"}</div>}
          {p.mode !== "in_person" && <div><MonitorPlay size={18} /> Online link inside the pass</div>}
        </div>
      </div>
      <div className="pass__stub">
        <QrCode size={40} aria-hidden="true" />
        <span className="mono">{r.ticket_code}</span>
        <span className="pass__cta">
          {p.status === "cancelled" ? "Programme cancelled" : r.checked_in_at ? "You attended" : old ? "Event ended" : "Open pass"}
        </span>
      </div>
    </Link>
  );
}
