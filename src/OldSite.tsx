import { lazy, Suspense, type ReactNode } from "react";
import { Routes, Route } from "react-router-dom";
import Layout from "./components/Layout";
import { RequireAdmin, RequireAuth } from "./components/RequireAuth";
import { AuthProvider } from "./lib/auth";
import Programmes from "./pages/Programmes";
import ProgrammeDetail from "./pages/ProgrammeDetail";
import Mentors from "./pages/Mentors";
import About from "./pages/About";
import Pricing from "./pages/Pricing";
import Contact from "./pages/Contact";
import StaffStart from "./pages/StaffStart";
import NotFound from "./pages/NotFound";
import Policy from "./pages/Policy";
import Login from "./pages/auth/Login";
import Signup from "./pages/auth/Signup";
import ResetPassword from "./pages/auth/ResetPassword";
import Account from "./pages/Account";
import Passes from "./pages/Passes";
import BookingDetail from "./pages/BookingDetail";
import PaymentReturn from "./pages/PaymentReturn";
import AdminLayout from "./pages/admin/AdminLayout";

// Loaded on demand so regular visitors don't download admin screens or the QR library.
const Ticket = lazy(() => import("./pages/Ticket"));
const AdminProgrammes = lazy(() => import("./pages/admin/AdminProgrammes"));
const AdminProgrammeEdit = lazy(() => import("./pages/admin/AdminProgrammeEdit"));
const AdminAttendees = lazy(() => import("./pages/admin/AdminAttendees"));
const AdminCheckIn = lazy(() => import("./pages/admin/AdminCheckIn"));
const AdminCustomers = lazy(() => import("./pages/admin/AdminCustomers"));
const Pass = lazy(() => import("./pages/Pass"));
const AdminTeam = lazy(() => import("./pages/admin/AdminTeam"));
const AdminMessages = lazy(() => import("./pages/admin/AdminMessages"));

const L = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<p className="muted">Loading…</p>}>{children}</Suspense>
);

/**
 * Every page that is switched off for now: programmes, mentors, about, pricing, contact, policies, and the
 * old customer accounts and bookings, which still talk to Supabase. Not part of the website while
 * PAGES_ON in config.ts is false.
 */
export default function OldSite() {
  return (
    <AuthProvider>
    <Routes>
      <Route element={<Layout />}>
        <Route path="programmes" element={<Programmes />} />
        <Route path="programmes/:slug" element={<ProgrammeDetail />} />
        <Route path="mentors" element={<Mentors />} />
        <Route path="about" element={<About />} />
        <Route path="pricing" element={<Pricing />} />
        <Route path="contact" element={<Contact />} />
        <Route path="terms" element={<Policy kind="terms" />} />
        <Route path="privacy" element={<Policy kind="privacy" />} />
        <Route path="refunds" element={<Policy kind="refunds" />} />

        <Route path="login" element={<Login />} />
        <Route path="signup" element={<Signup />} />
        <Route path="reset-password" element={<ResetPassword />} />

        <Route path="pass/:code" element={<L><Pass /></L>} />
        <Route path="start" element={<RequireAuth><StaffStart /></RequireAuth>} />
        <Route path="account" element={<RequireAuth><Account /></RequireAuth>} />
        <Route path="passes" element={<RequireAuth><Passes /></RequireAuth>} />
        <Route path="bookings/:id" element={<RequireAuth><BookingDetail /></RequireAuth>} />
        <Route path="ticket/:code" element={<RequireAuth><L><Ticket /></L></RequireAuth>} />
        <Route path="payment/return" element={<RequireAuth><PaymentReturn /></RequireAuth>} />

        <Route path="admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
          <Route index element={<L><AdminProgrammes /></L>} />
          <Route path="programmes/new" element={<L><AdminProgrammeEdit key="new" /></L>} />
          <Route path="past-events/new" element={<L><AdminProgrammeEdit key="past" past /></L>} />
          <Route path="programmes/:id" element={<L><AdminProgrammeEdit /></L>} />
          <Route path="programmes/:id/attendees" element={<L><AdminAttendees /></L>} />
          <Route path="programmes/:id/customers" element={<L><AdminCustomers /></L>} />
          <Route path="check-in" element={<L><AdminCheckIn /></L>} />
          <Route path="team" element={<L><AdminTeam /></L>} />
          <Route path="messages" element={<L><AdminMessages /></L>} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </AuthProvider>
  );
}
