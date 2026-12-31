import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import jsQR from "jsqr";
import { Camera, Check, Flashlight, UserPlus, WifiOff, X } from "lucide-react";
import { api, ApiError, doorDay, doorSay, due, lkr, num, payState, timeOf, type DoorGuest, type Ev, type Method } from "./api";
import { ErrorBox, Field, Modal, useBase, useSession, useToast } from "./ui";
import { matches } from "./Guests";
import { MethodField } from "./Pay";
import { useEvent, useEvents } from "./Shell";

type Verdict = { verdict: "in" | "already" | "pending" | "removed" | "other_event" | "unknown" | "cancelled" | "not_today"; guest?: DoorGuest };
type Waiting = { guestId: string; at: string };
const SAY: Record<Verdict["verdict"], [string, "ok" | "warn" | "bad", string]> = {
  in: ["Checked in", "ok", ""],
  already: ["Already checked in", "warn", ""],
  pending: ["Let in, pending sync", "warn", "Checked against the saved list, not the server yet."],
  removed: ["Not valid", "bad", "This guest was removed from the list."],
  other_event: ["Wrong event", "bad", "This pass is for a different event."],
  unknown: ["Pass not found", "bad", "No guest has this code."],
  cancelled: ["Event cancelled", "bad", "Passes for this event no longer work."],
  not_today: ["Not checked in", "warn", ""],
};
const codeIn = (t: string) => /SOB-[2-9A-HJ-NP-Z]{8}(?![0-9A-Z])/i.exec(t)?.[0].toUpperCase() ?? null;

export default function ScannerPage() {
  const ev = useEvent();
  const { events } = useEvents();
  if (!ev) return <p className="ev-wait">{events ? "You don't have access to this event." : "Loading…"}</p>;
  return <Scanner key={ev.id} ev={ev} />;
}
function Scanner({ ev }: { ev: Ev }) {
  const navigate = useNavigate();
  const toast = useToast();
  const base = useBase();
  const door = useSession().me!.user!.role === "staff";
  const KEY = `sob_wait_${ev.id}`;
  const [list, setList] = useState<DoorGuest[]>([]);
  const [waiting, setWaiting] = useState<Waiting[]>(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } });
  const [offline, setOffline] = useState(false);
  const [result, setResult] = useState<Verdict | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [walkin, setWalkin] = useState(false);
  const syncing = useRef(false);
  const wait = useRef(waiting);
  const save = useCallback((w: Waiting[]) => { wait.current = w; setWaiting(w); localStorage.setItem(KEY, JSON.stringify(w)); }, [KEY]);

  /** Sends check-ins made without a connection, then refreshes the saved list. */
  const sync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    try {
      for (const w of [...wait.current]) {
        const r = await api<Verdict>("POST", `/events/${ev.id}/checkin`, w);
        save(wait.current.filter((x) => x.guestId !== w.guestId));
        if (r.verdict === "already") toast(`${r.guest?.name} had already been checked in on another phone`, true);
        else if (r.verdict === "not_today") toast(`${r.guest?.name} wasn't checked in, because the event is on another day now`, true);
        else if (r.verdict !== "in") toast(`${r.guest?.name ?? "A guest"} was let in offline, but their pass isn't valid`, true);
      }
      setList(await api<DoorGuest[]>("GET", `/events/${ev.id}/guests`));
      setOffline(false);
    } catch (e) { if (e instanceof ApiError && e.status === 0) setOffline(true); } finally { syncing.current = false; }
  }, [ev.id, save, toast]);
  useEffect(() => {
    sync();
    const t = setInterval(sync, 20000);
    window.addEventListener("online", sync);
    return () => { clearInterval(t); window.removeEventListener("online", sync); };
  }, [sync]);

  const check = useCallback(async (by: { code?: string; guestId?: string }) => {
    setBusy(true);
    try {
      const r = await api<Verdict>("POST", `/events/${ev.id}/checkin`, by);
      setResult(r);
      if (r.guest) setList((l) => l.map((g) => (g.id === r.guest!.id ? { ...g, ...r.guest } : g)));
      setOffline(false);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 0) toast((e as Error).message, true);
      else {
        setOffline(true);
        const g = list.find((x) => x.id === by.guestId || x.code === by.code);
        if (!g) setResult({ verdict: "unknown" });
        else if (g.removed_at) setResult({ verdict: "removed", guest: g });
        else if (g.checked_in_at) setResult({ verdict: "already", guest: g });
        else if (doorDay(ev) !== "open") setResult({ verdict: "not_today", guest: g });
        else {
          const at = new Date().toISOString();
          save([...wait.current, { guestId: g.id, at }]);
          setList((l) => l.map((x) => (x.id === g.id ? { ...x, checked_in_at: at } : x)));
          setResult({ verdict: "pending", guest: g });
        }
      }
    }
    setText("");
    setBusy(false);
  }, [ev, list, save, toast]);

  const onScan = useCallback((t: string) => {
    navigator.vibrate?.(60);
    const code = codeIn(t);
    if (code) check({ code });
    else setResult({ verdict: "unknown" });
  }, [check]);
  const found = text.trim() ? list.filter((g) => !g.removed_at && matches(g, text)).slice(0, 6) : [];
  const live = list.filter((g) => !g.removed_at);
  function submit(e: FormEvent) {
    e.preventDefault();
    const code = codeIn(text) ?? codeIn(`SOB-${text.trim().replace(/^sob[\s-]*/i, "")}`);
    if (code) check({ code });
    else if (found.length === 1) check({ guestId: found[0].id });
    else if (!found.length && text.trim()) setResult({ verdict: "unknown" });
  }
  return (
    <div className="ev-scan">
      <header><div><b>{ev.title}</b><span>{live.filter((g) => g.checked_in_at).length} of {live.length} checked in</span></div>
        {offline && <em><WifiOff size={15} /> Offline{waiting.length ? `, ${waiting.length} to sync` : ""}</em>}
        <button className="icon-btn" aria-label="Close scanner" onClick={() => navigate(door ? base : `${base}/e/${ev.id}/check-in`)}><X size={24} /></button></header>
      <CameraView paused={busy || Boolean(result) || walkin} onCode={onScan} />
      <div className="ev-scan__foot">
        {found.length > 0 && <div className="ev-found">{found.map((g) => (
          <button key={g.id} type="button" disabled={busy} onClick={() => check({ guestId: g.id })}><span><b>{g.name}</b><small>No. {num(g.number)} · {payState(g)[0]}{due(g) > 0 ? `, ${lkr(due(g))} due` : ""}</small></span><em>{g.checked_in_at ? "Checked in" : "Check in"}</em></button>))}</div>}
        <form onSubmit={submit}><input aria-label="Code, register number or name" placeholder="Or enter a code, number or name" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn btn-lg btn-primary" disabled={busy || !text.trim()}>Check in</button></form>
        <button className="ev-walkin" onClick={() => (doorDay(ev) === "open" ? setWalkin(true) : setResult({ verdict: "not_today" }))}><UserPlus size={18} /> Add a walk in</button>
      </div>
      {result && <Result r={result} ev={ev} onNext={() => setResult(null)} onPaid={(g) => { setResult({ ...result, guest: g }); setList((l) => l.map((x) => (x.id === g.id ? { ...x, ...g } : x))); }} />}
      {walkin && <Walkin ev={ev} onClose={() => setWalkin(false)} onAdded={(r) => { setWalkin(false); setResult(r); sync(); }} />}
    </div>
  );
}
function Result({ r, ev, onNext, onPaid }: { r: Verdict; ev: Ev; onNext: () => void; onPaid: (g: DoorGuest) => void }) {
  const early = r.verdict === "not_today";
  const [title, tone] = early && doorDay(ev) === "before" ? ["Event has not started yet", "warn"] : SAY[r.verdict];
  const note = early ? doorSay(ev).replace("The event has not started yet. ", "") || "The event date may have changed. Refresh this page." : SAY[r.verdict][2];
  const g = r.guest;
  const [method, setMethod] = useState<Method>("cash");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => next.current?.focus(), []);
  const owed = g ? due(g) : 0;
  const valid = tone !== "bad" && !early;
  async function pay(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { onPaid(await api<DoorGuest>("POST", `/guests/${g!.id}/payment`, { amount: Number(amount || owed), method, paid: g!.paid })); setAmount(""); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }
  return (
    <div className={`ev-verdict is-${tone}`} role="alertdialog" aria-label={title}>
      <div>
        <i>{tone === "ok" ? <Check size={44} strokeWidth={3.5} /> : tone === "bad" ? <X size={44} strokeWidth={3.5} /> : "!"}</i>
        <h2>{title}</h2>
        {r.verdict === "already" && g?.checked_in_at && <p>at {timeOf(g.checked_in_at)}</p>}
        {note && <p>{note}</p>}
        {g && !early && <><strong>{g.name}</strong><p>Register number {num(g.number)}</p></>}
        {g && valid && (
          <div className="ev-verdict__pay">
            <span className={`ev-state ${payState(g)[1]}`}>{payState(g)[0]}</span>
            {g.price > 0 && <p className="ev-sum"><span>Price <b>{lkr(g.price)}</b></span><span>Paid <b>{lkr(g.paid)}</b></span><span>Balance <b>{lkr(owed)}</b></span></p>}
            {owed > 0 && r.verdict !== "pending" && <form className="ev-payform" onSubmit={pay}><ErrorBox text={error} />
              <Field label="Amount received"><input type="number" min={0.01} max={owed} step="0.01" inputMode="decimal" placeholder={String(owed)} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              <MethodField value={method} onChange={setMethod} /><button className="btn btn-md btn-accent" disabled={busy}>Record payment</button></form>}
          </div>)}
        <button ref={next} className="btn btn-xl btn-soft ev-next" onClick={onNext}>{early ? "Close" : "Next guest"}</button>
      </div>
    </div>
  );
}
function Walkin({ ev, onClose, onAdded }: { ev: Ev; onClose: () => void; onAdded: (r: Verdict) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<Method>("cash");
  const [paid, setPaid] = useState(String(ev.price || ""));
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    try { onAdded(await api<Verdict>("POST", `/events/${ev.id}/walkin`, { ...v, paid, method: Number(paid) > 0 ? method : undefined, force: full })); } catch (x) {
      if (x instanceof ApiError && x.data.full) setFull(true);
      setError(x instanceof ApiError && x.data.full ? `${x.message} Press the button again to add them anyway.` : (x as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Add a walk in" sub="They're checked in straight away." onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Name"><input name="name" required autoFocus maxLength={120} autoComplete="off" /></Field>
        <div className="field-row"><Field label="Phone (optional)"><input name="phone" type="tel" maxLength={25} autoComplete="off" /></Field><Field label="Email (optional)"><input name="email" type="email" autoComplete="off" /></Field></div>
        {ev.price > 0 && <div className="field-row"><Field label="Amount received (LKR)" hint={`Price ${lkr(ev.price)}`}><input type="number" min={0} max={ev.price} step="0.01" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field><MethodField value={method} onChange={setMethod} /></div>}
        <ErrorBox text={error} />
        <div className="ev-foot"><button type="button" className="btn btn-md btn-soft" onClick={onClose}>Cancel</button><button className="btn btn-md btn-primary" disabled={busy}>{full ? "Add anyway" : "Add and check in"}</button></div>
      </form>
    </Modal>
  );
}
function CameraView({ onCode, paused }: { onCode: (t: string) => void; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const latest = useRef({ onCode, paused });
  latest.current = { onCode, paused };
  const [error, setError] = useState<string | null>(null);
  const [light, setLight] = useState<boolean | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let stream: MediaStream | null = null, stopped = false, timer = 0;
    let last = { text: "", at: 0 };
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const look = () => {
      const v = video.current;
      if (stopped || !v) return;
      if (latest.current.paused) last.at = last.text ? Date.now() : 0; // the same pass still in view isn't read twice
      else if (v.videoWidth) {
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const text = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data;
        if (text) {
          const fresh = text !== last.text || Date.now() - last.at > 2500;
          last = { text, at: Date.now() };
          if (fresh) latest.current.onCode(text);
        }
      }
      timer = window.setTimeout(look, 140);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        track.current = s.getVideoTracks()[0];
        if ((track.current.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setLight(false);
        video.current!.srcObject = s;
        await video.current!.play();
        setError(null);
        look();
      } catch (e) {
        if (!stopped) setError((e as Error).name === "NotAllowedError" ? "The camera is blocked. Allow it for this site in your browser, then try again. You can still type a code, number or name." : "No camera could be opened here. Type a code, number or name instead.");
      }
    })();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [retry]);
  const torch = async () => { try { await track.current!.applyConstraints({ advanced: [{ torch: !light } as MediaTrackConstraintSet] }); setLight(!light); } catch { setLight(null); } };
  return (
    <div className="ev-cam">
      <video ref={video} playsInline muted aria-label="Camera view" hidden={Boolean(error)} />
      {error ? <div className="ev-cam__off"><Camera size={34} /><p>{error}</p><button className="btn btn-md btn-soft" onClick={() => setRetry(retry + 1)}>Try the camera again</button></div> : <div className="ev-cam__frame" aria-hidden="true"><i /><i /><i /><i /></div>}
      {light !== null && !error && <button className="ev-cam__torch" onClick={torch} aria-pressed={light}><Flashlight size={20} /> Light</button>}
    </div>
  );
}
