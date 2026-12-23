import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase, type Booking } from "../lib/supabase";

/**
 * PayHere sends the browser here after checkout. The real confirmation arrives
 * separately (server-to-server notify), so we wait for the booking to flip to confirmed.
 */
export default function PaymentReturn() {
  const [params] = useSearchParams();
  const id = params.get("booking") ?? "";
  const navigate = useNavigate();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const { data } = await supabase.from("bookings").select("*").eq("id", id).maybeSingle();
      setBooking(data ?? null);
      if (data?.status === "confirmed" && data.ticket_code) {
        navigate(`/ticket/${data.ticket_code}`, { replace: true });
        return;
      }
      if (++tries < 15) timer = setTimeout(poll, 2000);
      else setGaveUp(true);
    };
    poll();
    return () => clearTimeout(timer);
  }, [id, navigate]);

  return (
    <div className="app-page container app-page--narrow">
      <h1 className="app-title">{gaveUp ? "Still confirming…" : "Confirming your payment…"}</h1>
      <div className="card" style={{ marginTop: "1.6rem" }}>
        {!gaveUp ? (
          <p>Hang tight. This usually takes a few seconds, and your ticket will open automatically.</p>
        ) : (
          <>
            <p>
              PayHere hasn't confirmed the payment yet. If you completed it, your ticket will appear in{" "}
              <Link to="/account" style={{ color: "var(--blue)", fontWeight: 700 }}>My tickets</Link> and in your email
              shortly. If the payment didn't go through, you can try again from the booking.
            </p>
            {booking && (
              <Link className="btn btn-primary btn-sm" style={{ marginTop: "1rem" }} to={`/bookings/${booking.id}`}>
                Open booking
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}
