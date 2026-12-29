import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Images, MapPin } from "lucide-react";
import { supabase, type Programme } from "../lib/supabase";
import { formatDate, hasEnded, MODE_LABEL } from "../lib/format";

const FIRST = 6;

/** Programmes that have already been held. Hidden until there is at least one. */
export default function PastEvents() {
  const [events, setEvents] = useState<Programme[]>([]);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let active = true;
    supabase
      .from("programmes")
      .select("*")
      .eq("status", "published")
      .lt("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: false })
      .then(({ data }) => active && setEvents((data ?? []).filter(hasEnded)));
    return () => {
      active = false;
    };
  }, []);

  if (events.length === 0) return null;
  return (
    <section className="section section--band" id="past">
      <div className="container">
        <div className="section-head" style={{ marginBottom: "1.6rem" }}>
          <h2>Past events</h2>
          <p>See what happened at the sessions we've already held.</p>
        </div>
        <div className="prog-tiles">
          {(all ? events : events.slice(0, FIRST)).map((p) => (
            <PastTile key={p.id} p={p} />
          ))}
        </div>
        {!all && events.length > FIRST && (
          <div style={{ textAlign: "center", marginTop: "1.8rem" }}>
            <button type="button" className="btn btn-lg btn-outline" onClick={() => setAll(true)}>
              Show all {events.length} events
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function PastTile({ p }: { p: Programme }) {
  const cover = p.image_url || p.gallery[0];
  return (
    <Link to={`/programmes/${p.slug}`} className="prog-tile">
      <div className="prog-tile__img">
        {cover ? (
          <img src={cover} alt="" loading="lazy" />
        ) : (
          <div className="prog-tile__ph" aria-hidden="true">
            <span>{p.category || "Schools of Branding"}</span>
          </div>
        )}
      </div>
      <div className="prog-tile__body">
        <div className="row">
          <span className="badge badge-grey">Past event</span>
          <span className="badge badge-blue">{MODE_LABEL[p.mode]}</span>
        </div>
        <h3>{p.title}</h3>
        {p.summary && <p className="prog-tile__meta">{p.summary}</p>}
        <p className="prog-tile__meta row" style={{ gap: "0.4rem" }}>
          <CalendarDays size={16} /> {formatDate(p.starts_at)}
        </p>
        {p.mode !== "online" && p.venue && (
          <p className="prog-tile__meta row" style={{ gap: "0.4rem" }}>
            <MapPin size={16} /> {p.venue}
          </p>
        )}
        <div className="prog-tile__foot">
          <span className="muted small row" style={{ gap: "0.35rem" }}>
            {p.gallery.length > 0 && <><Images size={16} /> {p.gallery.length} photo{p.gallery.length > 1 ? "s" : ""}</>}
          </span>
          <span className="btn btn-lg btn-outline">See the event</span>
        </div>
      </div>
    </Link>
  );
}
