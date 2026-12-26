import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { lines, lkr, photoOf, placeOf, whenOf, type Programme, type PublicEvent } from "../event/api";
import { Modal } from "../event/ui";
import CallButton from "./CallButton";
import "../event/event.css";

/** One programme's course details, with the dates it is being held. */
export default function ProgrammeDetails({ p, events, onClose }: { p: Programme; events: PublicEvent[]; onClose: () => void }) {
  const facts = [["Level", p.level], ["Length", p.duration], ["Format", p.format]].filter((f) => f[1]);
  const dates = events.filter((e) => e.programme_id === p.id);
  return (
    <Modal title={p.title} onClose={onClose}>
      <div className="course">
        {photoOf(p) && <img className="course__photo" src={photoOf(p)!} alt="" />}
        {facts.length > 0 && <dl className="course__facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        <p className="course__text">{p.details || p.summary}</p>
        {p.content && <><h3>Course content</h3><ol>{lines(p.content).map((l, i) => <li key={i}>{l}</li>)}</ol></>}
        {p.outcomes && <><h3>What you'll leave with</h3><ul>{lines(p.outcomes).map((l, i) => <li key={i}><Check size={18} /> <span>{l}</span></li>)}</ul></>}
        <h3>Upcoming dates</h3>
        {dates.length ? dates.map((e) => (
          <p key={e.id} className="course__date"><b>{whenOf(e)}</b><span>{placeOf(e)} · {e.full ? "Fully booked" : e.price ? lkr(e.price) : "Free"}</span></p>
        )) : <p className="course__text">No dates right now. Call us and we'll tell you when the next one is planned.</p>}
        <CallButton className="btn-primary btn-block" label="Contact to register:" />
        <Link className="btn btn-plain btn-block" to="/#message" state={{ topic: p.title }} onClick={onClose}>Ask a question</Link>
      </div>
    </Modal>
  );
}
