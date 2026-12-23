import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Upload } from "lucide-react";
import { supabase, errorMessage, type Booking, type Programme } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { usePageTitle } from "../lib/usePageTitle";
import { bookingRef, startPayHere } from "../lib/payhere";
import { bookingBadge, bookingStatusLabel, formatDateTime, formatLKR, holdEndsAt, holdExpired, METHOD_LABEL } from "../lib/format";
import { BANK_DETAILS } from "../data/payments";

type Row = Booking & { programmes: Pick<Programme, "title" | "slug" | "starts_at" | "price_lkr"> | null };

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export default function BookingDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("bookings")
      .select("*, programmes(title, slug, starts_at, price_lkr)")
      .eq("id", id ?? "")
      .maybeSingle();
    setRow((data as Row) ?? null);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  usePageTitle(row === undefined ? undefined : row?.programmes ? `Booking: ${row.programmes.title}` : "Booking not found");

  if (row === undefined) return <div className="app-page container"><p className="muted">Loading…</p></div>;
  if (row === null) {
    return (
      <div className="app-page container app-page--mid">
        <h1 className="app-title">Booking not found</h1>
        <p className="app-sub"><Link to="/account">Back to my tickets</Link></p>
      </div>
    );
  }
  if (row.status === "confirmed" && row.ticket_code) {
    return <Navigate to={`/ticket/${row.ticket_code}`} replace />;
  }

  const p = row.programmes;
  const ref = bookingRef(row.id);
  const holdEnds = holdEndsAt(row);
  const expired = holdExpired(row);

  async function switchToBank() {
    if (!p) return;
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc("book_programme", { p_programme_id: row!.programme_id, p_method: "bank_transfer" });
    setBusy(false);
    if (error) setError(errorMessage(error));
    else navigate(`/bookings/${data.id}`);
  }

  async function uploadSlip() {
    if (!file || !user) return;
    setError(null);
    if (!TYPES.includes(file.type)) return setError("Upload a JPG, PNG, WebP or PDF.");
    if (file.size > MAX_BYTES) return setError("That file is over 5 MB. Try a smaller photo.");
    setBusy(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${user.id}/${row!.id}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("payment-slips").upload(path, file, { contentType: file.type });
      if (upErr) throw upErr;
      const { error } = await supabase.rpc("submit_bank_slip", { p_booking_id: row!.id, p_slip_path: path });
      if (error) throw error;
      setFile(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!confirm("Cancel this booking and release your seat?")) return;
    const { error } = await supabase.rpc("cancel_my_booking", { p_booking_id: row!.id });
    if (error) setError(errorMessage(error));
    else load();
  }

  async function payNow() {
    setBusy(true);
    setError(null);
    try {
      await startPayHere(row!.id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="app-page container app-page--mid">
      <Link to="/account" className="back-link"><ArrowLeft size={16} /> My tickets</Link>
      <div className="app-head">
        <div>
          <span className={`badge ${bookingBadge(row)}`}>{bookingStatusLabel(row)}</span>
          <h1 className="app-title" style={{ marginTop: "0.6rem" }}>{p?.title}</h1>
          <p className="app-sub">
            {p ? formatDateTime(p.starts_at) : ""} · {formatLKR(row.amount_lkr)} · {METHOD_LABEL[row.payment_method]}
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {expired && (
        <div className="alert alert-warn">
          {row.payment_method === "bank_transfer"
            ? "Your 48-hour seat hold has expired. Already transferred the money? Upload the slip below and we'll accept it if a seat is still free."
            : "Your 30-minute hold for card payment has expired, so the seat was released."}{" "}
          {p && <Link to={`/programmes/${p.slug}`}>Start a new booking</Link>}
        </div>
      )}

      {row.status === "pending_payment" && row.payment_method === "bank_transfer" && (
        <div className="card">
          <h2>1. Transfer {formatLKR(row.amount_lkr)}</h2>
          <dl className="bank">
            <dt>Bank</dt><dd>{BANK_DETAILS.bank}</dd>
            <dt>Branch</dt><dd>{BANK_DETAILS.branch}</dd>
            <dt>Account name</dt><dd>{BANK_DETAILS.accountName}</dd>
            <dt>Account no.</dt><dd className="mono">{BANK_DETAILS.accountNumber}</dd>
            <dt>Reference</dt><dd className="mono">{ref}</dd>
          </dl>
          <p className="muted small">{BANK_DETAILS.note}</p>
          {holdEnds && !expired && (
            <p className="muted small">Your seat is held until {formatDateTime(holdEnds.toISOString())}.</p>
          )}

          <h2 style={{ marginTop: "1.6rem" }}>2. Upload your slip</h2>
          <div className="field">
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <p className="field-hint">Photo or PDF, up to 5 MB.</p>
          </div>
          <div className="row">
            <button className="btn btn-primary btn-sm" disabled={!file || busy} onClick={uploadSlip}>
              <Upload size={16} /> {busy ? "Uploading…" : "Submit slip"}
            </button>
            <button className="btn btn-plain btn-sm" onClick={cancel} disabled={busy}>Cancel booking</button>
          </div>
        </div>
      )}

      {row.status === "pending_payment" && row.payment_method === "payhere" && !expired && (
        <div className="card stack">
          <p>Your seat is held for 30 minutes while you pay.</p>
          <div className="row">
            <button className="btn btn-primary btn-sm" onClick={payNow} disabled={busy}>{busy ? "Opening PayHere…" : "Pay online now"}</button>
            <button className="btn btn-ghost btn-sm" onClick={switchToBank} disabled={busy}>Pay by bank transfer instead</button>
            <button className="btn btn-plain btn-sm" onClick={cancel} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}

      {row.status === "pending_approval" && (
        <div className="alert alert-info">
          Thanks! We've received your slip and will confirm within one working day. Your ticket will appear here and in
          your email once approved. Reference <span className="mono">{ref}</span>.
        </div>
      )}

      {row.status === "rejected" && (
        <div className="card stack">
          <div className="alert alert-error" style={{ marginBottom: 0 }}>
            We couldn't verify this payment.{row.admin_note ? ` Note from the team: ${row.admin_note}` : ""}
          </div>
          {p && <Link className="btn btn-primary btn-sm" to={`/programmes/${p.slug}`}>Try booking again</Link>}
        </div>
      )}

      {row.status === "cancelled" && (
        <div className="card stack">
          <p>
            {row.admin_note === "Programme cancelled." ? "This programme was cancelled, so your booking is cancelled too." : "This booking was cancelled."}
            {row.refund_status === "due" && " Your payment will be refunded; we'll contact you about the details."}
            {row.refund_status === "refunded" && " Your payment has been refunded."}
          </p>
          {p && <Link className="btn btn-primary btn-sm" to={`/programmes/${p.slug}`}>Book again</Link>}
        </div>
      )}
    </div>
  );
}
