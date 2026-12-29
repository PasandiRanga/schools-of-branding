import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { Download, MessageCircle, Share2 } from "lucide-react";
import { supabase, errorMessage } from "../lib/supabase";
import { formatDate, formatDateTime, formatTime } from "../lib/format";
import {
  balance, money, passImage, passMessage, passUrl, PAY_BADGE, PAY_LABEL, PAY_METHODS, whatsappNumber,
  type Registration, type RegistrationWithEvent,
} from "../lib/registrations";

/** What an admin sees for one customer: who they are, what they've paid, and check-in. */
export default function CustomerPass({ row, onChange, door = false }: {
  row: RegistrationWithEvent;
  onChange: (r: RegistrationWithEvent) => void;
  /** At the entrance the QR and sending tools are left out. */
  door?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [qr, setQr] = useState("");
  const [method, setMethod] = useState<keyof typeof PAY_METHODS>("cash");
  const p = row.programmes;
  const due = balance(row);
  const cancelled = row.status === "cancelled" || p?.status === "cancelled";
  const otherDay = p ? formatDate(p.starts_at) !== formatDate(new Date().toISOString()) : false;

  useEffect(() => {
    if (!door) QRCode.toDataURL(passUrl(row.pass_code), { margin: 1, width: 440 }).then(setQr);
  }, [door, row.pass_code]);

  async function checkIn() {
    setBusy(true);
    setMsg(null);
    // The "not checked in yet" condition means two doors can't both let the same pass in.
    const { data, error } = await supabase
      .from("registrations")
      .update({ checked_in_at: new Date().toISOString() })
      .eq("id", row.id).is("checked_in_at", null).eq("status", "active")
      .select("*, programmes(*)").maybeSingle();
    if (error) setMsg({ kind: "error", text: errorMessage(error) });
    else if (data) {
      onChange(data as RegistrationWithEvent);
      setMsg({ kind: "ok", text: `${row.full_name} is checked in.` });
    } else {
      const { data: now } = await supabase.from("registrations").select("*, programmes(*)").eq("id", row.id).maybeSingle();
      if (now) onChange(now as RegistrationWithEvent);
      setMsg({ kind: "error", text: "Not checked in: this pass was already used or cancelled a moment ago." });
    }
    setBusy(false);
  }

  async function save(change: Partial<Pick<Registration, "paid_lkr" | "payment_method" | "notes" | "checked_in_at">>, done: string) {
    setBusy(true);
    setMsg(null);
    // Only save over the amount shown here, so two people can't both record the same payment.
    const { data, error } = await supabase
      .from("registrations").update(change).eq("id", row.id).eq("paid_lkr", row.paid_lkr)
      .select("*, programmes(*)").maybeSingle();
    setBusy(false);
    if (error) return setMsg({ kind: "error", text: errorMessage(error) });
    if (!data) return setMsg({ kind: "error", text: "The payment was changed by someone else. Reopen this pass to see it." });
    onChange(data as RegistrationWithEvent);
    setMsg({ kind: "ok", text: done });
  }

  async function sendPicture(share: boolean) {
    if (!p) return;
    setMsg(null);
    try {
      const file = await passImage(row, p);
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setMsg({ kind: "error", text: errorMessage(err) });
    }
  }

  async function whatsapp() {
    if (!p) return;
    const tab = window.open("", "_blank"); // opened before waiting, or the browser blocks it
    const { data } = await supabase.from("programme_private").select("meeting_link").eq("programme_id", p.id).maybeSingle();
    const url = `https://wa.me/${whatsappNumber(row.phone)}?text=${encodeURIComponent(passMessage(row, p, data?.meeting_link))}`;
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else window.location.assign(url);
  }

  return (
    <div className="ticket">
      <div className="ticket__top">
        <div className="eyebrow-lite">{p ? `${formatDate(p.starts_at)}, ${formatTime(p.starts_at)}` : "Event"}</div>
        <h1>{p?.title ?? "Event"}</h1>
      </div>
      <div className="ticket__body">
        {cancelled ? (
          <div className="alert alert-error"><strong>Not valid.</strong> This {row.status === "cancelled" ? "registration" : "event"} was cancelled.</div>
        ) : row.checked_in_at ? (
          <div className={`alert ${msg?.kind === "ok" ? "alert-ok" : "alert-warn"}`}>
            <strong>{msg?.kind === "ok" ? "Checked in" : "Already checked in"}</strong> at {formatDateTime(row.checked_in_at)}
          </div>
        ) : door && otherDay ? (
          <div className="alert alert-warn"><strong>Check the date.</strong> This pass is for an event on another day.</div>
        ) : null}

        <h2 className="pass-name">{row.full_name}</h2>
        <p className="muted"><a href={`tel:${row.phone.replace(/[^+\d]/g, "")}`}>{row.phone}</a>{row.email ? ` · ${row.email}` : ""}</p>
        {row.notes && <p className="small" style={{ marginTop: "0.4rem", whiteSpace: "pre-line" }}>Note: {row.notes}</p>}

        <div className={`pass-pay pass-pay--${row.payment_status}`}>
          <span className={`badge ${PAY_BADGE[row.payment_status]}`}>{PAY_LABEL[row.payment_status]}</span>
          {row.payment_status !== "free" && (
            <dl>
              <div><dt>Price</dt><dd>{money(row.price_lkr)}</dd></div>
              <div><dt>Paid</dt><dd>{money(row.paid_lkr)}</dd></div>
              <div className="pass-pay__due"><dt>Balance</dt><dd>{money(due)}</dd></div>
            </dl>
          )}
          {due > 0 && !cancelled && (
            <div className="row">
              <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} aria-label="How the balance is paid">
                {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button
                className="btn btn-md btn-accent" disabled={busy}
                onClick={() => confirm(`Record ${money(due)} received from ${row.full_name}?`) &&
                  save({
                    paid_lkr: Number(row.price_lkr),
                    payment_method: row.payment_method ?? method,
                    // keep a trace of the second payment, since it may be made another way
                    notes: [row.notes, `${money(due)} received by ${PAY_METHODS[method].toLowerCase()}, ${formatDateTime(new Date().toISOString())}`]
                      .filter(Boolean).join("\n").slice(-1000),
                  }, `${money(due)} recorded. Fully paid.`)}
              >
                Balance received
              </button>
            </div>
          )}
        </div>

        {msg && <div className={`alert alert-${msg.kind}`} role="status">{msg.text}</div>}

        {!cancelled && !row.checked_in_at && (
          <button className="btn btn-lg btn-primary btn-block" onClick={checkIn} disabled={busy}>{busy ? "Please wait…" : "Check in"}</button>
        )}
        {row.checked_in_at && !cancelled && (
          <button className="linklike small" disabled={busy}
            onClick={() => confirm("Undo this check-in?") && save({ checked_in_at: null }, "Check-in undone.")}>
            Undo check-in
          </button>
        )}

        {!door && !cancelled && (
          <>
            <div className="ticket__cut" />
            <div className="ticket__qr">
              {qr && <img src={qr} alt={`QR code for pass ${row.pass_code}`} />}
              <div className="ticket__code mono">{row.pass_code}</div>
            </div>
            <div className="row" style={{ marginTop: "1.1rem", justifyContent: "center" }}>
              <button className="btn btn-md btn-primary" onClick={() => sendPicture(true)}><Share2 size={16} /> Share pass</button>
              <button className="btn btn-md btn-soft" onClick={() => sendPicture(false)}><Download size={16} /> Download</button>
              <button className="btn btn-md btn-soft" onClick={whatsapp}><MessageCircle size={16} /> WhatsApp details</button>
            </div>
            <p className="field-hint" style={{ textAlign: "center" }}>
              WhatsApp details opens a chat with the event details written out. Add the pass picture there yourself.
            </p>
          </>
        )}
        {p && (
          <p className="small" style={{ marginTop: "1rem", textAlign: "center" }}>
            <Link to={`/admin/programmes/${p.id}/customers`} className="linklike">All customers for this event</Link>
          </p>
        )}
      </div>
    </div>
  );
}
