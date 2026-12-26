-- Customers registered by an admin (phone bookings). They don't need an account.
create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete restrict,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  phone text not null check (phone ~ '^[+0-9 ()-]{9,20}$'),
  email text check (char_length(email) <= 200),
  notes text check (char_length(notes) <= 1000),
  price_lkr numeric(10,2) not null check (price_lkr >= 0),
  paid_lkr numeric(10,2) not null default 0,
  payment_method text check (payment_method in ('cash', 'bank_transfer', 'card', 'other')),
  payment_status text not null generated always as (
    case when price_lkr = 0 then 'free'
         when paid_lkr >= price_lkr then 'paid'
         when paid_lkr > 0 then 'partial'
         else 'unpaid' end) stored,
  pass_code text not null unique
    default ('SOB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  checked_in_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid_lkr >= 0 and paid_lkr <= price_lkr)
);
create index registrations_programme_idx on public.registrations (programme_id);
create index registrations_created_by_idx on public.registrations (created_by);

create trigger registrations_touch before update on public.registrations
  for each row execute function public.touch_updated_at();

-- Only admins can see or change customer details.
alter table public.registrations enable row level security;
revoke all on public.registrations from anon, authenticated;
grant select, insert, update, delete on public.registrations to authenticated;
create policy "admins manage registrations" on public.registrations
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Seats on the public page count these customers too.
create or replace function public.seats_taken(p_programme_id uuid)
 returns integer language sql stable security definer set search_path to ''
as $function$
  select (
    (select count(*) from public.bookings b
     where b.programme_id = p_programme_id
       and (
         b.status in ('confirmed', 'pending_approval')
         or (b.status = 'pending_payment' and b.payment_method = 'payhere'
             and b.created_at > now() - interval '30 minutes')
         or (b.status = 'pending_payment' and b.payment_method = 'bank_transfer'
             and b.created_at > now() - interval '48 hours')
       ))
    + (select count(*) from public.registrations r
       where r.programme_id = p_programme_id and r.status = 'active')
  )::integer;
$function$;

-- Online booking is paused (see ONLINE_BOOKING in src/config.ts). To bring it back:
--   grant execute on function public.book_programme to authenticated;
revoke execute on function public.book_programme from public, anon, authenticated;
