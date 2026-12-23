import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import QRCode from "qrcode";
import { CalendarDays, CheckCircle2, MapPin, MonitorPlay } from "lucide-react";
import { supabase, callFunction, errorMessage, type Booking, type Profile, type Programme } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { usePageTitle } from "../lib/usePageTitle";
import { formatDate, formatDateTime, formatTime, MODE_LABEL, STATUS_LABEL } from "../lib/format";

type Row = Booking & { programmes: Programme | null };

export default function Ticket() {
  const { code = "" } = useParams();
  const { user, isAdmin } = useAuth();
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [owner, setOwner] = useState<Pick<Profile, "full_name" | "email"> | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState<string>("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("bookings")
      .select("*, programmes(*)")
      .eq("ticket_code", code.toUpperCase())
      .maybeSingle();
    const b = (data as Row) ?? null;
    setRow(b);
    if (!b) return;
    const [{ data: prof }, { data: priv }] = await Promise.all([
      supabase.from("profiles").select("full_name, email").eq("id", b.user_id).maybeSingle(),
      supabase.from("programme_private").select("meeting_link").eq("programme_id", b.programme_id).maybeSingle(),
    ]);
    setOwner(prof ?? null);
    setLink(priv?.meeting_link ?? null);
  }, [code]);

  useEffect(() => {
    load();
  }, [load]);

  usePageTitle(row === undefined ? undefined : row?.programmes ? `Ticket: ${row.programmes.title}` : "Ticket not found");

  useEffect(() => {
    QRCode.toDataURL(`${window.location.origin}/ticket/${code.toUpperCase()}`, {
      margin: 1,
      width: 440,
      color: { dark: "#0E4E86", light: "#FFFFFF" },
    }).then(setQr);
  }, [code]);

  if (row === undefined) return <div className="app-page container"><p className="muted">Loading ticket…</p></div>;
  if (row === null) {
    return (
      <div className="app-page container app-page--narrow">
        <h1 className="app-title">Ticket not found</h1>
        <p className="app-sub">
          This ticket doesn't exist or belongs to another account. <Link to="/account">See my tickets</Link>
        </p>
      </div>
    );
  }

  const p = row.programmes!;
  const isOwner = user?.id === row.user_id;

  async function checkIn() {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc("check_in_ticket", { p_ticket_code: row!.ticket_code! });
    setBusy(false);
    if (error) return setMsg({ kind: "error", text: errorMessage(error) });
    const r = data?.[0];
    setMsg(
      r?.already_checked_in
        ? { kind: "warn", text: `Already checked in at ${formatDateTime(r.checked_in_at)}.` }
        : { kind: "ok", text: `Checked in: ${r?.attendee_name || "attendee"}.` },
    );
    load();
  }

  async function cancelBooking() {
    if (!confirm("Cancel your place? Your seat will go to someone else.")) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc("cancel_my_booking", { p_booking_id: row!.id });
    setBusy(false);
    if (error) return setMsg({ kind: "error", text: errorMessage(error) });
    setMsg({ kind: "ok", text: "Your booking is cancelled. Thanks for letting us know." });
    load();
  }

  async function resend() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await callFunction<{ sent?: boolean; skipped?: string }>("send-ticket", { booking_id: row!.id, resend: true });
      setMsg(res.sent ? { kind: "ok", text: "Ticket emailed." } : { kind: "warn", text: "Email isn't set up yet, so nothing was sent." });
    } catch (err) {
      setMsg({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-page container">
      <div className="ticket">
        <div className="ticket__top">
          <div className="eyebrow-lite">Schools of Branding · Ticket</div>
          <h1>{p.title}</h1>
        </div>
        <div className="ticket__body">
          {p.status === "cancelled" ? (
            <div className="alert alert-error">
              This programme has been cancelled, so this ticket is no longer valid.
              {row.refund_status === "due" && " Your payment will be refunded in full; we'll contact you."}
              {row.refund_status === "refunded" && " Your payment has been refunded."}
            </div>
          ) : row.status !== "confirmed" ? (
            <div className="alert alert-error">
              This ticket is not valid: {STATUS_LABEL[row.status]}.
              {row.refund_status === "due" && " A refund is being arranged."}
              {row.refund_status === "refunded" && " Your payment has been refunded."}
            </div>
          ) : row.checked_in_at ? (
            <div className="alert alert-ok row" style={{ gap: "0.4rem" }}>
              <CheckCircle2 size={18} /> Checked in {formatDateTime(row.checked_in_at)}
            </div>
          ) : null}

          <p style={{ fontWeight: 700 }}>{owner?.full_name || owner?.email}</p>
          <div className="facts" style={{ marginBottom: 0 }}>
            <div><CalendarDays size={18} /> {formatDate(p.starts_at)}, {formatTime(p.starts_at)}{p.ends_at ? ` to ${formatTime(p.ends_at)}` : ""}</div>
            {p.mode !== "online" && <div><MapPin size={18} /> {p.venue || "Venue to be announced"}</div>}
            {p.mode !== "in_person" && (
              <div>
                <MonitorPlay size={18} />
                {link ? <a href={link} target="_blank" rel="noreferrer" style={{ color: "var(--blue)", fontWeight: 700, wordBreak: "break-all" }}>Join online</a> : "Meeting link will be shared before the session"}
              </div>
            )}
            <div className="muted small">{MODE_LABEL[p.mode]}</div>
          </div>

          <div className="ticket__cut" />
          <div className="ticket__qr">
            {qr && <img src={qr} alt={`QR code for ticket ${row.ticket_code}`} />}
            <div className="ticket__code mono">{row.ticket_code}</div>
            <p className="muted small">Show this QR code at the door.</p>
          </div>

          {msg && <div className={`alert alert-${msg.kind}`} style={{ marginTop: "1rem" }}>{msg.text}</div>}

          <div className="row" style={{ marginTop: "1rem", justifyContent: "center" }}>
            {isAdmin && row.status === "confirmed" && (
              <button className="btn btn-accent btn-sm" onClick={checkIn} disabled={busy}>
                {row.checked_in_at ? "Check in again" : "Check in"}
              </button>
            )}
            {(isOwner || isAdmin) && row.status === "confirmed" && (
              <button className="btn btn-plain btn-sm" onClick={resend} disabled={busy}>Email ticket</button>
            )}
            {isOwner && <Link className="btn btn-plain btn-sm" to="/account">My tickets</Link>}
            {isOwner && row.status === "confirmed" && row.payment_method === "free" && new Date(p.starts_at).getTime() > Date.now() && (
              <button className="btn btn-plain btn-sm" onClick={cancelBooking} disabled={busy}>Can't make it? Cancel</button>
            )}
          </div>
          {isOwner && row.status === "confirmed" && row.payment_method !== "free" && (
            <p className="muted small" style={{ textAlign: "center", marginTop: "0.8rem" }}>
              Can't make it? <Link to="/contact">Contact us</Link> about cancelling. See our <Link to="/refunds">refund policy</Link>.
            </p>
          )}
          <div>
          </div>
        </div>
      </div>
    </div>
  );
}
