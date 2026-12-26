import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import CustomerPass from "../components/CustomerPass";
import { usePageTitle } from "../lib/usePageTitle";
import { readCode, type RegistrationWithEvent } from "../lib/registrations";

/** Where a pass's QR code leads. Only admins see the customer; anyone else gets a plain note. */
export default function Pass() {
  const { code = "" } = useParams();
  const { user, isAdmin, loading, profile } = useAuth();
  const [row, setRow] = useState<RegistrationWithEvent | null | undefined>(undefined);
  const waiting = loading || Boolean(user && profile?.id !== user.id);
  usePageTitle("Event pass");

  useEffect(() => {
    if (!isAdmin) return;
    supabase.from("registrations").select("*, programmes(*)").eq("pass_code", readCode(code) ?? "").maybeSingle()
      .then(({ data }) => setRow((data as RegistrationWithEvent) ?? null));
  }, [isAdmin, code]);

  if (waiting || (isAdmin && row === undefined))
    return <div className="app-page container"><p className="muted">Loading pass…</p></div>;

  if (!isAdmin)
    return (
      <div className="app-page container app-page--narrow">
        <h1 className="app-title">Your event pass</h1>
        <p className="app-sub">Show this QR code to our team at the entrance and they'll check you in.</p>
        {!user && <p className="app-sub">On the team? <Link to={`/login?next=${encodeURIComponent(`/pass/${code}`)}`}>Log in</Link></p>}
      </div>
    );

  return (
    <div className="app-page container">
      {row ? (
        <CustomerPass row={row} onChange={setRow} />
      ) : (
        <div className="app-page--narrow" style={{ margin: "0 auto" }}>
          <h1 className="app-title">Pass not found</h1>
          <p className="app-sub">No customer has this pass. <Link to="/admin/check-in">Scan again</Link></p>
        </div>
      )}
    </div>
  );
}
