import { useEffect, useState, type ReactNode } from "react";
import { Plus, Search, Trash2 } from "lucide-react";

/** Everything in the design system, drawn with the real styles, so it can never be out of date. The rules are in DESIGN.md. */
const SIZES = [["sm", "Small", "Inside a table row, a card or a message"], ["md", "Medium", "The normal size in the admin area"], ["lg", "Large", "The public site, and the main button of a form"], ["xl", "Extra large", "The one thing to press on a screen, like Next guest at the door"]] as const;
const LOOKS = [["primary", "Primary", "The main thing to do. One in each group."], ["accent", "Accent", "The main thing on a blue background, and check in."], ["outline", "Outline", "The second choice beside a Primary on the public site."],
  ["soft", "Soft", "The other choices in the admin area."], ["quiet", "Quiet", "A choice repeated in many rows."], ["danger", "Danger", "Removing or cancelling something."]] as const;
const COLOURS: [string, string[]][] = [
  ["Brand", ["blue", "blue-ink", "blue-900", "yellow", "yellow-deep"]],
  ["Words", ["ink", "ink-soft", "ink-faint"]],
  ["Backgrounds", ["paper", "paper-2", "card", "blue-100", "sky-100", "yellow-100"]],
  ["Lines", ["line", "line-strong", "blue-200", "blue-300"]],
  ["Good", ["green-ink", "green", "green-300", "green-100"]],
  ["Bad", ["red-ink", "red", "red-300", "red-100"]],
  ["Careful", ["yellow-ink", "yellow-300", "yellow-50"]],
];
const TEXT = [["text-4xl", "Big numbers"], ["text-3xl", "Login title"], ["text-2xl", "Title of a window"], ["text-xl", "Title of a card"], ["text-lg", "Small heading"], ["text-base", "Normal text"], ["text-md", "Labels and medium buttons"], ["text-sm", "Notes and table titles"], ["text-xs", "The smallest text"]];
const CORNERS = [["r-xs", "Inside a table"], ["r-sm", "Fields and messages"], ["r-md", "Panels"], ["r-lg", "Cards and windows"], ["r-xl", "Big banners"], ["r-pill", "Buttons"]];

const Part = ({ title, sub, children }: { title: string; sub: string; children: ReactNode }) => <section className="ev-panel"><h2>{title}</h2><p className="muted">{sub}</p>{children}</section>;

export default function Design() {
  const [value, setValue] = useState<Record<string, string>>({});
  const [tab, setTab] = useState(0);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const names = [...COLOURS.flatMap(([, l]) => l), ...TEXT.map(([n]) => n), ...CORNERS.map(([n]) => n)];
    setValue(Object.fromEntries(names.map((n) => [n, css.getPropertyValue(`--${n}`).trim()])));
  }, []);
  return (
    <>
      <div className="ev-head"><div><h1>Design system</h1><p>The one set of buttons, colours and sizes the whole website is built from.</p></div></div>

      <Part title="Buttons" sub="Every button has one size and one look.">
        <div className="ds-scroll"><table className="ds-buttons">
          <thead><tr><td />{SIZES.map(([s, name]) => <th key={s} scope="col">{name}</th>)}</tr></thead>
          <tbody>{LOOKS.map(([v, name]) => <tr key={v}><th scope="row">{name}</th>{SIZES.map(([s]) => <td key={s}><button type="button" className={`btn btn-${s} btn-${v}`}>Button</button></td>)}</tr>)}
            <tr><th scope="row">With an icon</th>{SIZES.map(([s]) => <td key={s}><button type="button" className={`btn btn-${s} btn-primary`}><Plus size={17} /> Button</button></td>)}</tr>
            <tr><th scope="row">Switched off</th>{SIZES.map(([s]) => <td key={s}><button type="button" className={`btn btn-${s} btn-primary`} disabled>Button</button></td>)}</tr></tbody>
        </table></div>
        <div className="ds-two">
          <dl className="ev-dl">{SIZES.map(([s, name, use]) => <div key={s}><dt><b>{name}</b></dt><dd>{use}</dd></div>)}</dl>
          <dl className="ev-dl">{LOOKS.map(([v, name, use]) => <div key={v}><dt><b>{name}</b></dt><dd>{use}</dd></div>)}</dl>
        </div>
        <div className="row ds-row"><button type="button" className="icon-btn" aria-label="Icon button"><Search size={20} /></button><button type="button" className="icon-btn icon-btn-sm" aria-label="Small icon button"><Trash2 size={16} /></button><button type="button" className="linklike">Link button</button></div>
      </Part>

      <Part title="Colours" sub="Green, red and the dark yellow only say how something went. They are never decoration.">
        {COLOURS.map(([group, list]) => <div key={group} className="ds-colours"><h3>{group}</h3><ul>{list.map((n) => <li key={n}><i style={{ background: `var(--${n})` }} /><b>{n}</b><small>{value[n]}</small></li>)}</ul></div>)}
      </Part>

      <Part title="Text" sub="Plus Jakarta Sans everywhere. Big page headings grow with the screen, everything else is one of these sizes.">
        <ul className="ds-text">{TEXT.map(([n, use]) => <li key={n}><span style={{ fontSize: `var(--${n})` }}>{use}</span><small>{n}, {value[n] && `${parseFloat(value[n]) * 16}px`}</small></li>)}</ul>
      </Part>

      <Part title="Corners" sub="The bigger the thing, the rounder its corners.">
        <ul className="ds-corners">{CORNERS.map(([n, use]) => <li key={n}><i style={{ borderRadius: `var(--${n})` }} /><b>{use}</b><small>{n}, {n === "r-pill" ? "fully round" : value[n]}</small></li>)}</ul>
      </Part>

      <Part title="Fields" sub="The label is always above the field. If something is wrong, the message says how to fix it.">
        <div className="ds-two">
          <div className="field"><label htmlFor="ds-name">Name</label><input id="ds-name" placeholder="Nimal Perera" /><p className="field-hint">A short hint goes here</p></div>
          <div className="field"><label htmlFor="ds-pick">Paid by</label><select id="ds-pick"><option>Cash</option><option>Bank transfer</option></select></div>
        </div>
        <div className="ev-tabs">{["All", "Interested", "Not interested"].map((t, i) => <button key={t} type="button" className={tab === i ? "is-on" : ""} onClick={() => setTab(i)}>{t} <em>{8 - i * 3}</em></button>)}</div>
      </Part>

      <Part title="Messages" sub="Four kinds, always with words. The colour alone never carries the meaning.">
        <div className="ds-row"><div className="alert alert-info">Something to know.</div><div className="alert alert-ok">That worked.</div><div className="alert alert-warn">Something to be careful about.</div><div className="alert alert-error">That didn't work, and this is what to do.</div></div>
      </Part>
    </>
  );
}
