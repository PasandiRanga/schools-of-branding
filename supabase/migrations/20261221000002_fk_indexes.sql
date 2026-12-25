-- Cover the remaining foreign keys (Supabase performance advisor).
create index if not exists bookings_reviewed_by_idx on public.bookings (reviewed_by);
create index if not exists programmes_created_by_idx on public.programmes (created_by);
