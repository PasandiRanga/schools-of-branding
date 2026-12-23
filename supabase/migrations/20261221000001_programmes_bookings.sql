-- Schools of Branding: accounts, programmes, bookings, tickets.
--
-- Security model
--  * Everyone can read published programmes; only admins write them.
--  * Meeting links live in programme_private: admins + confirmed attendees only.
--  * Users never write bookings directly. All state changes go through
--    SECURITY DEFINER functions that check capacity, price, ownership, role.
--  * Users cannot change their own role (column-level grants).

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------- types
create type public.app_role as enum ('member', 'admin');
create type public.programme_mode as enum ('online', 'in_person', 'hybrid');
create type public.programme_status as enum ('draft', 'published', 'cancelled');
create type public.booking_status as enum (
  'pending_payment',   -- created, waiting for PayHere or a bank slip
  'pending_approval',  -- bank slip uploaded, waiting for an admin
  'confirmed',         -- ticket issued
  'rejected',          -- admin rejected the slip
  'cancelled'
);
create type public.payment_method as enum ('free', 'payhere', 'bank_transfer');

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  email text,
  role public.app_role not null default 'member',
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Users may only edit these columns; role is changed via set_user_role().
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone, marketing_opt_in) on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, email, marketing_opt_in)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone',
    new.email,
    coalesce((new.raw_user_meta_data ->> 'marketing_opt_in')::boolean, false)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- programmes
create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  summary text,
  description text,
  category text,
  image_url text,
  mode public.programme_mode not null default 'in_person',
  venue text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  capacity integer check (capacity is null or capacity > 0), -- null = unlimited
  price_lkr numeric(10, 2) not null default 0 check (price_lkr >= 0),
  status public.programme_status not null default 'draft',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
alter table public.programmes enable row level security;
create index programmes_status_starts_idx on public.programmes (status, starts_at);

create policy "programmes: public read published" on public.programmes
  for select to anon, authenticated
  using (status in ('published', 'cancelled') or (select public.is_admin()));
create policy "programmes: admin insert" on public.programmes
  for insert to authenticated with check ((select public.is_admin()));
create policy "programmes: admin update" on public.programmes
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "programmes: admin delete" on public.programmes
  for delete to authenticated using ((select public.is_admin()));

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger programmes_touch before update on public.programmes
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- bookings
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status public.booking_status not null,
  payment_method public.payment_method not null,
  amount_lkr numeric(10, 2) not null default 0,
  ticket_code text unique,
  slip_path text,
  payhere_order_id text unique,
  payhere_payment_id text,
  admin_note text,
  reviewed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  checked_in_at timestamptz,
  ticket_emailed_at timestamptz
);
alter table public.bookings enable row level security;
create index bookings_programme_idx on public.bookings (programme_id, status);
create index bookings_user_idx on public.bookings (user_id);
-- One live booking per person per programme (they can re-book after a rejection/cancel).
create unique index bookings_one_active_per_user
  on public.bookings (programme_id, user_id)
  where status not in ('rejected', 'cancelled');

create policy "bookings: read own or admin" on public.bookings
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
-- No insert/update/delete policies: writes only through the functions below.

-- ---------------------------------------------------------------- private programme info
create table public.programme_private (
  programme_id uuid primary key references public.programmes (id) on delete cascade,
  meeting_link text,
  attendee_notes text
);
alter table public.programme_private enable row level security;

create policy "programme_private: admin or confirmed attendee" on public.programme_private
  for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.bookings b
      where b.programme_id = programme_private.programme_id
        and b.user_id = (select auth.uid())
        and b.status = 'confirmed'
    )
  );
create policy "programme_private: admin insert" on public.programme_private
  for insert to authenticated with check ((select public.is_admin()));
create policy "programme_private: admin update" on public.programme_private
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "programme_private: admin delete" on public.programme_private
  for delete to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------- helpers
-- Seats held: confirmed + awaiting approval + recent unpaid holds
-- (PayHere holds expire after 30 min, bank-transfer holds after 48 h).
create or replace function public.seats_taken(p_programme_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.bookings b
  where b.programme_id = p_programme_id
    and (
      b.status in ('confirmed', 'pending_approval')
      or (b.status = 'pending_payment' and b.payment_method = 'payhere'
          and b.created_at > now() - interval '30 minutes')
      or (b.status = 'pending_payment' and b.payment_method = 'bank_transfer'
          and b.created_at > now() - interval '48 hours')
    );
$$;

-- Public availability for listing pages (no personal data).
create or replace function public.programme_availability()
returns table (programme_id uuid, capacity integer, seats_taken integer, seats_left integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.capacity, public.seats_taken(p.id),
         case when p.capacity is null then null
              else greatest(p.capacity - public.seats_taken(p.id), 0) end
  from public.programmes p
  where p.status = 'published';
$$;

create or replace function public.new_ticket_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select 'SOB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
$$;

-- ---------------------------------------------------------------- booking functions
create or replace function public.book_programme(
  p_programme_id uuid,
  p_method public.payment_method default null
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_prog public.programmes;
  v_existing public.bookings;
  v_booking public.bookings;
begin
  if v_uid is null then
    raise exception 'Please log in to join a programme.' using errcode = '28000';
  end if;

  -- Lock the programme row so two people can't grab the last seat at once.
  select * into v_prog from public.programmes where id = p_programme_id for update;
  if not found or v_prog.status <> 'published' then
    raise exception 'This programme is not open for bookings.';
  end if;
  if v_prog.starts_at <= now() then
    raise exception 'This programme has already started.';
  end if;

  select * into v_existing from public.bookings
  where programme_id = p_programme_id and user_id = v_uid
    and status not in ('rejected', 'cancelled');
  if found then
    -- Already holding a booking: an expired unpaid hold is released and replaced.
    if v_existing.status = 'pending_payment' and (
         (v_existing.payment_method = 'payhere' and v_existing.created_at <= now() - interval '30 minutes')
      or (v_existing.payment_method = 'bank_transfer' and v_existing.created_at <= now() - interval '48 hours')
      or (p_method is not null and v_existing.payment_method <> p_method)
    ) then
      update public.bookings set status = 'cancelled' where id = v_existing.id;
    else
      return v_existing;
    end if;
  end if;

  if v_prog.capacity is not null and public.seats_taken(p_programme_id) >= v_prog.capacity then
    raise exception 'Sorry, this programme is fully booked.';
  end if;

  if v_prog.price_lkr = 0 then
    insert into public.bookings (programme_id, user_id, status, payment_method, amount_lkr,
                                 ticket_code, confirmed_at)
    values (p_programme_id, v_uid, 'confirmed', 'free', 0, public.new_ticket_code(), now())
    returning * into v_booking;
  elsif p_method = 'payhere' then
    insert into public.bookings (programme_id, user_id, status, payment_method, amount_lkr,
                                 payhere_order_id)
    values (p_programme_id, v_uid, 'pending_payment', 'payhere', v_prog.price_lkr,
            'SOB' || to_char(now(), 'YYMMDD') || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)))
    returning * into v_booking;
  elsif p_method = 'bank_transfer' then
    insert into public.bookings (programme_id, user_id, status, payment_method, amount_lkr)
    values (p_programme_id, v_uid, 'pending_payment', 'bank_transfer', v_prog.price_lkr)
    returning * into v_booking;
  else
    raise exception 'Choose a payment method (PayHere or bank transfer).';
  end if;

  return v_booking;
end;
$$;

-- The attendee attaches their uploaded bank slip; the booking then waits for an admin.
create or replace function public.submit_bank_slip(p_booking_id uuid, p_slip_path text)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> auth.uid()::text then
    raise exception 'Invalid slip file.';
  end if;

  update public.bookings
     set slip_path = p_slip_path, status = 'pending_approval', admin_note = null
   where id = p_booking_id
     and user_id = auth.uid()
     and payment_method = 'bank_transfer'
     and status = 'pending_payment'
  returning * into v_booking;

  if not found then
    raise exception 'This booking cannot accept a payment slip.';
  end if;
  return v_booking;
end;
$$;

create or replace function public.cancel_my_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  -- Only unpaid holds and free bookings can be self-cancelled; paid tickets go through the team.
  update public.bookings
     set status = 'cancelled'
   where id = p_booking_id
     and user_id = auth.uid()
     and (status = 'pending_payment' or (status = 'confirmed' and payment_method = 'free'))
  returning * into v_booking;
  if not found then
    raise exception 'This booking cannot be cancelled online. Please contact us.';
  end if;
  return v_booking;
end;
$$;

-- ---------------------------------------------------------------- admin functions
create or replace function public.approve_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  update public.bookings
     set status = 'confirmed',
         ticket_code = coalesce(ticket_code, public.new_ticket_code()),
         confirmed_at = now(),
         reviewed_by = auth.uid(),
         admin_note = null
   where id = p_booking_id
     and status in ('pending_approval', 'pending_payment')
  returning * into v_booking;
  if not found then
    raise exception 'Only pending bookings can be approved.';
  end if;
  return v_booking;
end;
$$;

create or replace function public.reject_booking(p_booking_id uuid, p_note text default null)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  update public.bookings
     set status = 'rejected', admin_note = p_note, reviewed_by = auth.uid()
   where id = p_booking_id
     and status in ('pending_approval', 'pending_payment')
  returning * into v_booking;
  if not found then
    raise exception 'Only pending bookings can be rejected.';
  end if;
  return v_booking;
end;
$$;

-- Look up a ticket at the door and mark it checked in.
create or replace function public.check_in_ticket(p_ticket_code text)
returns table (
  booking_id uuid, ticket_code text, attendee_name text, attendee_email text,
  programme_title text, starts_at timestamptz, checked_in_at timestamptz, already_checked_in boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_was timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select * into v_booking from public.bookings
   where bookings.ticket_code = upper(trim(p_ticket_code)) and status = 'confirmed';
  if not found then
    raise exception 'No confirmed ticket with that code.';
  end if;
  v_was := v_booking.checked_in_at;
  if v_was is null then
    update public.bookings set checked_in_at = now() where id = v_booking.id
    returning * into v_booking;
  end if;
  return query
    select v_booking.id, v_booking.ticket_code, pr.full_name, pr.email,
           p.title, p.starts_at, v_booking.checked_in_at, v_was is not null
      from public.programmes p
      left join public.profiles pr on pr.id = v_booking.user_id
     where p.id = v_booking.programme_id;
end;
$$;

create or replace function public.set_user_role(p_email text, p_role public.app_role)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  update public.profiles set role = p_role
   where lower(email) = lower(trim(p_email))
  returning * into v_profile;
  if not found then
    raise exception 'No account with that email. Ask them to sign up first.';
  end if;
  return v_profile;
end;
$$;

-- Called only by the PayHere webhook (service role) after the signature is verified.
create or replace function public.confirm_payhere_payment(
  p_order_id text, p_payment_id text, p_amount numeric
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings where payhere_order_id = p_order_id for update;
  if not found then
    raise exception 'Unknown order %', p_order_id;
  end if;
  if v_booking.status = 'confirmed' then
    return v_booking; -- PayHere can notify more than once
  end if;
  if p_amount < v_booking.amount_lkr then
    raise exception 'Paid amount % is less than the price %', p_amount, v_booking.amount_lkr;
  end if;
  -- A paid booking is confirmed even if its 30-minute hold lapsed or it was cancelled meanwhile.
  update public.bookings
     set status = 'confirmed',
         payhere_payment_id = p_payment_id,
         ticket_code = coalesce(ticket_code, public.new_ticket_code()),
         confirmed_at = now()
   where id = v_booking.id
  returning * into v_booking;
  return v_booking;
end;
$$;

-- ---------------------------------------------------------------- function permissions
revoke execute on function public.book_programme(uuid, public.payment_method) from public, anon;
revoke execute on function public.submit_bank_slip(uuid, text) from public, anon;
revoke execute on function public.cancel_my_booking(uuid) from public, anon;
revoke execute on function public.approve_booking(uuid) from public, anon;
revoke execute on function public.reject_booking(uuid, text) from public, anon;
revoke execute on function public.check_in_ticket(text) from public, anon;
revoke execute on function public.set_user_role(text, public.app_role) from public, anon;
revoke execute on function public.confirm_payhere_payment(text, text, numeric) from public, anon, authenticated;
revoke execute on function public.seats_taken(uuid) from public, anon, authenticated;
revoke execute on function public.new_ticket_code() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

grant execute on function public.book_programme(uuid, public.payment_method) to authenticated;
grant execute on function public.submit_bank_slip(uuid, text) to authenticated;
grant execute on function public.cancel_my_booking(uuid) to authenticated;
grant execute on function public.approve_booking(uuid) to authenticated;
grant execute on function public.reject_booking(uuid, text) to authenticated;
grant execute on function public.check_in_ticket(text) to authenticated;
grant execute on function public.set_user_role(text, public.app_role) to authenticated;
grant execute on function public.programme_availability() to anon, authenticated;
grant execute on function public.confirm_payhere_payment(text, text, numeric) to service_role;

-- ---------------------------------------------------------------- bank slip storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-slips', 'payment-slips', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "slips: upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'payment-slips'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "slips: read own or admin" on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-slips'
         and ((storage.foldername(name))[1] = (select auth.uid())::text
              or (select public.is_admin())));
