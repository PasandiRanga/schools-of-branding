import { useEffect, useState } from "react";
import { supabase, type Booking, type Programme } from "./supabase";
import { useAuth } from "./auth";

export type MyBooking = Booking & {
  programmes: Pick<Programme, "title" | "slug" | "starts_at" | "ends_at" | "mode" | "venue" | "status"> | null;
};

/** The signed-in person's bookings, newest first. null while loading. */
export function useMyBookings() {
  const { user } = useAuth();
  const [rows, setRows] = useState<MyBooking[] | null>(null);
  const [error, setError] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from("bookings")
      .select("*, programmes(title, slug, starts_at, ends_at, mode, venue, status)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        setError(Boolean(error));
        const all = (data as MyBooking[]) ?? [];
        // hide cancelled holds that were replaced by another booking for the same programme
        const live = new Set(all.filter((r) => r.status !== "cancelled").map((r) => r.programme_id));
        setRows(all.filter((r) => r.status !== "cancelled" || !live.has(r.programme_id)));
      });
    return () => {
      active = false;
    };
  }, [userId]);

  return { rows, error };
}
