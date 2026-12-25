import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download } from "lucide-react";
import { supabase, callFunction, errorMessage, type Booking, type Profile, type Programme } from "../../lib/supabase";
import type { Enums } from "../../lib/database.types";
import { bookingRef } from "../../lib/payhere";
import { bookingBadge, bookingStatusLabel, formatDateTime, formatLKR, holdExpired, METHOD_LABEL } from "../../lib/format";

type Row = Booking & { profile?: Pick<Profile, "full_name" | "email" | "phone"> };
type Filter = "all" | Enums<"booking_status"> | "checked_in" | "expired" | "refund_due";

const csvCell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
};

export default function AdminAttendees() {
  const { id = "" } = useParams();
  const [programme, setProgramme] = useState<Programme | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: p }, { data: books }] = await Promise.all([
      supabase.from("programmes").select("*").eq("id", id).maybeSingle(),
      supabase.from("bookings").select("*").eq("programme_id", id).order("created_at"),
    ]);
    setProgramme(p ?? null);
    const ids = [...new Set((books ?? []).map((b) => b.user_id))];
    const { data: profs } = ids.length
      ? await supabase.from("profiles").select("id, full_name, email, phone").in("id", ids)
      : { data: [] as (Pick<Profile, "id" | "full_name" | "email" | "phone">)[] };
    const byId = new Map((profs ?? []).map((x) => [x.id, x]));
    setRows((books ?? []).map((b) => ({ ...b, profile: byId.get(b.user_id) })));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => {
      const keep =
        filter === "all" ? true
        : filter === "checked_in" ? !!r.checked_in_at
        : filter === "expired" ? holdExpired(r)
        : filter === "refund_due" ? r.refund_status === "due"
        : filter === "pending_payment" ? r.status === "pending_payment" && !holdExpired(r)
        : r.status === filter;
      if (!keep) return false;
      if (!term) return true;
      return [r.profile?.full_name, r.profile?.email, r.profile?.phone, r.ticket_code, bookingRef(r.id)]
        .some((v) => v?.toLowerCase().includes(term));
    });
  }, [rows, filter, q]);

  const stats = useMemo(() => {
    const r = rows ?? [];
    const confirmed = r.filter((x) => x.status === "confirmed");
    return {
      confirmed: confirmed.length,
      review: r.filter((x) => x.status === "pending_approval").length,
      checkedIn: r.filter((x) => x.checked_in_at).length,
      refundsDue: r.filter((x) => x.refund_status === "due").length,
      revenue: confirmed.reduce((n, x) => n + Number(x.amount_lkr), 0),
    };
  }, [rows]);

  async function act(r: Row, fn: () => Promise<{ error: unknown } | void>, ok: string) {
    setBusyId(r.id);
    setMsg(null);
    try {
      const res = await fn();
      if (res && res.error) throw res.error;
      setMsg({ kind: "ok", text: ok });
      await load();
    } catch (err) {
      setMsg({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  const approve = (r: Row) =>
    act(r, async () => {
      const first = await supabase.rpc("approve_booking", { p_booking_id: r.id });
      if (!first.error || !first.error.message.startsWith("FULL:")) return first;
      // The programme is already full: only go over capacity if the admin says so.
      const detail = first.error.message.replace(/^FULL:\s*/, "").replace(/\.$/, "");
      if (!confirm(`This programme is full (${detail}). Approve anyway and go over capacity?`)) {
        throw new Error("Not approved: the programme is full. Reject the slip or add seats first.");
      }
      return supabase.rpc("approve_booking", { p_booking_id: r.id, p_force: true });
    }, `Approved ${r.profile?.full_name || "booking"}. Pass issued.`);
  const reject = (r: Row) => {
    const note = prompt("Reason (shown to the attendee):", "We couldn't match this slip to a payment.");
    if (note === null) return;
    act(r, async () => supabase.rpc("reject_booking", { p_booking_id: r.id, p_note: note }), "Booking rejected.");
  };
  const markPaid = (r: Row) => {
    if (!confirm(`Mark ${r.profile?.full_name || "this booking"} as paid (${formatLKR(r.amount_lkr)}) and issue the pass? Use this for cash, or a transfer you've checked yourself.`)) return;
    approve(r);
  };
  const cancelBooking = (r: Row) => {
    const paid = r.amount_lkr > 0 && (r.status === "confirmed" || r.status === "pending_approval");
    const note = prompt(
      `Cancel ${r.profile?.full_name || "this booking"}?${paid ? " It will be marked as a refund due." : ""}\n\nReason (shown to the attendee):`,
      "Cancelled at your request.",
    );
    if (note === null) return;
    act(r, async () => supabase.rpc("admin_cancel_booking", { p_booking_id: r.id, p_note: note }),
      paid ? "Booking cancelled. It's now listed under Refund due." : "Booking cancelled.");
  };
  const markRefunded = (r: Row) => {
    if (!confirm(`Confirm you've refunded ${formatLKR(r.amount_lkr)} to ${r.profile?.full_name || "this person"}?`)) return;
    act(r, async () => supabase.rpc("admin_mark_refunded", { p_booking_id: r.id }), "Marked as refunded.");
  };
  const checkIn = (r: Row) =>
    act(r, async () => supabase.rpc("check_in_ticket", { p_ticket_code: r.ticket_code! }), `${r.profile?.full_name || "Attendee"} checked in.`);
  const resend = (r: Row) =>
    act(r, async () => {
      const res = await callFunction<{ sent?: boolean }>("send-ticket", { booking_id: r.id, resend: true });
      if (!res.sent) throw new Error("Email isn't set up yet (RESEND_API_KEY / SITE_URL missing).");
    }, "Pass emailed.");

  async function viewSlip(r: Row) {
    if (!r.slip_path) return;
    // open the tab during the click (browsers block popups opened after an await), then load the slip into it
    const tab = window.open("about:blank", "_blank");
    const { data, error } = await supabase.storage.from("payment-slips").createSignedUrl(r.slip_path, 300);
    if (error || !data) {
      tab?.close();
      return setMsg({ kind: "error", text: errorMessage(error) });
    }
    if (tab) {
      tab.opener = null;
      tab.location.href = data.signedUrl;
    } else {
      window.location.assign(data.signedUrl);
    }
  }

  function exportCsv() {
    const head = ["Name", "Email", "Phone", "Status", "Method", "Amount (LKR)", "Pass", "Reference", "Booked", "Checked in"];
    const lines = shown.map((r) => [
      r.profile?.full_name, r.profile?.email, r.profile?.phone, bookingStatusLabel(r), METHOD_LABEL[r.payment_method],
      r.amount_lkr, r.ticket_code, bookingRef(r.id), formatDateTime(r.created_at), r.checked_in_at ? formatDateTime(r.checked_in_at) : "",
    ].map(csvCell).join(","));
    const blob = new Blob(["\uFEFF" + [head.map(csvCell).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${programme?.slug || "attendees"}-attendees.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (rows === null) return <p className="muted">Loading…</p>;
  if (!programme) return <p>Programme not found. <Link to="/admin">Back</Link></p>;

  const FILTERS: [Filter, string][] = [
    ["all", "All"], ["confirmed", "Confirmed"], ["pending_approval", "To review"], ["pending_payment", "Awaiting payment"],
    ["checked_in", "Checked in"], ["refund_due", "Refund due"], ["expired", "Hold expired"], ["rejected", "Rejected"], ["cancelled", "Cancelled"],
  ];

  return (
    <>
      <Link to="/admin" className="back-link"><ArrowLeft size={16} /> Programmes</Link>
      <div className="app-head">
        <div>
          <h1 className="app-title">{programme.title}</h1>
          <p className="app-sub">{formatDateTime(programme.starts_at)} · {formatLKR(programme.price_lkr)}</p>
        </div>
        <div className="row">
          <Link className="btn btn-plain btn-sm" to={`/admin/programmes/${id}`}>Edit</Link>
          <button className="btn btn-ghost btn-sm" onClick={exportCsv}><Download size={16} /> Export CSV</button>
        </div>
      </div>

      <div className="stats">
        <div className="stat-box"><b>{stats.confirmed}{programme.capacity ? ` / ${programme.capacity}` : ""}</b><span>Confirmed</span></div>
        <div className="stat-box"><b>{stats.review}</b><span>Slips to review</span></div>
        <div className="stat-box"><b>{stats.checkedIn}</b><span>Checked in</span></div>
        {stats.refundsDue > 0 && <div className="stat-box"><b>{stats.refundsDue}</b><span>Refunds due</span></div>}
        <div className="stat-box"><b>{formatLKR(stats.revenue).replace("Free", "LKR 0")}</b><span>Collected</span></div>
      </div>

      {msg && <div className={`alert alert-${msg.kind}`}>{msg.text}</div>}

      <div className="row" style={{ justifyContent: "space-between", marginBottom: "0.4rem" }}>
        <div className="filters" style={{ marginBottom: 0 }}>
          {FILTERS.map(([k, label]) => (
            <button key={k} className={filter === k ? "is-on" : ""} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        <div className="field search-field">
          <input placeholder="Search name, email, pass…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search attendees" />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="empty" style={{ marginTop: "1rem" }}>No one here yet.</div>
      ) : (
        <div className="table-wrap" style={{ marginTop: "1rem" }}>
          <table className="table table--cards">
            <thead>
              <tr><th>Attendee</th><th>Status</th><th>Payment</th><th>Pass</th><th>Booked</th><th></th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.profile?.full_name || "No name"}</strong>
                    <div className="muted small">{r.profile?.email}</div>
                    {r.profile?.phone && <div className="muted small">{r.profile.phone}</div>}
                  </td>
                  <td data-label="Status">
                    <span className={`badge ${bookingBadge(r)}`}>{bookingStatusLabel(r)}</span>
                    {r.checked_in_at && <div className="muted small">In at {formatDateTime(r.checked_in_at)}</div>}
                    {r.refund_status === "due" && <div><span className="badge badge-red">Refund due</span></div>}
                    {r.refund_status === "refunded" && <div className="muted small">Refunded {r.refunded_at ? formatDateTime(r.refunded_at) : ""}</div>}
                    {r.admin_note && <div className="muted small">Note: {r.admin_note}</div>}
                  </td>
                  <td data-label="Payment">
                    {METHOD_LABEL[r.payment_method]}
                    <div className="muted small">{formatLKR(r.amount_lkr)} · <span className="mono">{bookingRef(r.id)}</span></div>
                  </td>
                  <td className="mono" data-label="Pass">{r.ticket_code ?? "None yet"}</td>
                  <td className="small" data-label="Booked">{formatDateTime(r.created_at)}</td>
                  <td>
                    <div className="row">
                      {r.slip_path && <button className="btn btn-plain btn-xs" onClick={() => viewSlip(r)}>View slip</button>}
                      {r.status === "pending_approval" && (
                        <>
                          <button className="btn btn-primary btn-xs" disabled={busyId === r.id} onClick={() => approve(r)}>Approve</button>
                          <button className="btn btn-danger btn-xs" disabled={busyId === r.id} onClick={() => reject(r)}>Reject</button>
                        </>
                      )}
                      {r.status === "confirmed" && !r.checked_in_at && (
                        <button className="btn btn-accent btn-xs" disabled={busyId === r.id} onClick={() => checkIn(r)}>Check in</button>
                      )}
                      {r.status === "pending_payment" && (
                        <button className="btn btn-primary btn-xs" disabled={busyId === r.id} onClick={() => markPaid(r)}>Mark paid</button>
                      )}
                      {r.status === "confirmed" && (
                        <button className="btn btn-plain btn-xs" disabled={busyId === r.id} onClick={() => resend(r)}>Email pass</button>
                      )}
                      {r.refund_status === "due" && (
                        <button className="btn btn-accent btn-xs" disabled={busyId === r.id} onClick={() => markRefunded(r)}>Mark refunded</button>
                      )}
                      {["confirmed", "pending_payment", "pending_approval"].includes(r.status) && (
                        <button className="btn btn-plain btn-xs" disabled={busyId === r.id} onClick={() => cancelBooking(r)}>Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
