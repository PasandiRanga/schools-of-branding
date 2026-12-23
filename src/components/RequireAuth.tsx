import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import NotFound from "../pages/NotFound";

function Loading() {
  return (
    <div className="app-page container">
      <p className="muted">Loading…</p>
    </div>
  );
}

/** Sends guests to /login and brings them back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <>{children}</>;
}

/**
 * Admin-only screens. Guests and members get the normal "page not found" screen,
 * so nobody else can tell an admin area exists. The database enforces the same
 * rule on every read and write, so hiding the pages is not the only lock.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, isAdmin, loading, profile } = useAuth();
  if (loading || (user && profile?.id !== user.id)) return <Loading />;
  if (!user || !isAdmin) return <NotFound />;
  return <>{children}</>;
}
