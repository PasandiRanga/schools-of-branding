import { ONLINE_BOOKING } from "../config";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MapPin } from "lucide-react";
import { supabase, type Programme } from "../lib/supabase";
import { formatDate, formatLKR, formatTime, MODE_LABEL } from "../lib/format";

type Seats = Record<string, number | null>;

export function useUpcomingProgrammes() {
  const [programmes, setProgrammes] = useState<Programme[] | null>(null);
  const [seats, setSeats] = useState<Seats>({});
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [{ data, error }, { data: avail }] = await Promise.all([
        supabase
          .from("programmes")
          .select("*")
          .eq("status", "published")
          .gte("starts_at", new Date().toISOString())
          .order("starts_at"),
        supabase.rpc("programme_availability"),
      ]);
      if (!active) return;
      if (error) setError(true);
      setProgrammes(data ?? []);
      setSeats(Object.fromEntries((avail ?? []).map((a) => [a.programme_id, a.seats_left])));
    })();
    return () => {
      active = false;
    };
  }, []);

  return { programmes, seats, error };
}

export function ProgrammeTile({ p, seatsLeft }: { p: Programme; seatsLeft: number | null | undefined }) {
  const full = seatsLeft === 0;
  return (
    <Link to={`/programmes/${p.slug}`} className="prog-tile">
      <div className="prog-tile__img">
        {p.image_url ? (
          <img src={p.image_url} alt="" loading="lazy" />
        ) : (
          <div className="prog-tile__ph" aria-hidden="true">
            <span>{p.category || "Schools of Branding"}</span>
          </div>
        )}
      </div>
      <div className="prog-tile__body">
        <div className="row">
          <span className="badge badge-blue">{MODE_LABEL[p.mode]}</span>
          {p.price_lkr === 0 && <span className="badge badge-yellow">Free</span>}
          {full && <span className="badge badge-red">Fully booked</span>}
          {!full && typeof seatsLeft === "number" && seatsLeft <= 5 && (
            <span className="badge badge-yellow">{seatsLeft} seats left</span>
          )}
        </div>
        <h3>{p.title}</h3>
        {p.summary && <p className="prog-tile__meta">{p.summary}</p>}
        <p className="prog-tile__meta row" style={{ gap: "0.4rem" }}>
          <CalendarDays size={16} /> {formatDate(p.starts_at)} · {formatTime(p.starts_at)}
        </p>
        {p.mode !== "online" && p.venue && (
          <p className="prog-tile__meta row" style={{ gap: "0.4rem" }}>
            <MapPin size={16} /> {p.venue}
          </p>
        )}
        <div className="prog-tile__foot">
          <span className="price">{formatLKR(p.price_lkr)}</span>
          <span className="btn btn-primary btn-sm">{full ? "View" : ONLINE_BOOKING ? "Join" : "Register"}</span>
        </div>
      </div>
    </Link>
  );
}

/** "Upcoming programmes" section, fed by what the admin team publishes. */
export default function UpcomingProgrammes({ programmes, seats, error }: ReturnType<typeof useUpcomingProgrammes>) {
  return (
    <section className="section" id="upcoming">
      <div className="container">
        <div className="app-head">
          <div>
            <h2 style={{ fontSize: "var(--fs-h2)" }}>Upcoming programmes</h2>
          </div>
        </div>
        {programmes === null ? (
          <p className="muted">Loading programmes…</p>
        ) : error ? (
          <div className="empty">We couldn't load programmes right now. Please refresh in a moment.</div>
        ) : programmes.length === 0 ? (
          <div className="empty">No programmes are open for booking right now. New dates will appear here.</div>
        ) : (
          <div className="prog-tiles">
            {programmes.map((p) => (
              <ProgrammeTile key={p.id} p={p} seatsLeft={seats[p.id]} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
