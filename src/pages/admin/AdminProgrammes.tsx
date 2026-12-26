import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, type Programme } from "../../lib/supabase";
import { balance, money } from "../../lib/registrations";
import { formatDateTime, formatLKR, hasEnded, MODE_LABEL } from "../../lib/format";

type Counts = Record<string, { confirmed: number; review: number; checkedIn: number; refunds: number; due: number }>;
const none = () => ({ confirmed: 0, review: 0, checkedIn: 0, refunds: 0, due: 0 });

export default function AdminProgrammes() {
  const [list, setList] = useState<Programme[] | null>(null);
  const [counts, setCounts] = useState<Counts>({});
  const [show, setShow] = useState<"upcoming" | "past" | "all">("upcoming");
  const [newMessages, setNewMessages] = useState(0);

  useEffect(() => {
    (async () => {
      const [{ data: progs }, { data: books }, { data: refunds }, { count: msgs }, { data: regs }] = await Promise.all([
        supabase.from("programmes").select("*").order("starts_at", { ascending: false }),
        supabase.from("bookings").select("programme_id, status, checked_in_at").in("status", ["confirmed", "pending_approval"]),
        supabase.from("bookings").select("programme_id").eq("refund_status", "due"),
        supabase.from("contact_messages").select("id", { count: "exact", head: true }).is("handled_at", null),
        supabase.from("registrations").select("programme_id, price_lkr, paid_lkr, checked_in_at").eq("status", "active"),
      ]);
      setNewMessages(msgs ?? 0);
      const c: Counts = {};
      for (const r of refunds ?? []) (c[r.programme_id] ??= none()).refunds++;
      for (const r of regs ?? []) {
        const x = (c[r.programme_id] ??= none());
        x.confirmed++;
        x.due += balance(r);
        if (r.checked_in_at) x.checkedIn++;
      }
      for (const b of books ?? []) {
        const x = (c[b.programme_id] ??= none());
        if (b.status === "confirmed") x.confirmed++;
        else x.review++;
        if (b.checked_in_at) x.checkedIn++;
      }
      setCounts(c);
      setList(progs ?? []);
    })();
  }, []);

  const visible = (list ?? []).filter((p) => show === "all" || hasEnded(p) === (show === "past"));
  const toReview = Object.values(counts).reduce((n, c) => n + c.review, 0);
  const refundsDue = Object.values(counts).reduce((n, c) => n + c.refunds, 0);

  return (
    <>
      <div className="app-head">
        <div>
          <h1 className="app-title">Events</h1>
          <p className="app-sub">Create an event, then add customers to it when they call.</p>
        </div>
        <Link to="/admin/programmes/new" className="btn btn-primary btn-sm">New event</Link>
      </div>

      {toReview > 0 && (
        <div className="alert alert-warn">
          {toReview} bank slip{toReview > 1 ? "s" : ""} waiting for review. Open the event's online bookings to approve them.
        </div>
      )}
      {refundsDue > 0 && (
        <div className="alert alert-error">
          {refundsDue} refund{refundsDue > 1 ? "s" : ""} due. Open the event's online bookings and use the "Refund due" filter.
        </div>
      )}
      {newMessages > 0 && (
        <div className="alert alert-info">
          {newMessages} new contact message{newMessages > 1 ? "s" : ""}. <Link to="/admin/messages">Read them</Link>.
        </div>
      )}

      <div className="filters">
        {(["upcoming", "past", "all"] as const).map((k) => (
          <button key={k} className={show === k ? "is-on" : ""} onClick={() => setShow(k)}>
            {{ upcoming: "Upcoming", past: "Past events", all: "All" }[k]}
          </button>
        ))}
      </div>

      {list === null ? (
        <p className="muted">Loading…</p>
      ) : visible.length === 0 ? (
        <div className="empty">
          {show === "past" ? (
            <>No past events yet. <Link to="/admin/past-events/new">Add one with photos</Link>.</>
          ) : show === "upcoming" ? (
            "No upcoming events. Create one to start registering customers."
          ) : (
            "No events yet. Create your first one."
          )}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table table--cards">
            <thead>
              <tr>
                <th>Event</th>
                <th>Date</th>
                <th>Price</th>
                <th>Status</th>
                <th>Customers</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => {
                const c = counts[p.id] ?? none();
                return (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.title}</strong>
                      <div className="muted small">
                        {MODE_LABEL[p.mode]}
                        {hasEnded(p) && ` · ${p.gallery.length} photo${p.gallery.length === 1 ? "" : "s"}`}
                      </div>
                    </td>
                    <td data-label="Date">{formatDateTime(p.starts_at)}</td>
                    <td data-label="Price">{formatLKR(p.price_lkr)}</td>
                    <td data-label="Status">
                      <span className={`badge ${p.status === "published" ? "badge-green" : p.status === "cancelled" ? "badge-red" : "badge-grey"}`}>
                        {p.status}
                      </span>
                    </td>
                    <td data-label="Customers">
                      {c.confirmed}{p.capacity ? ` / ${p.capacity}` : ""}
                      {c.review > 0 && <span className="badge badge-yellow" style={{ marginLeft: 6 }}>{c.review} to review</span>}
                      {c.refunds > 0 && <span className="badge badge-red" style={{ marginLeft: 6 }}>{c.refunds} refund{c.refunds > 1 ? "s" : ""} due</span>}
                      {c.due > 0 && <div className="muted small">{money(c.due)} to collect</div>}
                      {c.checkedIn > 0 && <div className="muted small">{c.checkedIn} checked in</div>}
                    </td>
                    <td>
                      <div className="row">
                        <Link className="btn btn-primary btn-xs" to={`/admin/programmes/${p.id}/customers`}>Customers</Link>
                        <Link className="btn btn-plain btn-xs" to={`/admin/programmes/${p.id}`}>
                          {hasEnded(p) && p.status === "published" ? "Photos & details" : "Edit"}
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
