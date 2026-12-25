import { createClient } from "@supabase/supabase-js";
import type { Database, Tables } from "./database.types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  // Fail loudly in dev; in production this means the Vercel env vars are missing.
  console.error("Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY. See .env.example.");
}

export const supabase = createClient<Database>(url ?? "", key ?? "", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export type Programme = Tables<"programmes">;
export type Booking = Tables<"bookings">;
export type Profile = Tables<"profiles">;

/** Readable message from a Supabase/Postgres error (our DB functions raise friendly text). */
export function errorMessage(err: unknown): string {
  if (!err) return "Something went wrong.";
  if (typeof err === "string") return err;
  const e = err as { message?: string };
  return e.message || "Something went wrong.";
}

/** Call one of our Edge Functions as the signed-in user. */
export async function callFunction<T = unknown>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    // FunctionsHttpError carries the JSON body our functions return ({ error }).
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      const payload = await ctx.json().catch(() => null);
      if (payload?.error) throw new Error(payload.error);
    }
    throw error;
  }
  return data as T;
}
