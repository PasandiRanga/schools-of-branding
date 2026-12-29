import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, ImagePlus, Plus } from "lucide-react";
import { ICONS, ProgrammeIcon } from "../components/ProgrammeIcon";
import { shrinkImage } from "../lib/image";
import { api, photoOf, type Programme } from "./api";
import { toBase64 } from "./pass";
import { ErrorBox, Field, useToast } from "./ui";

/** Every programme, in the order the home page shows them. */
export function Programmes() {
  const [list, setList] = useState<Programme[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const load = () => api<Programme[]>("GET", "/programmes").then(setList, (e) => setError((e as Error).message));
  useEffect(() => { load(); }, []);
  async function move(i: number, by: number) {
    const next = [...list!];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setList(next);
    setBusy(true);
    try { await api("POST", "/programmes/order", { ids: next.map((p) => p.id) }); } catch (e) { toast((e as Error).message, true); await load(); }
    setBusy(false);
  }
  return (
    <>
      <div className="ev-head">
        <div><h1>Programmes</h1><p>The courses you teach. Dates and venues belong in events.</p></div>
        <Link to="/admin/programmes/new" className="btn btn-md btn-primary"><Plus size={17} /> New programme</Link>
      </div>
      <ErrorBox text={error} />
      {!list ? !error && <p className="muted">Loading…</p> : !list.length ? (
        <div className="ev-empty"><BookOpen /><b>No programmes yet</b><p>Add the first course you teach.</p></div>
      ) : (
        <ul className="ev-progs">
          {list.map((p, i) => (
            <li key={p.id}>
              <Link to={`/admin/programmes/${p.id}`}>
                <span className="ev-progs__img">{photoOf(p) && <img src={photoOf(p)!} alt="" loading="lazy" />}</span>
                <span><b>{p.title}</b><small>{p.live ? "On the website" : "Hidden"} · {p.events === 1 ? "1 event" : `${p.events} events`}</small></span>
              </Link>
              <button className="icon-btn" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.title} up`}><ArrowUp size={19} /></button>
              <button className="icon-btn" disabled={busy || i === list.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.title} down`}><ArrowDown size={19} /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function ProgrammeForm() {
  const { pid } = useParams();
  const [p, setP] = useState<Programme | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!pid) return;
    api<Programme[]>("GET", "/programmes").then((l) => {
      const hit = l.find((x) => x.id === pid);
      if (hit) setP(hit); else setError("Programme not found.");
    }, (e) => setError((e as Error).message));
  }, [pid]);
  if (pid && !p) return error ? <ErrorBox text={error} /> : <p className="muted">Loading…</p>;
  return <Form key={pid ?? "new"} p={p} />;
}

function Form({ p }: { p: Programme | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ url: string; blob: Blob } | null>(null);
  const [icon, setIcon] = useState(p?.icon ?? "Sparkles");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cover = preview?.url ?? (p && photoOf(p));

  async function pick(x?: File) {
    if (!x) return;
    try {
      const blob = await shrinkImage(x);
      setPreview({ url: URL.createObjectURL(blob), blob });
    } catch (e) { toast((e as Error).message, true); }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(null);
    try {
      const image_id = preview ? (await api<{ id: string }>("POST", "/images", { data: await toBase64(preview.blob) })).id : p?.image_id ?? null;
      await api(p ? "PUT" : "POST", p ? `/programmes/${p.id}` : "/programmes", { ...v, live: Boolean(v.live), icon, image_id });
      toast("Programme saved");
      navigate("/admin/programmes");
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
    }
  }
  async function remove() {
    const n = p!.events ?? 0;
    if (!confirm(`Delete "${p!.title}" for good? This can't be undone.${n ? ` Its ${n === 1 ? "event stays" : `${n} events stay`}, but without a programme.` : ""}`)) return;
    try { await api("DELETE", `/programmes/${p!.id}`); toast("Programme deleted"); navigate("/admin/programmes"); } catch (x) { setError((x as Error).message); }
  }
  return (
    <div className="ev-new">
      <button className="ev-new__back" onClick={() => navigate("/admin/programmes")}><ArrowLeft size={18} /> Back</button>
      <div className="ev-head"><div><h1>{p ? "Edit programme" : "New programme"}</h1></div></div>
      <form className="ev-prog" onSubmit={save}>
        <div className="ev-new__cover ev-prog__cover">
          <button type="button" className={cover ? "has-image" : ""} onClick={() => file.current!.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
            {cover ? <img src={cover} alt="Programme" /> : <span><i><ImagePlus /></i><b>Add a photo</b>Choose a picture or drop it here</span>}
          </button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <p>{cover ? "Click the picture to change it. " : ""}Landscape 1600 × 1000 (16:10) works best.</p>
        </div>
        <div className="ev-prog__fields">
          <Field label="Programme name"><input name="title" required maxLength={120} defaultValue={p?.title ?? ""} /></Field>
          <Field label="Short description" hint="Shown on the card on the home page."><textarea name="summary" required rows={2} maxLength={300} defaultValue={p?.summary ?? ""} /></Field>
          <Field label="About this programme"><textarea name="details" rows={4} maxLength={6000} defaultValue={p?.details ?? ""} /></Field>
          <Field label="Course content" hint="One lesson or topic on each line."><textarea name="content" rows={6} maxLength={6000} defaultValue={p?.content ?? ""} /></Field>
          <Field label="What people leave with" hint="One on each line."><textarea name="outcomes" rows={4} maxLength={3000} defaultValue={p?.outcomes ?? ""} /></Field>
          <div className="field-row">
            <Field label="Level"><input name="level" maxLength={60} placeholder="e.g. Beginner friendly" defaultValue={p?.level ?? ""} /></Field>
            <Field label="Length"><input name="duration" maxLength={60} placeholder="e.g. 4 sessions of 2 hours" defaultValue={p?.duration ?? ""} /></Field>
          </div>
          <Field label="Format"><input name="format" maxLength={60} placeholder="e.g. Online and in person" defaultValue={p?.format ?? ""} /></Field>
          <fieldset className="ev-prog__icons">
            <legend>Icon</legend>
            {Object.keys(ICONS).map((k) => (
              <button key={k} type="button" aria-label={k} aria-pressed={icon === k} className={icon === k ? "is-on" : ""} onClick={() => setIcon(k)}><ProgrammeIcon name={k} /></button>
            ))}
          </fieldset>
          <label className="ev-switch ev-prog__live"><input type="checkbox" name="live" defaultChecked={p?.live ?? true} /><i />Show on the website</label>
          <ErrorBox text={error} />
          <div className="ev-prog__actions">
            <button className="btn btn-lg btn-primary" disabled={busy}>{busy ? "Saving…" : "Save programme"}</button>
            {p && <button type="button" className="btn btn-lg btn-danger" disabled={busy} onClick={remove}>Delete programme</button>}
          </div>
        </div>
      </form>
    </div>
  );
}
