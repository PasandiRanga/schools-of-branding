import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, UserPlus } from "lucide-react";
import { supabase, errorMessage, type Programme } from "../../lib/supabase";
import { downloadCsv } from "../../lib/csv";
import { formatDateTime, formatLKR } from "../../lib/format";
import { balance, money, PAY_BADGE, PAY_LABEL, PAY_METHODS, type Registration } from "../../lib/registrations";
import { ONLINE_BOOKING } from "../../config";

type Filter = "all" | "paid" | "partial" | "unpaid" | "in" | "cancelled";
const FILTERS: [Filter, string][] = [
  ["all", "All"], ["paid", "Fully paid"], ["partial", "Part paid"], ["unpaid", "Not paid"], ["in", "Checked in"], ["cancelled", "Cancelled"],
];
const digits = (s: string) => s.replace(/\D/g, "").slice(-9);

export default function AdminCustomers() {
  const { id = "" } = useParams();
  const [event, setEvent] = useState<Programme | null>(null);
  const [rows, setRows] = useState<Registration[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Registration | "new" | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const [{ data: p }, { data, error }] = await Promise.all([
      supabase.from("programmes").select("*").eq("id", id).maybeSingle(),
      supabase.from("registrations").select("*").eq("programme_id", id).order("created_at", { ascending: false }),
    ]);
    if (error) setMsg({ kind: "error", text: errorMessage(error) });
    setEvent(p ?? null);
    setRows(data ?? []);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (rows === null) return <p className="muted">Loading…</p>;
  if (!event) return <p>Event not found. <Link to="/admin">Back</Link></p>;

  const active = rows.filter((r) => r.status === "active");
  const sum = (f: (r: Registration) => number) => active.reduce((n, r) => n + f(r), 0);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) =>
    (filter === "cancelled" ? r.status === "cancelled"
      : r.status === "active" && (filter === "all" || (filter === "in" ? Boolean(r.checked_in_at)
        : filter === "paid" ? ["paid", "free"].includes(r.payment_status) : r.payment_status === filter))) &&
    (!needle || [r.full_name, r.phone, r.email, r.pass_code].some((v) => v?.toLowerCase().includes(needle)) ||
      (needle.replace(/\D/g, "").length > 3 && digits(r.phone).includes(digits(needle)))));

  async function setStatus(r: Registration, status: Registration["status"]) {
    if (status === "cancelled" && !confirm(
      `Cancel ${r.full_name}'s registration? Their pass stops working.${Number(r.paid_lkr) > 0 ? ` They have paid ${money(r.paid_lkr)}, so sort out any refund with them.` : ""}`)) return;
    const { error } = await supabase.from("registrations").update({ status }).eq("id", r.id);
    setMsg(error ? { kind: "error", text: errorMessage(error) } : { kind: "ok", text: `${r.full_name}: ${status === "cancelled" ? "cancelled" : "restored"}.` });
    load();
  }

  const exportCsv = () =>
    downloadCsv(`${event.slug}-customers.csv`, [
      ["Name", "Phone", "Email", "Payment", "Price (LKR)", "Paid (LKR)", "Balance (LKR)", "Method", "Pass", "Status", "Registered", "Checked in", "Notes"],
      ...shown.map((r) => [
        r.full_name, r.phone, r.email, PAY_LABEL[r.payment_status], r.price_lkr, r.paid_lkr, balance(r),
        r.payment_method ? PAY_METHODS[r.payment_method] : "", r.pass_code, r.status, formatDateTime(r.created_at),
        r.checked_in_at ? formatDateTime(r.checked_in_at) : "", r.notes,
      ]),
    ]);

  return (
    <>
      <Link to="/admin" className="back-link"><ArrowLeft size={16} /> Events</Link>
      <div className="app-head">
        <div>
          <h1 className="app-title">{event.title}</h1>
          <p className="app-sub">{formatDateTime(event.starts_at)} · {formatLKR(event.price_lkr)}</p>
        </div>
        <div className="row">
          <button className="btn btn-primary btn-sm" onClick={() => { setMsg(null); setEditing("new"); }}><UserPlus size={16} /> Add customer</button>
          <Link className="btn btn-plain btn-sm" to={`/admin/programmes/${id}`}>Edit event</Link>
          <button className="btn btn-plain btn-sm" onClick={exportCsv} disabled={!shown.length}><Download size={16} /> Export CSV</button>
          {ONLINE_BOOKING && <Link className="btn btn-plain btn-sm" to={`/admin/programmes/${id}/attendees`}>Online bookings</Link>}
        </div>
      </div>

      {event.status === "cancelled" && <div className="alert alert-error">This event is cancelled, so its passes are not valid.</div>}
      {msg && <div className={`alert alert-${msg.kind}`} role="status">{msg.text}</div>}

      {editing && (
        <CustomerForm
          key={editing === "new" ? "new" : editing.id}
          event={event} rows={active} row={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(r) => { setEditing(null); setMsg({ kind: "ok", text: `${r.full_name} saved.` }); load(); }}
        />
      )}

      <div className="stats">
        <div className="stat-box"><b>{active.length}{event.capacity ? ` / ${event.capacity}` : ""}</b><span>Customers</span></div>
        <div className="stat-box"><b>{money(sum((r) => Number(r.paid_lkr)))}</b><span>Collected</span></div>
        <div className="stat-box"><b>{money(sum(balance))}</b><span>Balance to collect</span></div>
        <div className="stat-box"><b>{active.filter((r) => r.checked_in_at).length}</b><span>Checked in</span></div>
      </div>

      <div className="row" style={{ justifyContent: "space-between", marginBottom: "1rem" }}>
        <div className="filters" style={{ marginBottom: 0 }}>
          {FILTERS.map(([k, label]) => (
            <button key={k} className={filter === k ? "is-on" : ""} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        <div className="field search-field">
          <input placeholder="Search name, phone, pass…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="empty">{rows.length ? "No customers match." : "No customers yet. When someone calls, use Add customer."}</div>
      ) : (
        <div className="table-wrap">
          <table className="table table--cards">
            <thead><tr><th>Customer</th><th>Payment</th><th>Pass</th><th>Registered</th><th></th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.full_name}</strong>
                    <div className="muted small">{r.phone}</div>
                    {r.email && <div className="muted small">{r.email}</div>}
                    {r.notes && <div className="muted small">Note: {r.notes}</div>}
                  </td>
                  <td data-label="Payment">
                    <span className={`badge ${PAY_BADGE[r.payment_status]}`}>{PAY_LABEL[r.payment_status]}</span>
                    {r.payment_status !== "free" && (
                      <div className="muted small">
                        {money(r.paid_lkr)} of {money(r.price_lkr)}
                        {balance(r) > 0 && <> · <strong>{money(balance(r))} due</strong></>}
                      </div>
                    )}
                  </td>
                  <td data-label="Pass">
                    <span className="mono">{r.pass_code}</span>
                    {r.checked_in_at && <div className="muted small">In at {formatDateTime(r.checked_in_at)}</div>}
                  </td>
                  <td className="small" data-label="Registered">{formatDateTime(r.created_at)}</td>
                  <td>
                    <div className="row">
                      {r.status === "active" ? (
                        <>
                          <Link className="btn btn-primary btn-xs" to={`/pass/${r.pass_code}`}>QR pass</Link>
                          <button className="btn btn-plain btn-xs" onClick={() => { setMsg(null); setEditing(r); }}>Edit</button>
                          <button className="btn btn-plain btn-xs" onClick={() => setStatus(r, "cancelled")}>Cancel</button>
                        </>
                      ) : (
                        <button className="btn btn-plain btn-xs" onClick={() => setStatus(r, "active")}>Restore</button>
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

function CustomerForm({ event, rows, row, onClose, onSaved }: {
  event: Programme; rows: Registration[]; row: Registration | null; onClose: () => void; onSaved: (r: Registration) => void;
}) {
  const navigate = useNavigate();
  const form = useRef<HTMLFormElement>(null);
  const [f, setF] = useState({
    name: row?.full_name ?? "", phone: row?.phone ?? "", email: row?.email ?? "", notes: row?.notes ?? "",
    price: String(row?.price_lkr ?? event.price_lkr), paid: row ? String(row.paid_lkr) : "",
    method: row?.payment_method ?? "",
  });
  const [pay, setPay] = useState<"full" | "part" | "none" | "">(
    row ? ({ paid: "full", partial: "part", unpaid: "none", free: "full" } as const)[row.payment_status] : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    form.current?.scrollIntoView({ block: "center" });
    form.current?.querySelector("input")?.focus({ preventScroll: true });
  }, []);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((v) => ({ ...v, [k]: e.target.value }));
  const price = Number(f.price || 0);
  const paid = price === 0 || pay === "none" ? 0 : pay === "full" ? price : Number(f.paid || 0);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const phone = f.phone.trim();
    if (!f.name.trim()) return setError("Enter the customer's name.");
    if (!/^[+0-9 ()-]{9,20}$/.test(phone) || phone.replace(/\D/g, "").length < 9) return setError("Enter a valid phone number.");
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError("Check the email address, or leave it empty.");
    if (!Number.isFinite(price) || price < 0) return setError("The price must be 0 or more.");
    if (price > 0) {
      if (!pay) return setError("Choose what the customer has paid.");
      if (pay === "part" && !(paid > 0 && paid < price)) return setError(`The amount paid must be more than 0 and less than ${money(price)}.`);
      if (paid > 0 && !f.method) return setError("Choose how they paid.");
    }
    if (!row) {
      const same = rows.find((r) => digits(r.phone) === digits(phone));
      if (same && !confirm(`${same.full_name} is already registered with this phone number. Add another customer?`)) return;
      if (event.capacity && rows.length >= event.capacity &&
        !confirm(`This event is full (${rows.length} of ${event.capacity} seats). Add this customer anyway?`)) return;
    }
    const values = {
      full_name: f.name.trim(), phone, email: f.email.trim() || null, notes: f.notes.trim() || null,
      price_lkr: price, paid_lkr: paid,
      payment_method: paid > 0 ? (f.method as Registration["payment_method"]) : null,
    };
    setBusy(true);
    const { data, error } = row
      // refuse to save over a payment someone else recorded while this form was open
      ? await supabase.from("registrations").update(values).eq("id", row.id).eq("paid_lkr", row.paid_lkr).select().maybeSingle()
      : await supabase.from("registrations").insert({ ...values, programme_id: event.id }).select().single();
    setBusy(false);
    if (error) return setError(`Couldn't save: ${errorMessage(error)}`);
    if (!data) return setError("Someone else changed this customer's payment. Close this form, refresh the page and try again.");
    if (row) onSaved(data);
    else navigate(`/pass/${data.pass_code}`); // straight to the QR, ready to send
  }

  return (
    <form ref={form} className="card" style={{ marginBottom: "1.4rem" }} onSubmit={onSubmit} noValidate>
      <h2>{row ? `Edit ${row.full_name}` : "Add customer"}</h2>
      <div className="field-row">
        <div className="field"><label htmlFor="c-name">Full name</label><input id="c-name" autoComplete="off" maxLength={120} value={f.name} onChange={set("name")} /></div>
        <div className="field"><label htmlFor="c-phone">Phone number</label><input id="c-phone" type="tel" autoComplete="off" placeholder="07X XXX XXXX" value={f.phone} onChange={set("phone")} /></div>
        <div className="field"><label htmlFor="c-email">Email (optional)</label><input id="c-email" type="email" autoComplete="off" value={f.email} onChange={set("email")} /></div>
        <div className="field"><label htmlFor="c-price">Price for this customer (LKR)</label><input id="c-price" type="number" min={0} step="0.01" value={f.price} onChange={set("price")} /></div>
      </div>
      {price > 0 && (
        <>
          <div className="pay-choice" role="radiogroup" aria-label="Payment">
            {([["full", "Full payment"], ["part", "Half or part payment"], ["none", "Not paid yet"]] as const).map(([k, label]) => (
              <label key={k} className={pay === k ? "is-on" : ""}>
                <input type="radio" name="pay" checked={pay === k} onChange={() => {
                  setPay(k);
                  if (k === "part" && !(Number(f.paid) > 0 && Number(f.paid) < price)) setF((v) => ({ ...v, paid: String(Math.round(price * 50) / 100) }));
                }} />
                {label}
              </label>
            ))}
          </div>
          {(pay === "full" || pay === "part") && (
            <div className="field-row">
              <div className="field">
                <label htmlFor="c-paid">Amount paid (LKR)</label>
                <input id="c-paid" type="number" min={0} step="0.01" value={pay === "full" ? String(price) : f.paid} readOnly={pay === "full"} onChange={set("paid")} />
                {pay === "part" && paid > 0 && paid < price && <p className="field-hint">Balance: {money(price - paid)}</p>}
              </div>
              <div className="field">
                <label htmlFor="c-method">Paid by</label>
                <select id="c-method" value={f.method} onChange={set("method")}>
                  <option value="">Choose…</option>
                  {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
          )}
        </>
      )}
      <div className="field"><label htmlFor="c-notes">Notes (optional)</label><textarea id="c-notes" rows={2} maxLength={1000} value={f.notes} onChange={set("notes")} /></div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="row">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "Saving…" : row ? "Save changes" : "Save and create QR pass"}</button>
        <button type="button" className="btn btn-plain btn-sm" onClick={onClose}>Close</button>
      </div>
    </form>
  );
}
