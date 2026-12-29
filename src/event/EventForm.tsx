import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, Check, Clock, FileText, ImagePlus, BookOpen, MapPin, Plus, Ticket, Users } from "lucide-react";
import { fieldsOf } from "../../server/callfields";
import { isMapUrl, mapEmbed, mapLink } from "../../server/maps";
import { shrinkImage } from "../lib/image";
import { fromLocalInput, toLocalInput } from "../lib/format";
import { api, ApiError, imageUrl, isOver, lkr, type Ev, type Payment, type Programme } from "./api";
import { toBase64 } from "./pass";
import { ErrorBox, Field, Modal, useToast } from "./ui";
import { useEvents } from "./Shell";
import CallFields from "./CallFields";

const EXTRAS = [["agenda", "Agenda"], ["pass_note", "Pass email note"], ["age_limit", "Age limit"]] as const;
type F = { title: string; day: string; from: string; to: string; endDay: string; programme_id: string; online: boolean; location: string; description: string;
  agenda: string; pass_note: string; age_limit: string; price: string; capacity: string; image_id: string | null; map_url: string };
const EMPTY: F = { title: "", day: "", from: "", to: "", endDay: "", programme_id: "", online: false, location: "", description: "", agenda: "", pass_note: "",
  age_limit: "", price: "", capacity: "", image_id: null, map_url: "" };

export default function EventForm() {
  const { id } = useParams();
  const { events } = useEvents();
  const ev = id ? events?.find((e) => e.id === id) : null;
  if (id && !ev) return <p className="ev-wait">{events ? "Event not found." : "Loading…"}</p>;
  return <Form key={id ?? "new"} ev={ev ?? null} />;
}

function Form({ ev }: { ev: Ev | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { reload } = useEvents();
  const [f, setF] = useState<F>(() => {
    if (!ev) return EMPTY;
    const [day = "", from = ""] = toLocalInput(ev.starts_at).split("T");
    const [endDay = "", to = ""] = toLocalInput(ev.ends_at).split("T");
    return { ...EMPTY, title: ev.title, day, from, to, endDay: endDay === day ? "" : endDay, programme_id: ev.programme_id ?? "", online: ev.online, location: ev.location ?? "",
      description: ev.description ?? "", agenda: ev.agenda ?? "", pass_note: ev.pass_note ?? "", age_limit: ev.age_limit ? String(ev.age_limit) : "",
      price: ev.price ? String(ev.price) : "", capacity: ev.capacity ? String(ev.capacity) : "", image_id: ev.image_id, map_url: ev.map_url ?? "" };
  });
  const [first] = useState(() => fieldsOf(ev ?? {}));
  const [fields, setFields] = useState(first);
  const [used, setUsed] = useState<Set<string> | null>(ev ? null : new Set());
  useEffect(() => { if (ev) api<{ ids: string[] }>("GET", `/events/${ev.id}/used-fields`).then((r) => setUsed(new Set(r.ids)), () => {}); }, [ev?.id]);
  // "Edit fields" on the call list opens this page at the right place.
  useEffect(() => {
    if (window.location.hash !== "#call-fields") return;
    const t = setTimeout(() => document.getElementById("call-fields")?.scrollIntoView({ block: "start", behavior: "instant" }), 150);
    return () => clearTimeout(t);
  }, []);
  const [open, setOpen] = useState<string[]>(EXTRAS.map(([k]) => k as string).filter((k) => f[k as keyof F]));
  const [preview, setPreview] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  useEffect(() => { api<Programme[]>("GET", "/programmes").then(setProgrammes, () => toast("The programme list couldn't be loaded.", true)); }, [toast]);
  const file = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  const set = (k: keyof F, v: F[keyof F]) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => {
    const t = title.current!;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [f.title]);

  async function pick(x?: File) {
    if (!x) return;
    try {
      const blob = await shrinkImage(x);
      setPreview({ url: URL.createObjectURL(blob), blob });
    } catch (e) { toast((e as Error).message, true); }
  }
  // An end time earlier than the start means it finishes after midnight.
  let endDay = f.endDay || f.day;
  if (!f.endDay && f.to && f.from && f.to <= f.from && f.day) endDay = new Date(Date.parse(`${f.day}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
  const when = {
    starts_at: f.day && f.from ? fromLocalInput(`${f.day}T${f.from}`) : null,
    ends_at: endDay && f.to ? fromLocalInput(`${endDay}T${f.to}`) : null,
  };
  const over = isOver(when);
  const must: [string, boolean, string][] = [
    ["Event name", Boolean(f.title.trim()), "f-title"],
    ["Date and time", Boolean(f.day && f.from), "f-day"],
    ["Location", f.online || Boolean(f.location.trim()), "f-location"],
    ...(over ? [] : [["Capacity", Number(f.capacity) > 0, "f-capacity"] as [string, boolean, string]]),
  ];
  const nice: [string, boolean, string][] = [
    ["Cover image", Boolean(preview || f.image_id), "f-cover"],
    ["Programme", Boolean(f.programme_id), "f-programme"],
    ["Description", Boolean(f.description.trim()), "f-description"],
  ];
  // The map waits until typing stops, so it doesn't reload on every letter.
  const [spot, setSpot] = useState({ online: f.online, location: f.location, map_url: f.map_url });
  useEffect(() => {
    const t = setTimeout(() => setSpot({ online: f.online, location: f.location.trim().length > 3 ? f.location : "", map_url: isMapUrl(f.map_url.trim()) ? f.map_url.trim() : "" }), 900);
    return () => clearTimeout(t);
  }, [f.online, f.location, f.map_url]);
  const badLink = Boolean(f.map_url.trim()) && !isMapUrl(f.map_url.trim());
  const missing = must.filter((m) => !m[1]);
  const go = (el: string) => {
    const n = document.getElementById(el);
    n?.scrollIntoView({ block: "center", behavior: "smooth" });
    n?.focus({ preventScroll: true });
  };

  async function save(status: Ev["status"]) {
    setError(null);
    if (!f.title.trim()) return go("f-title");
    setBusy(true);
    try {
      let image_id = f.image_id;
      if (preview) {
        image_id = (await api<{ id: string }>("POST", "/images", { data: await toBase64(preview.blob) })).id;
        setPreview(null);
        set("image_id", image_id);
      }
      const r = await api<{ id: string }>(ev ? "PUT" : "POST", ev ? `/events/${ev.id}` : "/events", {
        ...f, status, image_id, ...when,
        call_fields: fields === first ? undefined : fields, // not sent when untouched, so it can't undo a change by another admin
      });
      await reload();
      toast(status === "live" ? (ev?.status === "live" ? "Changes saved" : over ? "Added to past events" : "Event published") : status === "cancelled" ? "Event cancelled" : "Draft saved");
      navigate(status === "cancelled" ? "/admin?tab=cancelled" : `/admin/e/${r.id}${window.location.hash === "#call-fields" ? "/calls" : ""}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const [deleting, setDeleting] = useState(false);
  const cover = preview?.url ?? (f.image_id ? imageUrl(f.image_id) : null);
  const live = ev?.status === "live";

  return (
    <div className="ev-new">
      <button className="ev-new__back" onClick={() => navigate(ev ? `/admin/e/${ev.id}` : "/admin")}><ArrowLeft size={18} /> Back</button>
      <div className="ev-new__grid">
        <div className="ev-new__cover">
          <button
            id="f-cover" type="button" className={cover ? "has-image" : ""} onClick={() => file.current!.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
          >
            {cover ? <img src={cover} alt="Event cover" /> : (
              <span><i><ImagePlus /></i><b>Upload your event cover</b>Choose your poster or drop it here</span>
            )}
          </button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <p>{cover ? "Click the picture to change it. " : ""}Portrait 1080 × 1350 (4:5) works best.</p>
        </div>

        <form className="ev-new__form" onSubmit={(e) => { e.preventDefault(); if (missing.length) go(missing[0][2]); else save(ev?.status === "cancelled" ? "live" : "live"); }}>
          <textarea ref={title} id="f-title" className="ev-new__title" rows={1} maxLength={120} placeholder="Event name" aria-label="Event name" value={f.title}
            onChange={(e) => set("title", e.target.value.replace(/\n/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
          <Row Icon={BookOpen} label="Programme" note="Which course is this event for?">
            <select id="f-programme" aria-label="Programme" value={f.programme_id} onChange={(e) => {
              const p = programmes.find((x) => x.id === e.target.value);
              setF((x) => ({ ...x, programme_id: e.target.value, title: x.title.trim() ? x.title : p?.title ?? "" }));
            }}>
              <option value="">None</option>{programmes.map((p) => <option key={p.id} value={p.id}>{p.title}{p.live ? "" : " (hidden)"}</option>)}
            </select>
          </Row>
          <Row Icon={CalendarDays} label="Date"><input id="f-day" type="date" aria-label="Date" value={f.day} onChange={(e) => set("day", e.target.value)} /></Row>
          <Row Icon={Clock} label="Time" note="Sri Lanka time">
            <span className="ev-times"><input type="time" aria-label="Starts" value={f.from} onChange={(e) => set("from", e.target.value)} /> to
              <input type="time" aria-label="Ends" value={f.to} onChange={(e) => set("to", e.target.value)} /></span>
          </Row>
          {over && <p className="ev-new__past"><b>This date has passed.</b> The event will be shown under "Past events" on the home page, without a price or call button.</p>}
          <div className="ev-new__box">
            <div className="ev-new__line"><MapPin size={19} /><b>Location</b>
              <label className="ev-switch">Online<input type="checkbox" checked={f.online} onChange={(e) => set("online", e.target.checked)} /><i /></label></div>
            <input id="f-location" maxLength={300} aria-label="Location" placeholder={f.online ? "Meeting link (on the pass, not on the website)" : "Address of the event"} value={f.location} onChange={(e) => set("location", e.target.value)} />
            {!f.online && <>
              <input type="url" maxLength={1500} aria-label="Google Maps link" placeholder="Google Maps link (optional, for the exact pin)" value={f.map_url} onChange={(e) => set("map_url", e.target.value)} />
              <small className={badLink ? "ev-bad" : "muted"}>{badLink ? "That isn't a Google Maps link. In Google Maps, press Share, then Copy link." : "If the map below shows the wrong place, open the right one in Google Maps, press Share, copy the link and paste it here."}</small>
              {mapEmbed(spot) && <iframe className="ev-map" title="Location on Google Maps" src={mapEmbed(spot)!} loading="lazy" referrerPolicy="no-referrer" />}
              {mapLink(spot) && <a className="ev-maplink" href={mapLink(spot)!} target="_blank" rel="noreferrer">Check it in Google Maps</a>}
            </>}
          </div>
          <div className="ev-new__box">
            <div className="ev-new__line"><FileText size={19} /><b>Description</b></div>
            <textarea id="f-description" rows={4} maxLength={8000} aria-label="Description" placeholder="What will people learn or do?" value={f.description} onChange={(e) => set("description", e.target.value)} />
          </div>
          <h2>Tickets</h2>
          <Row Icon={Ticket} label="Ticket price" note="Leave it empty for a free event.">
            <span className="ev-money">LKR<input type="number" min={0} step="0.01" inputMode="decimal" aria-label="Ticket price" placeholder="Amount" value={f.price} onChange={(e) => set("price", e.target.value)} /></span>
          </Row>
          <Row Icon={Users} label="Capacity" note={over ? "Not needed for a past event." : "How many guests can come. Needed to publish."}>
            <input id="f-capacity" type="number" min={1} inputMode="numeric" aria-label="Capacity" placeholder="e.g. 40" value={f.capacity} onChange={(e) => set("capacity", e.target.value)} />
          </Row>
          <h2>Call list</h2>
          <CallFields value={fields} saved={ev ? first : []} used={used} onChange={setFields} />
          <h2>More options</h2>
          <div className="row">
            {EXTRAS.filter(([k]) => !open.includes(k)).map(([k, label]) => (
              <button key={k} type="button" className="btn btn-md btn-quiet" onClick={() => setOpen([...open, k])}><Plus size={16} /> {label}</button>
            ))}
          </div>
          {open.includes("agenda") && <div className="ev-new__box"><b>Agenda</b><textarea rows={3} maxLength={4000} aria-label="Agenda" placeholder={"09:00 Welcome\n10:00 Workshop"} value={f.agenda} onChange={(e) => set("agenda", e.target.value)} /></div>}
          {open.includes("pass_note") && <div className="ev-new__box"><b>Pass email note</b><textarea rows={3} maxLength={1500} aria-label="Pass email note" placeholder="Added to every pass email. For example: bring a laptop." value={f.pass_note} onChange={(e) => set("pass_note", e.target.value)} /></div>}
          {open.includes("age_limit") && <Row Icon={Users} label="Age limit" note="Shown on the website and in the pass email."><input type="number" min={1} max={99} aria-label="Age limit" placeholder="e.g. 18" value={f.age_limit} onChange={(e) => set("age_limit", e.target.value)} /></Row>}
          <ErrorBox text={error} />
          <button className="btn btn-lg btn-accent btn-block ev-new__go" disabled={busy}>
            {busy ? "Saving…" : missing.length ? `Add ${missing[0][0].toLowerCase()} · ${missing.length} left` : live ? "Save changes" : ev?.status === "cancelled" ? "Publish again" : over ? "Add to past events" : "Publish event"}
          </button>
          <div className="row ev-new__more">
            {!live && ev?.status !== "cancelled" && <button type="button" className="btn btn-md btn-soft" disabled={busy} onClick={() => save("draft")}>Save as draft</button>}
            {live && <button type="button" className="btn btn-md btn-soft" disabled={busy} onClick={() => confirm("Cancel this event? Its passes stop working. Guests aren't told automatically, so send an announcement first.") && save("cancelled")}>Cancel event</button>}
            {ev && <button type="button" className="btn btn-md btn-danger" disabled={busy} onClick={() => setDeleting(true)}>Delete event</button>}
          </div>
        </form>

        <aside className="ev-new__steps">
          <b>To publish · {must.length - missing.length} of {must.length}</b>
          <ol>
            {must.map(([l, ok, el]) => <li key={l} className={ok ? "is-done" : ""}><button type="button" onClick={() => go(el)}><i>{ok && <Check size={12} strokeWidth={4} />}</i>{l}</button></li>)}
          </ol>
          <b>Good to have</b>
          <ol>
            {nice.map(([l, ok, el]) => <li key={l} className={ok ? "is-done" : ""}><button type="button" onClick={() => go(el)}><i>{ok && <Check size={12} strokeWidth={4} />}</i>{l}</button></li>)}
          </ol>
        </aside>
      </div>
      {deleting && <DeleteEvent ev={ev!} onClose={() => setDeleting(false)} />}
    </div>
  );
}
function DeleteEvent({ ev, onClose }: { ev: Ev; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { reload } = useEvents();
  const [list, setList] = useState(Boolean(ev.guests || ev.calls)); // it has people on its lists, so ask for the word too
  const [paid, setPaid] = useState(0);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Payment[]>("GET", `/events/${ev.id}/payments`).then((p) => setPaid(p.reduce((n, x) => n + x.amount, 0)), () => {}); }, [ev.id]);
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api("POST", `/events/${ev.id}/delete`, { guests: list });
      navigate(ev.status === "cancelled" ? "/admin?tab=cancelled" : isOver(ev) ? "/admin?tab=past" : "/admin");
      toast("Event deleted");
      reload();
    } catch (e) {
      // Someone was added in the meantime, or the list only has removed guests.
      if (e instanceof ApiError && e.status === 409) setList(true); else setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }
  return (
    <Modal title="Delete this event?" sub={ev.title} onClose={onClose}>
      <form className="ev-delete" onSubmit={(e) => { e.preventDefault(); remove(); }}>
        <p>{list ? <>This also deletes its guest list{ev.guests ? <> of <b>{ev.guests} {ev.guests === 1 ? "guest" : "guests"}</b></> : null}{paid > 0 && <> and payment records of <b>{lkr(paid)}</b></>}{ev.calls ? <> and its call list of <b>{ev.calls} {ev.calls === 1 ? "person" : "people"}</b></> : null}. Any passes stop working.</> : "It disappears from your events and the website."} This can't be undone.</p>
        {list && ev.status !== "cancelled" && <p className="muted">To keep the records, cancel the event instead.</p>}
        {list && <Field label="Type DELETE to confirm"><input autoComplete="off" autoCapitalize="characters" spellCheck={false} value={word} onChange={(e) => setWord(e.target.value)} /></Field>}
        <ErrorBox text={error} />
        <div className="ev-foot"><button type="button" className="btn btn-md btn-soft" onClick={onClose}>Keep event</button>
          <button className="btn btn-md btn-danger" disabled={busy || (list && word.trim().toUpperCase() !== "DELETE")}>{busy ? "Deleting…" : "Delete event"}</button></div>
      </form>
    </Modal>
  );
}
const Row = ({ Icon, label, note, children }: { Icon: typeof Users; label: string; note?: string; children: ReactNode }) => (
  <div className="ev-new__row"><Icon size={19} /><div><b>{label}</b>{note && <small>{note}</small>}</div>{children}</div>
);
