import { useEffect, useRef, useState, type FormEvent } from "react";
import { CircleCheck } from "lucide-react";
import { useLocation } from "react-router-dom";
import { api } from "../event/api";
import { ErrorBox, Field } from "../event/ui";

/** The contact form. A link can pass a topic, as state or as ?topic= in the address. */
export default function MessageForm() {
  const { state, search } = useLocation();
  const topic: string = (typeof state?.topic === "string" ? state.topic : new URLSearchParams(search).get("topic") ?? "").slice(0, 120);
  const [sent, setSent] = useState<{ name?: string; email?: string } | null>(null);
  const thanks = useRef<HTMLDivElement>(null);
  // The form is taller than the thank you note, so bring the note into view.
  useEffect(() => {
    thanks.current?.scrollIntoView({ block: "center" });
    thanks.current?.focus({ preventScroll: true });
  }, [sent]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (v.website) return setSent({}); // hidden field only bots fill in
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/public/message", { ...v, message: topic ? `About: ${topic}\n\n${v.message}` : v.message });
      setSent(v);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }
  if (sent) return (
    <div className="contact-form contact-form--sent" id="message-form" role="status" tabIndex={-1} ref={thanks}>
      <CircleCheck size={52} />
      <h2>Thank you{sent.name && `, ${sent.name.trim().split(/\s+/)[0]}`}! Your message was sent.</h2>
      <p>We'll reply to {sent.email ? <b>{sent.email}</b> : "you"} soon.</p>
      <button type="button" className="btn btn-lg btn-outline" onClick={() => setSent(null)}>Send another message</button>
    </div>
  );
  return (
    <form className="contact-form" id="message-form" onSubmit={send}>
      <h2>Send us a message</h2>
      {topic && <p>About: {topic}</p>}
      <Field label="Your name"><input name="name" required maxLength={120} autoComplete="name" /></Field>
      <div className="field-row">
        <Field label="Email"><input name="email" type="email" required maxLength={200} autoComplete="email" /></Field>
        <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={25} autoComplete="tel" placeholder="07X XXX XXXX" /></Field>
      </div>
      <Field label="Message"><textarea name="message" required rows={5} minLength={5} maxLength={3800} /></Field>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} />
      <ErrorBox text={error} />
      <button className="btn btn-lg btn-primary btn-block" disabled={busy}>{busy ? "Sending…" : "Send message"}</button>
    </form>
  );
}
