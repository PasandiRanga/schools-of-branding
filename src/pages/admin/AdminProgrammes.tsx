import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, type Programme } from "../../lib/supabase";
import { formatDateTime, formatLKR, MODE_LABEL } from "../../lib/format";

type Counts = Record<string, { confirmed: number; review: number; checkedIn: number; refunds: number }>;

export default function AdminProgrammes() {
  const [list, setList] = useState<Programme[] | null>(null);
  const [counts, setCounts] = useState<Counts>({});
  const [showPast, setShowPast] = useState(false);
  const [newMessages, setNewMessages] = useState(0);

  useEffect(() => {
    (async () => {
      const [{ data: progs }, { data: books }, { data: refunds }, { count: msgs }] = await Promise.all([
        supabase.from("programmes").select("*").order("starts_at", { ascending: false }),
        supabase.from("bookings").select("programme_id, status, checked_in_at").in("status", ["confirmed", "pending_approval"]),
        supabase.from("bookings").select("programme_id").eq("refund_status", "due"),
        supabase.from("contact_messages").select("id", { count: "exact", head: true }).is("handled_at", null),
      ]);
      setNewMessages(msgs ?? 0);
      const c: Counts = {};
      for (const r of refunds ?? []) (c[r.programme_id] ??= { confirmed: 0, review: 0, checkedIn: 0, refunds: 0 }).refunds++;
      for (const b of books ?? []) {
        const x = (c[b.programme_id] ??= { confirmed: 0, review: 0, checkedIn: 0, refunds: 0 });
        if (b.status === "confirmed") x.confirmed++;
        else x.review++;
        if (b.checked_in_at) x.checkedIn++;
      }
      setCounts(c);
      setList(progs ?? []);
    })();
  }, []);

  const now = Date.now();
  const visible = (list ?? []).filter((p) => showPast || new Date(p.starts_at).getTime() > now - 24 * 3600e3);
  const toReview = Object.values(counts).reduce((n, c) => n + c.review, 0);
  const refundsDue = Object.values(counts).reduce((n, c) => n + c.refunds, 0);

  return (
    <>
      <div className="app-head">
        <div>
          <h1 className="app-title">Programmes</h1>
          <p className="app-sub">Create programmes, publish them, and see who's coming.</p>
        </div>
        <Link to="/admin/programmes/new" className="btn btn-primary btn-sm">New programme</Link>
      </div>

      {toReview > 0 && (
        <div className="alert alert-warn">
          {toReview} bank slip{toReview > 1 ? "s" : ""} waiting for review. Open a programme's attendees to approve them.
        </div>
      )}
      {refundsDue > 0 && (
        <div className="alert alert-error">
          {refundsDue} refund{refundsDue > 1 ? "s" : ""} due. Open the programme's attendees and use the "Refund due" filter.
        </div>
      )}
      {newMessages > 0 && (
        <div className="alert alert-info">
          {newMessages} new contact message{newMessages > 1 ? "s" : ""}. <Link to="/admin/messages">Read them</Link>.
        </div>
      )}

      <div className="filters">
        <button className={!showPast ? "is-on" : ""} onClick={() => setShowPast(false)}>Upcoming</button>
        <button className={showPast ? "is-on" : ""} onClick={() => setShowPast(true)}>All</button>
      </div>

      {list === null ? (
        <p className="muted">Loading…</p>
      ) : visible.length === 0 ? (
        <div className="empty">No programmes yet. Create your first one.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Programme</th>
                <th>Date</th>
                <th>Price</th>
                <th>Status</th>
                <th>Attendees</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => {
                const c = counts[p.id] ?? { confirmed: 0, review: 0, checkedIn: 0, refunds: 0 };
                return (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.title}</strong>
                      <div className="muted small">{MODE_LABEL[p.mode]}</div>
                    </td>
                    <td>{formatDateTime(p.starts_at)}</td>
                    <td>{formatLKR(p.price_lkr)}</td>
                    <td>
                      <span className={`badge ${p.status === "published" ? "badge-green" : p.status === "cancelled" ? "badge-red" : "badge-grey"}`}>
                        {p.status}
                      </span>
                    </td>
                    <td>
                      {c.confirmed}{p.capacity ? ` / ${p.capacity}` : ""}
                      {c.review > 0 && <span className="badge badge-yellow" style={{ marginLeft: 6 }}>{c.review} to review</span>}
                      {c.refunds > 0 && <span className="badge badge-red" style={{ marginLeft: 6 }}>{c.refunds} refund{c.refunds > 1 ? "s" : ""} due</span>}
                      {c.checkedIn > 0 && <div className="muted small">{c.checkedIn} checked in</div>}
                    </td>
                    <td>
                      <div className="row">
                        <Link className="btn btn-primary btn-xs" to={`/admin/programmes/${p.id}/attendees`}>Attendees</Link>
                        <Link className="btn btn-plain btn-xs" to={`/admin/programmes/${p.id}`}>Edit</Link>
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
