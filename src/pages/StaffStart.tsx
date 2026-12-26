import { Navigate } from "react-router-dom";
import { useAuth } from "../lib/auth";

/** After login: admins go to the admin area, anyone else to their account. */
export default function StaffStart() {
  const { user, profile, isAdmin } = useAuth();
  if (user && profile?.id !== user.id) return <div className="app-page container"><p className="muted">Loading…</p></div>;
  return <Navigate to={isAdmin ? "/admin" : "/account"} replace />;
}
