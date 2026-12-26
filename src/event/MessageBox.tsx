import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { ErrorBox, Field, Modal } from "./ui";
import "./event.css";

/** The home page's contact form, opened by any link to /#message. */
export default function MessageBox() {
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const topic = typeof state?.topic === "string" ? state.topic : "";
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => navigate(pathname, { replace: true });
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (v.website) return setSent(true); // hidden field only bots fill in
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/public/message", { ...v, message: topic ? `About: ${topic}\n\n${v.message}` : v.message });
      setSent(true);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }
  if (sent) return <Modal title="Thanks, message received!" sub="We'll get back to you soon." onClose={close}><button className="btn btn-primary btn-block" onClick={close}>Close</button></Modal>;
  return (
    <Modal title="Send us a message" sub={topic ? `About: ${topic}` : "Ask us anything. To register for a session, call 070 732 3331."} onClose={close}>
      <form onSubmit={send}>
        <Field label="Your name"><input name="name" required maxLength={120} autoComplete="name" /></Field>
        <div className="field-row">
          <Field label="Email"><input name="email" type="email" required maxLength={200} autoComplete="email" /></Field>
          <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={25} autoComplete="tel" placeholder="07X XXX XXXX" /></Field>
        </div>
        <Field label="Message"><textarea name="message" required rows={4} minLength={5} maxLength={3800} /></Field>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} />
        <ErrorBox text={error} />
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Sending…" : "Send message"}</button>
      </form>
    </Modal>
  );
}
