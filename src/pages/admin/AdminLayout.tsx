import { NavLink, Outlet } from "react-router-dom";

export default function AdminLayout() {
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? "is-active" : "");
  return (
    <div className="app-page container">
      <nav className="admin-nav" aria-label="Admin">
        <NavLink to="/admin" end className={cls}>Events</NavLink>
        <NavLink to="/admin/programmes/new" className={cls}>+ New event</NavLink>
        <NavLink to="/admin/past-events/new" className={cls}>+ Past event</NavLink>
        <NavLink to="/admin/check-in" className={cls}>Scan passes</NavLink>
        <NavLink to="/admin/messages" className={cls}>Messages</NavLink>
        <NavLink to="/admin/team" className={cls}>Admins</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
