import { useRef, useState, type FormEvent } from "react";
import { supabase, errorMessage } from "../../lib/supabase";
import type { Database } from "../../lib/database.types";
import { formatDateTime } from "../../lib/format";

type Result = Database["public"]["Functions"]["check_in_ticket"]["Returns"][number];

export default function AdminCheckIn() {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // accept a pasted ticket URL as well as the bare code
    const clean = code.trim().toUpperCase().split("/").pop() ?? "";
    if (!clean) return;
    setBusy(true);
    setError(null);
    setResult(null);
    const { data, error } = await supabase.rpc("check_in_ticket", { p_ticket_code: clean });
    setBusy(false);
    if (error) setError(errorMessage(error));
    else setResult(data?.[0] ?? null);
    setCode("");
    input.current?.focus();
  }

  return (
    <div className="app-page--narrow" style={{ margin: "0 auto" }}>
      <h1 className="app-title">Check-in</h1>
      <p className="app-sub">
        Scan an attendee's QR code with your phone camera (it opens their ticket with a Check in button), or type the
        ticket code here.
      </p>
      <form className="card" style={{ marginTop: "1.4rem" }} onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="code">Ticket code</label>
          <input id="code" ref={input} autoFocus className="mono" placeholder="SOB-XXXXXXXXXX" value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        <button className="btn btn-primary btn-block" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Check in"}</button>
      </form>

      {error && <div className="alert alert-error" style={{ marginTop: "1rem" }}>{error}</div>}
      {result && (
        <div className={`card checkin-result alert-${result.already_checked_in ? "warn" : "ok"}`} style={{ marginTop: "1rem" }}>
          <p className="small">{result.already_checked_in ? "⚠ Already checked in" : "✓ Welcome!"}</p>
          <b>{result.attendee_name || result.attendee_email}</b>
          <p>{result.programme_title}</p>
          <p className="muted small">
            {result.already_checked_in ? `First checked in ${formatDateTime(result.checked_in_at)}` : `Checked in ${formatDateTime(result.checked_in_at)}`}
          </p>
        </div>
      )}
    </div>
  );
}
