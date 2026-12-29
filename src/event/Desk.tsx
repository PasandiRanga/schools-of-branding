import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { setPageMeta } from "../lib/usePageTitle";
import { SessionProvider, Toasts } from "./ui";
import { AdminOnly, Guard, Shell, TeamOnly } from "./Shell";
import { Forgot, Join, Login, Setup } from "./Auth";
import { CommandCenter, Messages, MyEvents, Payments, Profile, Team } from "./Pages";
import { ProgrammeForm, Programmes } from "./Programmes";
import EventForm from "./EventForm";
import Guests from "./Guests";
import CheckIn from "./CheckIn";
import Calls from "./Calls";
import ScannerPage from "./Scanner";
import PublicPass from "./PublicPass";
import "./event.css";

const Design = lazy(() => import("./Design"));

// The same pages under both addresses. The guard moves each person to theirs, and what they may open depends on their role.
const pages = (
  <>
    <Route path="e/:id/scan" element={<ScannerPage />} />
    <Route element={<Shell />}>
      <Route index element={<MyEvents />} />
      <Route path="profile" element={<Profile />} />
      <Route element={<TeamOnly />}>
        <Route path="e/:id/guests" element={<Guests />} />
        <Route path="e/:id/check-in" element={<CheckIn />} />
        <Route path="e/:id/calls" element={<Calls />} />
      </Route>
      <Route element={<AdminOnly />}>
        <Route path="new" element={<EventForm />} />
        <Route path="programmes" element={<Programmes />} />
        <Route path="programmes/new" element={<ProgrammeForm />} />
        <Route path="programmes/:pid" element={<ProgrammeForm />} />
        <Route path="team" element={<Team />} />
        <Route path="design" element={<Suspense fallback={null}><Design /></Suspense>} />
        <Route path="messages" element={<Messages />} />
        <Route path="e/:id" element={<CommandCenter />} />
        <Route path="e/:id/edit" element={<EventForm />} />
        <Route path="e/:id/payments" element={<Payments />} />
      </Route>
    </Route>
  </>
);

/** Everything behind the admin login, plus the login pages and a guest's own pass. Loaded only when needed. */
export default function Desk() {
  const { pathname } = useLocation();
  useEffect(() => setPageMeta(pathname.startsWith("/pass/") ? "Your entry pass" : /^\/(admin|team)(\/|$)/.test(pathname) ? "Event desk" : "Team login"), [pathname]);
  if (pathname.startsWith("/pass/")) return <Routes><Route path="/pass/:code" element={<PublicPass />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>;
  return (
    <SessionProvider><Toasts>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/setup" element={<Setup />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/join/:token" element={<Join />} />
        <Route path="/admin" element={<Guard />}>
          {pages}
        </Route>
        <Route path="/team" element={<Guard />}>
          {pages}
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Toasts></SessionProvider>
  );
}
