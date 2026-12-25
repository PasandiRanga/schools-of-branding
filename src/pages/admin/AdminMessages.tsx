import { useCallback, useEffect, useState } from "react";
import { supabase, errorMessage } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import { formatDateTime } from "../../lib/format";
import type { Tables } from "../../lib/database.types";

type Message = Tables<"contact_messages">;

export default function AdminMessages() {
  const { user } = useAuth();
  const [list, setList] = useState<Message[] | null>(null);
  const [showHandled, setShowHandled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    let q = supabase.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(200);
    if (!showHandled) q = q.is("handled_at", null);
    const { data, error } = await q;
    if (error) setError(errorMessage(error));
    setList(data ?? []);
  }, [showHandled]);

  useEffect(() => {
    load();
  }, [load]);

  async function setHandled(m: Message, handled: boolean) {
    setError(null);
    const { error } = await supabase
      .from("contact_messages")
      .update({ handled_at: handled ? new Date().toISOString() : null, handled_by: handled ? user!.id : null })
      .eq("id", m.id);
    if (error) return setError(errorMessage(error));
    load();
  }

  return (
    <>
      <div className="app-head">
        <div>
          <h1 className="app-title">Messages</h1>
          <p className="app-sub">Everything sent through the contact form. Reply by email, then mark it done.</p>
        </div>
      </div>

      <div className="filters">
        <button className={!showHandled ? "is-on" : ""} onClick={() => setShowHandled(false)}>New</button>
        <button className={showHandled ? "is-on" : ""} onClick={() => setShowHandled(true)}>All</button>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {list === null ? (
        <p className="muted">Loading…</p>
      ) : list.length === 0 ? (
        <div className="empty">{showHandled ? "No messages yet." : "No new messages. You're all caught up."}</div>
      ) : (
        <div className="msg-list">
          {list.map((m) => (
            <article key={m.id} className={`card msg${m.handled_at ? " is-done" : ""}`}>
              <header className="msg__head">
                <div>
                  <strong>{m.name}</strong>{" "}
                  <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.topic || "your message"} | Schools of Branding`)}`}>{m.email}</a>
                  {m.phone && <>{" "}<a href={`tel:${m.phone.replace(/\s/g, "")}`}>{m.phone}</a></>}
                  <div className="muted small">
                    {formatDateTime(m.created_at)}{m.topic ? ` · ${m.topic}` : ""}
                    {m.handled_at && ` · Done ${formatDateTime(m.handled_at)}`}
                  </div>
                </div>
                <div className="row">
                  <a className="btn btn-primary btn-xs"
                    href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.topic || "your message"} | Schools of Branding`)}`}>
                    Reply
                  </a>
                  {m.handled_at ? (
                    <button className="btn btn-plain btn-xs" onClick={() => setHandled(m, false)}>Mark as new</button>
                  ) : (
                    <button className="btn btn-plain btn-xs" onClick={() => setHandled(m, true)}>Mark done</button>
                  )}
                </div>
              </header>
              <p className="msg__body">{m.message}</p>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
