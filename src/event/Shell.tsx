import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { BookOpen, CalendarDays, ExternalLink, Inbox, LayoutGrid, LogOut, Menu, PhoneCall, Plus, ScanLine, UserCog, Users, UsersRound, Wallet, X } from "lucide-react";
import { api, type Ev } from "./api";
import { useBase, useSession } from "./ui";

type Data = { events: Ev[] | null; error: string | null; reload: () => Promise<void> };
const Events = createContext<Data>(null!);
export const useEvents = () => useContext(Events);
/** The event named in the address bar. */
export const useEvent = () => {
  const { id } = useParams();
  return useEvents().events?.find((e) => e.id === id) ?? null;
};

export const ScanButton = ({ ev }: { ev: Ev }) => <Link className="btn btn-md btn-accent" to={`${useBase()}/e/${ev.id}/scan`}><ScanLine size={18} /> Launch scanner</Link>;

export function Guard() {
  const { me, error } = useSession();
  const loc = useLocation();
  const base = useBase();
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const uid = me?.user?.id;
  const reload = useCallback(async () => {
    try { setEvents(await api<Ev[]>("GET", "/events")); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { if (uid) reload(); }, [uid, reload]);
  if (!me) return <p className="ev-wait">{error ?? "Loading…"}</p>;
  if (!me.user) return <Navigate to={me.needsSetup ? "/setup" : `/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  // An old bookmark, or a role that has changed: open the same page at the right address.
  if (loc.pathname.split("/")[1] !== base.slice(1)) return <Navigate to={loc.pathname.replace(/^\/[^/]+/, base) + loc.search} replace />;
  return <Events.Provider value={{ events, error: err, reload }}><Outlet /></Events.Provider>;
}

export function Shell() {
  const { me, reload } = useSession();
  const { events } = useEvents();
  const { id } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  const admin = me!.user!.role === "admin";
  const base = useBase();
  const door = me!.user!.role === "staff";
  const ev = events?.find((e) => e.id === id);
  const page = pathname.split("/")[4];
  const logout = async () => { await api("POST", "/logout", {}).catch(() => {}); await reload(); navigate("/"); };
  const L = (to: string, Icon: typeof Users, label: string, end = false, count?: number) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? "is-on" : "")}><Icon size={19} />{label}{count ? <em>{count}</em> : null}</NavLink>
  );
  return (
    <div className="ev">
      <aside className={`ev-side ${open ? "is-open" : ""}`}>
        <Link to={base} className="ev-side__logo"><img src="/brand/logo-white.png" alt="Schools of Branding" /><small>Event desk</small></Link>
        {!door && ev && (
          <nav aria-label="This event">
            <h2>This event</h2>
            <select value={ev.id} aria-label="Switch event" onChange={(e) => navigate(`${base}/e/${e.target.value}${page && page !== "edit" ? `/${page}` : admin ? "" : "/guests"}`)}>
              {events!.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
            {admin && L(`${base}/e/${ev.id}`, LayoutGrid, "Command center", true)}
            {L(`${base}/e/${ev.id}/calls`, PhoneCall, "Call list", false, ev.calls)}
            {L(`${base}/e/${ev.id}/guests`, Users, "Guests", false, ev.guests)}
            {L(`${base}/e/${ev.id}/check-in`, ScanLine, "Check in")}
            {admin && L(`${base}/e/${ev.id}/payments`, Wallet, "Payments")}
          </nav>
        )}
        <nav aria-label="Manage">
          <h2>Manage</h2>
          {L(base, CalendarDays, "My events", true, events?.length)}
          {admin && L("/admin/programmes", BookOpen, "Programmes")}
          {admin && L("/admin/messages", Inbox, "Messages")}
          {admin && L("/admin/team", UsersRound, "Team")}
          {L(`${base}/profile`, UserCog, "Profile")}
        </nav>
        <div className="ev-side__foot">
          <Link to="/"><ExternalLink size={18} />View website</Link>
          <button onClick={logout}><LogOut size={18} />Log out</button>
        </div>
      </aside>
      {open && <button className="ev-shade" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <div className="ev-main">
        <header className="ev-top">
          <button className="icon-btn ev-burger" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>{open ? <X /> : <Menu />}</button>
          <strong>{ev?.title ?? ""}</strong>
          {admin && <Link to="/admin/new" className="btn btn-md btn-primary" aria-label="New event"><Plus size={17} /> <span>New event</span></Link>}
          <Link to={`${base}/profile`} className="ev-me" title={me!.user!.name}>{me!.user!.name.slice(0, 1).toUpperCase()}</Link>
        </header>
        <main className="ev-page">
          {me!.localDb && <div className="alert alert-warn">Practice mode: Neon isn't connected yet, so everything here is saved only on this computer.</div>}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
/** Admins and team members, not door staff. */
export function TeamOnly() {
  return useSession().me!.user!.role === "staff" ? <Navigate to="/admin" replace /> : <Outlet />;
}
export function AdminOnly() {
  const base = useBase();
  return useSession().me!.user!.role === "admin" ? <Outlet /> : <Navigate to={base} replace />;
}
