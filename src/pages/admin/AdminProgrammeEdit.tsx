import { ONLINE_BOOKING } from "../../config";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { supabase, errorMessage } from "../../lib/supabase";
import type { Enums, TablesInsert } from "../../lib/database.types";
import { shrinkImage } from "../../lib/image";
import { fromLocalInput, hasEnded, slugify, toLocalInput } from "../../lib/format";

type Form = {
  title: string;
  slug: string;
  summary: string;
  description: string;
  category: string;
  image_url: string;
  mode: Enums<"programme_mode">;
  venue: string;
  starts_at: string;
  ends_at: string;
  capacity: string;
  price_lkr: string;
  status: Enums<"programme_status">;
  meeting_link: string;
  attendee_notes: string;
  recap: string;
  gallery: string[];
};

const EMPTY: Form = {
  title: "", slug: "", summary: "", description: "", category: "", image_url: "",
  mode: "in_person", venue: "", starts_at: "", ends_at: "", capacity: "", price_lkr: "0",
  status: "draft", meeting_link: "", attendee_notes: "", recap: "", gallery: [],
};

const MAX_PHOTOS = 40;

const CATEGORIES = ["Branding", "Marketing", "Content creation", "Social media", "Packaging design", "Business launch", "Workshop"];

/** `past` opens the form for an event that was already held: visible right away, no booking fields. */
export default function AdminProgrammeEdit({ past = false }: { past?: boolean }) {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const [f, setF] = useState<Form>(past ? { ...EMPTY, status: "published" } : EMPTY);
  const [savedGallery, setSavedGallery] = useState<string[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [savedStatus, setSavedStatus] = useState<Form["status"] | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  const [saved, setSaved] = useState(Boolean((location.state as { saved?: boolean } | null)?.saved));

  useEffect(() => {
    if (isNew) return;
    (async () => {
      const [{ data: p }, { data: priv }] = await Promise.all([
        supabase.from("programmes").select("*").eq("id", id).maybeSingle(),
        supabase.from("programme_private").select("*").eq("programme_id", id).maybeSingle(),
      ]);
      if (p) {
        setF({
          title: p.title, slug: p.slug, summary: p.summary ?? "", description: p.description ?? "",
          category: p.category ?? "", image_url: p.image_url ?? "", mode: p.mode, venue: p.venue ?? "",
          starts_at: toLocalInput(p.starts_at), ends_at: toLocalInput(p.ends_at),
          capacity: p.capacity?.toString() ?? "", price_lkr: String(p.price_lkr), status: p.status,
          meeting_link: priv?.meeting_link ?? "", attendee_notes: priv?.attendee_notes ?? "",
          recap: p.recap ?? "", gallery: p.gallery,
        });
        setSavedGallery(p.gallery);
        setSlugTouched(true);
        setSavedStatus(p.status);
      }
      setLoading(false);
    })();
  }, [id, isNew]);

  const set = <K extends keyof Form>(k: K) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const v = e.target.value as Form[K];
      setF((prev) => {
        const next = { ...prev, [k]: v };
        if (k === "title" && !slugTouched) next.slug = slugify(String(v));
        return next;
      });
      setSaved(false);
    };

  async function storeImage(file: File) {
    const blob = await shrinkImage(file);
    const name = slugify(file.name.replace(/\.[^.]+$/, "")) || "photo";
    const path = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${name}.jpeg`;
    const { error } = await supabase.storage.from("programme-images").upload(path, blob, { contentType: "image/jpeg" });
    if (error) throw error;
    return supabase.storage.from("programme-images").getPublicUrl(path).data.publicUrl;
  }

  async function uploadImage(file: File) {
    setError(null);
    setUploading("Uploading the cover image…");
    try {
      const url = await storeImage(file);
      setF((prev) => ({ ...prev, image_url: url }));
      setSaved(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(null);
    }
  }

  async function uploadPhotos(files: File[]) {
    setError(null);
    const room = MAX_PHOTOS - f.gallery.length;
    const failed: string[] = [];
    for (const [i, file] of files.slice(0, room).entries()) {
      setUploading(`Uploading photo ${i + 1} of ${Math.min(files.length, room)}…`);
      try {
        const url = await storeImage(file);
        setF((prev) => ({ ...prev, gallery: [...prev.gallery, url] }));
        setSaved(false);
      } catch (err) {
        failed.push(errorMessage(err));
      }
    }
    setUploading(null);
    if (files.length > room) failed.push(`An event can have up to ${MAX_PHOTOS} photos, so ${files.length - room} were left out.`);
    if (failed.length) setError(failed.join(" "));
  }

  /** Deletes photos from storage once the saved programme no longer uses them. */
  async function removeStored(urls: string[]) {
    const marker = "/programme-images/";
    const paths = urls.filter((u) => u.includes(marker)).map((u) => decodeURIComponent(u.split(marker)[1]));
    if (paths.length) await supabase.storage.from("programme-images").remove(paths);
  }

  /** Shows the problem next to the save button and takes the admin to the field to fix. */
  function fail(message: string, field?: string) {
    setError(message);
    setSaved(false);
    requestAnimationFrame(() => {
      const el = field ? document.getElementById(field) : null;
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.focus({ preventScroll: true });
      }
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!f.title.trim()) return fail("Give the event a title.", "title");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug))
      return fail("The link name can only use lowercase letters, numbers and dashes, like brand-bootcamp.", "slug");
    const starts = fromLocalInput(f.starts_at);
    const ends = fromLocalInput(f.ends_at);
    if (!starts) return fail("Pick a start date and a start time.", "start");
    if (f.ends_at && !ends) return fail("Pick both a date and a time for the end, or clear it.", "end");
    if (past && new Date(starts).getTime() > Date.now())
      return fail("A past event needs a date that has already passed. For a future date, use New event.", "start");
    if (ends && ends <= starts) return fail("The end time must be after the start time.", "end");
    if (f.mode !== "online" && !f.venue.trim() && f.status === "published")
      return fail("Add a venue, or set the format to Online.", "venue");
    if (f.meeting_link.trim() && !/^https?:\/\/\S+$/i.test(f.meeting_link.trim()))
      return fail("The meeting link should start with https://", "link");
    const price = Number(f.price_lkr || 0);
    if (!Number.isFinite(price) || price < 0) return fail("Price must be 0 (free) or more.", "price");
    if (ONLINE_BOOKING && price > 0 && price < 50) return fail("Paid events must cost at least LKR 50 (PayHere's minimum). Use 0 for free.", "price");
    if (f.capacity && !(parseInt(f.capacity, 10) >= 1)) return fail("Seats must be 1 or more, or leave it empty for unlimited.", "cap");

    if (!isNew && f.status === "cancelled" && savedStatus !== "cancelled") {
      const { count } = await supabase
        .from("bookings")
        .select("id", { count: "exact", head: true })
        .eq("programme_id", id!)
        .in("status", ["confirmed", "pending_approval", "pending_payment"]);
      const { count: customers } = await supabase
        .from("registrations").select("id", { count: "exact", head: true }).eq("programme_id", id!).eq("status", "active");
      const n = count ?? 0;
      const called = customers ? `${customers} registered customer${customers === 1 ? "" : "s"} won't be told automatically, so call them. Their passes stop working. ` : "";
      const ok = confirm(
        called + (n > 0
          ? `Cancel this event? ${n === 1 ? "The 1 booking" : `All ${n} bookings`} will be cancelled, everyone gets an email, and people who paid are listed under "Refund due". This can't be undone.`
          : "Cancel this event? It stays visible as Cancelled."),
      );
      if (!ok) return;
    }

    const row: TablesInsert<"programmes"> = {
      title: f.title.trim(), slug: f.slug, summary: f.summary.trim() || null, description: f.description.trim() || null,
      category: f.category || null, image_url: f.image_url.trim() || null, mode: f.mode,
      venue: f.mode === "online" ? null : f.venue.trim() || null, starts_at: starts, ends_at: ends,
      capacity: f.capacity ? Math.max(1, parseInt(f.capacity, 10)) : null, price_lkr: price, status: f.status,
      recap: f.recap.trim() || null, gallery: f.gallery,
    };

    setBusy(true);
    try {
      let programmeId = id;
      if (isNew) {
        const { data, error } = await supabase.from("programmes").insert(row).select("id").single();
        if (error) throw error;
        programmeId = data.id;
      } else {
        const { error } = await supabase.from("programmes").update(row).eq("id", id!);
        if (error) throw error;
      }
      const { error: privErr } = await supabase.from("programme_private").upsert({
        programme_id: programmeId!,
        meeting_link: f.meeting_link.trim() || null,
        attendee_notes: f.attendee_notes.trim() || null,
      });
      if (privErr) throw privErr;
      await removeStored(savedGallery.filter((u) => !f.gallery.includes(u) && u !== f.image_url));
      setSavedGallery(f.gallery);
      if (isNew) navigate(`/admin/programmes/${programmeId}`, { replace: true, state: { saved: true } });
      else {
        setSaved(true);
        setSavedStatus(f.status);
      }
    } catch (err) {
      const msg = errorMessage(err);
      if (msg.includes("programmes_slug_key")) fail("Another event already uses that link name. Change it a little.", "slug");
      else if (/row-level security|permission denied/i.test(msg)) fail("Your account isn't allowed to save events. Log out and back in, or ask another admin to check your access.");
      else fail(`Couldn't save: ${msg}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Delete this event? This only works if it has no customers. Otherwise set it to Cancelled.")) return;
    const { error } = await supabase.from("programmes").delete().eq("id", id!);
    if (error) {
      setError(error.code === "23503" ? "This event has customers, so it can't be deleted. Set its status to Cancelled instead." : errorMessage(error));
      return;
    }
    navigate("/admin");
  }

  const starts = fromLocalInput(f.starts_at);
  const isPast = past || Boolean(starts && hasEnded({ starts_at: starts, ends_at: fromLocalInput(f.ends_at) }));

  if (loading) return <p className="muted">Loading…</p>;

  return (
    <form onSubmit={onSubmit} noValidate className="app-page--mid" style={{ margin: 0 }}>
      <div className="app-head">
        <h1 className="app-title">{past ? "Add a past event" : isNew ? "New event" : isPast ? "Edit past event" : "Edit event"}</h1>
        {!isNew && <Link className="btn btn-md btn-outline" to={`/admin/programmes/${id}/customers`}>Customers</Link>}
      </div>
      {saved && (
        <div className="alert alert-ok">
          Saved.{" "}
          {f.status === "published" ? (
            <Link to={`/programmes/${f.slug}`}>View public page</Link>
          ) : f.status === "cancelled" ? (
            <>
              It's cancelled. Call the people on the{" "}
              <Link to={`/admin/programmes/${id}/customers`}>customer list</Link> to let them know.
            </>
          ) : (
            "It's a draft, so only admins can see it."
          )}
        </div>
      )}

      <div className="card">
        <h2>Basics</h2>
        <div className="field">
          <label htmlFor="title">Title</label>
          <input id="title" required value={f.title} onChange={set("title")} placeholder="Brand Identity Bootcamp" />
        </div>
        <div className="field">
          <label htmlFor="slug">Link name</label>
          <input id="slug" required value={f.slug} onChange={(e) => { setSlugTouched(true); set("slug")(e); }} />
          <p className="field-hint">Page address: /programmes/{f.slug || "…"}</p>
        </div>
        <div className="field">
          <label htmlFor="summary">Short summary</label>
          <input id="summary" maxLength={200} value={f.summary} onChange={set("summary")} placeholder="One line shown on the programme card" />
        </div>
        <div className="field">
          <label htmlFor="desc">Full description</label>
          <textarea id="desc" rows={7} value={f.description} onChange={set("description")} placeholder="What attendees will learn, who it's for, what to bring…" />
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="cat">Category</label>
            <select id="cat" value={f.category} onChange={set("category")}>
              <option value="">Choose a category</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="img">Cover image</label>
            <input id="img" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => e.target.files?.[0] && uploadImage(e.target.files[0])} />
          </div>
        </div>
        {f.image_url && (
          <div className="row" style={{ marginBottom: "1rem" }}>
            <img src={f.image_url} alt="" style={{ width: 160, borderRadius: 12, aspectRatio: "16/9", objectFit: "cover" }} />
            <button type="button" className="btn btn-sm btn-soft" onClick={() => setF((p) => ({ ...p, image_url: "" }))}>Remove image</button>
          </div>
        )}
      </div>

      <div className="card">
        <h2>When &amp; where</h2>
        <div className="field-row">
          <div className="field">
            <label htmlFor="start">Starts (Sri Lanka time)</label>
            <input id="start" type="datetime-local" required value={f.starts_at} onChange={set("starts_at")} />
          </div>
          <div className="field">
            <label htmlFor="end">Ends</label>
            <input id="end" type="datetime-local" value={f.ends_at} onChange={set("ends_at")} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="mode">Format</label>
            <select id="mode" value={f.mode} onChange={set("mode")}>
              <option value="in_person">In person</option>
              <option value="online">Online</option>
              <option value="hybrid">Online &amp; in person</option>
            </select>
          </div>
          {f.mode !== "online" && (
            <div className="field">
              <label htmlFor="venue">Venue</label>
              <input id="venue" value={f.venue} onChange={set("venue")} placeholder="Hall, street, city" />
            </div>
          )}
        </div>
        {f.mode !== "in_person" && !past && (
          <div className="field">
            <label htmlFor="link">Meeting link (private)</label>
            <input id="link" type="url" value={f.meeting_link} onChange={set("meeting_link")} placeholder="https://zoom.us/j/…" />
            <p className="field-hint">Only people with a confirmed pass can see this. It's included in their pass email.</p>
          </div>
        )}
        {!past && <div className="field">
          <label htmlFor="notes">Private notes for attendees (optional)</label>
          <textarea id="notes" rows={3} value={f.attendee_notes} onChange={set("attendee_notes")} placeholder="Parking, what to bring, Wi‑Fi password…" />
        </div>}
      </div>

      {isPast && (
        <div className="card">
          <h2>What happened</h2>
          <div className="field">
            <label htmlFor="recap">About the event</label>
            <textarea id="recap" rows={6} maxLength={10000} value={f.recap} onChange={set("recap")} placeholder="How the day went, what people made, who spoke…" />
          </div>
          <div className="field">
            <label htmlFor="photos">Photos</label>
            <input id="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploading)}
              onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) uploadPhotos(files); }} />
            <p className="field-hint">You can pick several at once, up to {MAX_PHOTOS}. Everyone can see them after you save.</p>
          </div>
          {f.gallery.length > 0 && (
            <div className="photo-edit">
              {f.gallery.map((src, i) => (
                <figure key={src}>
                  <img src={src} alt={`Photo ${i + 1}`} />
                  <button type="button" className="btn btn-sm btn-soft"
                    onClick={() => { setF((p) => ({ ...p, gallery: p.gallery.filter((u) => u !== src) })); setSaved(false); }}>
                    Remove
                  </button>
                </figure>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h2>{past ? "Visibility" : "Passes"}</h2>
        {!past && <div className="field-row">
          <div className="field">
            <label htmlFor="price">Price (LKR)</label>
            <input id="price" type="number" min={0} step="0.01" value={f.price_lkr} onChange={set("price_lkr")} />
            <p className="field-hint">0 = free. Free bookings get a pass instantly.</p>
          </div>
          <div className="field">
            <label htmlFor="cap">Seats</label>
            <input id="cap" type="number" min={1} value={f.capacity} onChange={set("capacity")} placeholder="Unlimited" />
          </div>
        </div>}
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" value={f.status} onChange={set("status")}>
            <option value="draft">Draft (hidden)</option>
            <option value="published">{isPast ? "Published (visible to everyone)" : "Published (shown on the website)"}</option>
            {!past && <option value="cancelled">Cancelled</option>}
          </select>
        </div>
      </div>

      {uploading && <div className="alert alert-info" role="status" style={{ marginTop: "1.4rem" }}>{uploading}</div>}
      {error && <div className="alert alert-error" role="alert" style={{ marginTop: "1.4rem" }}>{error}</div>}
      <div className="row" style={{ marginTop: "1.4rem" }}>
        <button className="btn btn-lg btn-primary" disabled={busy || Boolean(uploading)}>{busy ? "Saving…" : past ? "Add event" : isNew ? "Create event" : "Save changes"}</button>
        {!isNew && <button type="button" className="btn btn-md btn-danger" onClick={remove}>Delete</button>}
      </div>
    </form>
  );
}
