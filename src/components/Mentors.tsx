import { GraduationCap, Briefcase, Mic } from "lucide-react";
import { FOUNDERS } from "../data/content";

const ICONS = [GraduationCap, Briefcase, Mic];

/** One large panel per mentor, with the cutout photo rising above the panel. */
export default function Mentors() {
  return (
    <section className="section" id="mentors">
      <div className="container mentors">
        {FOUNDERS.map((p) => {
          const [first, ...rest] = p.name.split(" ");
          return (
            <article className="mentor" key={p.name}>
              <div className="mentor__text">
                <h2><span>{first}</span> {rest.join(" ")}</h2>
                <p className="mentor__role">{p.role}</p>
                <ul>
                  {p.facts.map((f, i) => {
                    const Icon = ICONS[i % ICONS.length];
                    return <li key={f}><Icon size={22} /> <span>{f}</span></li>;
                  })}
                </ul>
              </div>
              <div className="mentor__stage">
                <img src={p.img} width={p.width} height={p.height} alt={p.name} />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
