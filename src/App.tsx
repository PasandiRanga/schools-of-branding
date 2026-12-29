import { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import { PrivacyPage, TermsPage } from "./pages/LegalPages";
import { ContactPage, EventsPage, MentorsPage, ProgrammesPage } from "./pages/LivePages";
import NotFound from "./pages/NotFound";
import { PAGES_ON } from "./config";

// Loaded on demand, so visitors to the home page don't download the admin area.
const Desk = lazy(() => import("./event/Desk"));
const OldSite = PAGES_ON ? lazy(() => import("./OldSite")) : null;

export default function App() {
  const { pathname } = useLocation();
  if (/^\/(admin|team|login|setup|forgot|join|pass)(\/|$)/.test(pathname)) return <Suspense fallback={null}><Desk /></Suspense>;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="events" element={<EventsPage />} />
        {!OldSite && <Route path="privacy" element={<PrivacyPage />} />}
        {!OldSite && <Route path="terms" element={<TermsPage />} />}
        {!OldSite && <Route path="programmes" element={<ProgrammesPage />} />}
        {!OldSite && <Route path="mentors" element={<MentorsPage />} />}
        {!OldSite && <Route path="contact" element={<ContactPage />} />}
        {!OldSite && <Route path="*" element={<NotFound />} />}
      </Route>
      {OldSite && <Route path="*" element={<Suspense fallback={null}><OldSite /></Suspense>} />}
    </Routes>
  );
}
