import { createContext, type InputHTMLAttributes, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Eye, EyeOff, X } from "lucide-react";
import { api, type Me } from "./api";

/* ---- who is logged in ---- */
const Session = createContext<{ me: Me | null; error: string | null; reload: () => Promise<Me | null> }>(null!);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const m = await api<Me>("GET", "/me");
      setMe(m);
      setError(null);
      return m;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return <Session.Provider value={{ me, error, reload }}>{children}</Session.Provider>;
}
export const useSession = () => useContext(Session);
/** Where this person's pages live. Team members have /team, with the same pages they could always open. */
export const useBase = () => (useSession().me?.user?.role === "member" ? "/team" : "/admin");

/* ---- small messages at the bottom ---- */
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<{ id: number; text: string; bad: boolean }[]>([]);
  const n = useRef(0);
  const add = useCallback((text: string, bad = false) => {
    const id = ++n.current;
    setList((l) => [...l.slice(-2), { id, text, bad }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), bad ? 7000 : 3500);
  }, []);
  // An open panel sits above everything else on the page, so the messages have to be lifted over it each time.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current;
    if (!b?.showPopover) return;
    if (b.matches(":popover-open")) b.hidePopover();
    if (list.length) b.showPopover();
  }, [list]);
  return (
    <ToastCtx.Provider value={add}>
      {children}
      <div ref={box} popover="manual" className="ev-toasts" role="status">
        {list.map((t) => <div key={t.id} className={t.bad ? "is-bad" : ""}>{t.bad ? <X size={18} /> : <Check size={18} />}{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/** A pop-up box, or a panel from the right with `side`. */
export function Modal({ title, sub, onClose, side, children }: {
  title: string; sub?: string; onClose: () => void; side?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);
  return (
    <dialog
      ref={ref} className={`ev-modal ${side ? "ev-modal--side" : ""}`} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (side && e.target === ref.current) onClose(); }}
    >
      <div className="ev-modal__in">
        <header>
          <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </header>
        <div className="ev-modal__body">{children}</div>
      </div>
    </dialog>
  );
}
export const Field = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => (
  <label className="field ev-field"><span>{label}</span>{children}{hint && <small className="field-hint">{hint}</small>}</label>
);
/** A password box with a button to see what was typed. */
export function Password(p: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <span className="ev-pw">
      <input {...p} type={show ? "text" : "password"} aria-label={p.name === "newPassword" ? "New password" : "Password"} autoCapitalize="none" spellCheck={false} />
      <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} title={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </span>
  );
}
export const ErrorBox = ({ text }: { text: string | null }) => (text ? <div className="alert alert-error" role="alert">{text}</div> : null);
export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: string }) => (
  <div className="ev-stat"><span>{label}</span><b>{value}</b>{note && <small>{note}</small>}</div>
);
export const Bar = ({ value, max }: { value: number; max: number }) => (
  <div className="ev-bar"><i style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>
);
