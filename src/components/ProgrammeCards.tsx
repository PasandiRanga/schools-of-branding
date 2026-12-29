import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { photoOf, type Programme } from "../event/api";
import { ProgrammeIcon } from "./ProgrammeIcon";

const TINTS = ["blue", "yellow", "sky", "sun", "yellow", "blue"];

/** What we teach, as edited in the admin area. The home page shows the first few; `page` shows all. `list` is null while loading. */
export default function ProgrammeCards({ list, failed, onOpen, page = false }: { page?: boolean; list: Programme[] | null; failed: boolean; onOpen: (p: Programme) => void }) {
  return (
    <section className="section section--band" id="programmes">
      <div className="container">
        {!page && (
          <div className="prog__head">
            <div className="section-head"><h2>Pick a <span className="hl">programme</span></h2></div>
          </div>
        )}
        {!list && !failed ? (
          <div className="prog__grid" aria-busy="true" aria-label="Loading programmes">{[0, 1].map((i) => <div key={i} className="prog-card prog-card--wait" />)}</div>
        ) : !list?.length ? (
          <p className="events__none">{failed ? "Our programmes couldn't be loaded. Refresh the page, or call us." : "New programmes are coming soon. Call us to hear about them first."}</p>
        ) : (
          <div className="prog__grid">
            {(page ? list : list.slice(0, 4)).map((p, i) => (
              <article className="prog-card prog-card--open" key={p.id} style={{ background: `var(--tint-${TINTS[i % TINTS.length]})` }}>
                <span className="prog-card__media">{photoOf(p) && <img src={photoOf(p)!} alt="" loading="lazy" />}</span>
                <span className="prog-card__icon"><ProgrammeIcon name={p.icon} /></span>
                <h3>{p.title}</h3>
                <p>{p.summary}</p>
                <button type="button" className="prog-card__tag" onClick={() => onOpen(p)} aria-label={`See course details for ${p.title}`}>See course details <ArrowRight size={15} style={{ display: "inline", verticalAlign: "-2px" }} /></button>
              </article>
            ))}
          </div>
        )}
        {!page && list && list.length > 0 && <Link to="/programmes" className="btn btn-lg btn-outline events__all">See all programmes</Link>}
      </div>
    </section>
  );
}
