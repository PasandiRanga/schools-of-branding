import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, CalendarDays, MapPin } from "lucide-react";
import { mapLink } from "../../server/maps";
import { imageUrl, lkr, whenOf, daysOf, type PublicEvent } from "../event/api";
import CallButton, { CallText } from "./CallButton";

/** Past events shown before "Show all". */
const FIRST = 6;

function EventCard({ e, only, past = false, onProgramme }: { e: PublicEvent; only: boolean; past?: boolean; onProgramme: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const text = [e.description, e.agenda && `Agenda\n${e.agenda}`].filter(Boolean).join("\n\n");
  const long = text.length > 130 || text.split("\n").length > 3;
  const map = past ? null : mapLink(e);
  return (
    <article className={`event-card ${only ? "only" : ""}`}>
      <div className="event-card__poster">
        {e.image_id ? <img src={imageUrl(e.image_id)} alt={`Poster for ${e.title}`} loading="lazy" /> : <span>{e.programme || "Schools of Branding"}</span>}
      </div>
      <div className="event-card__body">
        <h3>{e.title}</h3>
        {e.programme_id && <button type="button" className="event-card__more event-card__prog" onClick={() => onProgramme(e.programme_id!)}><BookOpen size={18} /> {e.programme === e.title ? "See course details" : e.programme}</button>}
        <p className="event-card__line"><CalendarDays size={18} /> <span>{past ? daysOf(e) : whenOf(e)}</span></p>
        {(e.online || e.location) && (
          <p className="event-card__line">
            <MapPin size={18} />
            <span>{e.online ? "Online" : e.location}{map && <a href={map} target="_blank" rel="noreferrer">Get directions</a>}</span>
          </p>
        )}
        {text && <p className={`event-card__text ${long && !open ? "short" : ""}`}>{text}</p>}
        {long && <button type="button" className="event-card__more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : "Read more"}</button>}
        {e.age_limit && !past ? <p className="event-card__text">Ages {e.age_limit} and over.</p> : null}
        {!past && (
          <div className="event-card__foot">
            <span className="event-card__price">{e.price ? lkr(e.price) : "Free"}</span>
            {e.full ? <span className="event-card__full">Fully booked</span> : <CallText className="event-card__call" />}
          </div>
        )}
      </div>
    </article>
  );
}

/** The events admins have published: what's coming up, then what has been held. `next` is null while loading.
    The home page shows only the first upcoming ones and links to the rest. */
export default function UpcomingEvents({ home = false, next, past, failed, onProgramme }: { home?: boolean; next: PublicEvent[] | null; past: PublicEvent[]; failed: boolean; onProgramme: (id: string) => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="section" id="events">
      <div className="container">
        <div className="events">
          <div className="section-head"><h2>Upcoming <span className="hl">events</span></h2></div>
          {next?.length ? (
            <div className="events__grid">{(home ? next.slice(0, 3) : next).map((e) => <EventCard key={e.id} e={e} only={next.length === 1} onProgramme={onProgramme} />)}</div>
          ) : (
            <div className="events__none">
              <p>{failed ? "Our events couldn't be loaded. Refresh the page, or call us." : next ? "New dates are coming soon. Call us and we'll tell you when the next event is planned." : "Loading events…"}</p>
              {(next || failed) && <CallButton className="btn-lg btn-primary" />}
            </div>
          )}
        </div>
        {home && (next?.length || past.length > 0) ? <Link to="/events" className="btn btn-lg btn-outline events__all">See all events</Link> : null}
        {!home && past.length > 0 && (
          <div className="events">
            <div className="section-head"><h2>Past <span className="hl">events</span></h2></div>
            <div className="events__grid">{(all ? past : past.slice(0, FIRST)).map((e) => <EventCard key={e.id} e={e} only={past.length === 1} past onProgramme={onProgramme} />)}</div>
            {past.length > FIRST && !all && (
              <button type="button" className="btn btn-lg btn-outline events__all" onClick={() => setAll(true)}>Show all {past.length} past events</button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
