-- Admin money tools, programme cancellation, and the contact form inbox.

-- ---------------------------------------------------------------- refunds
alter table public.bookings
  add column if not exists refund_status text check (refund_status in ('due', 'refunded')),
  add column if not exists refunded_at timestamptz;

-- Tell the team about a booking that must be refunded (cancelled after money was received).
create or replace function public.admin_cancel_booking(p_booking_id uuid, p_note text default null)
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
     set status = 'cancelled',
         reviewed_by = auth.uid(),
         admin_note = nullif(trim(coalesce(p_note, '')), ''),
         -- money was received for confirmed paid tickets and for slips awaiting review
         refund_status = case
           when amount_lkr > 0 and payment_method <> 'free'
                and (status = 'confirmed' or status = 'pending_approval') then 'due'
           else refund_status end
   where id = p_booking_id
     and status in ('confirmed', 'pending_payment', 'pending_approval')
  returning * into v_booking;
  if not found then
    raise exception 'Only live bookings can be cancelled.';
  end if;
  return v_booking;
end;
$$;

create or replace function public.admin_mark_refunded(p_booking_id uuid)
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
     set refund_status = 'refunded', refunded_at = now(), reviewed_by = auth.uid()
   where id = p_booking_id and refund_status = 'due'
  returning * into v_booking;
  if not found then
    raise exception 'This booking has no refund due.';
  end if;
  return v_booking;
end;
$$;

revoke execute on function public.admin_cancel_booking(uuid, text) from public, anon;
revoke execute on function public.admin_mark_refunded(uuid) from public, anon;
grant execute on function public.admin_cancel_booking(uuid, text) to authenticated;
grant execute on function public.admin_mark_refunded(uuid) to authenticated;

-- A card payment for someone who already holds a ticket is now flagged as a refund due.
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
  v_other public.bookings;
  v_prog public.programmes;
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

  select * into v_prog from public.programmes where id = v_booking.programme_id;

  -- Paid for a programme that has since been cancelled: record it as a refund.
  if v_prog.status = 'cancelled' then
    update public.bookings
       set status = 'cancelled', payhere_payment_id = p_payment_id, refund_status = 'due',
           admin_note = 'Paid by card after the programme was cancelled. Refund needed.'
     where id = v_booking.id
    returning * into v_booking;
    return v_booking;
  end if;

  select * into v_other from public.bookings
   where programme_id = v_booking.programme_id and user_id = v_booking.user_id
     and id <> v_booking.id and status not in ('rejected', 'cancelled')
   for update;

  if found and v_other.status = 'confirmed' then
    update public.bookings
       set status = 'cancelled',
           payhere_payment_id = p_payment_id,
           refund_status = 'due',
           admin_note = 'Paid by card after already holding ticket ' || coalesce(v_other.ticket_code, '')
                        || '. Refund needed.'
     where id = v_booking.id
    returning * into v_booking;
    return v_booking;
  elsif found then
    update public.bookings
       set status = 'cancelled',
           refund_status = case when v_other.slip_path is not null then 'due' else refund_status end,
           admin_note = 'Replaced by card payment ' || p_order_id
                        || case when v_other.slip_path is not null then '. A slip was also uploaded: check for a double payment.' else '' end
     where id = v_other.id;
  end if;

  update public.bookings
     set status = 'confirmed',
         payhere_payment_id = p_payment_id,
         ticket_code = coalesce(ticket_code, public.new_ticket_code()),
         confirmed_at = now(),
         admin_note = case
           when v_prog.capacity is not null and (
             select count(*) from public.bookings b
              where b.programme_id = v_booking.programme_id and b.status = 'confirmed'
           ) >= v_prog.capacity
           then 'Paid after the hold expired and the programme was full: over capacity.'
           else admin_note end
   where id = v_booking.id
  returning * into v_booking;
  return v_booking;
end;
$$;
revoke execute on function public.confirm_payhere_payment(text, text, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------- notifications helper
-- Posts an event to the `notify` Edge Function, authenticated with the Vault secret.
create or replace function public.post_notify_event(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://uufhndqwciasxcobjqzl.supabase.co/functions/v1/notify',
    body := p_payload,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'ticket_webhook_secret')
    ),
    timeout_milliseconds := 10000
  );
end;
$$;
revoke execute on function public.post_notify_event(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- programme cancelled
-- When an admin sets a programme to Cancelled: close every live booking, flag refunds
-- for people who paid, and email everyone affected.
create or replace function public.on_programme_cancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    with closed as (
      update public.bookings b
         set status = 'cancelled',
             admin_note = 'Programme cancelled.',
             refund_status = case
               when b.amount_lkr > 0 and b.payment_method <> 'free'
                    and b.status in ('confirmed', 'pending_approval') then 'due'
               else b.refund_status end
       where b.programme_id = new.id
         and b.status in ('confirmed', 'pending_approval', 'pending_payment')
      returning b.id
    )
    select array_agg(id) into v_ids from closed;

    if v_ids is not null then
      perform public.post_notify_event(jsonb_build_object(
        'type', 'programme_cancelled',
        'programme_id', new.id,
        'booking_ids', to_jsonb(v_ids)
      ));
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.on_programme_cancelled() from public, anon, authenticated;

drop trigger if exists programmes_cancelled on public.programmes;
create trigger programmes_cancelled
  after update of status on public.programmes
  for each row execute function public.on_programme_cancelled();

-- ---------------------------------------------------------------- contact form
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  phone text check (phone is null or char_length(phone) <= 30),
  topic text check (topic is null or char_length(topic) <= 80),
  message text not null check (char_length(trim(message)) between 5 and 4000),
  user_id uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references auth.users (id) on delete set null
);
alter table public.contact_messages enable row level security;
create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);
create index if not exists contact_messages_user_idx on public.contact_messages (user_id);
create index if not exists contact_messages_handled_by_idx on public.contact_messages (handled_by);

-- Anyone may send a message; nobody but admins can read or change them.
create policy "contact: anyone can send" on public.contact_messages
  for insert to anon, authenticated
  with check (handled_at is null and handled_by is null);
create policy "contact: admins read" on public.contact_messages
  for select to authenticated using ((select public.is_admin()));
create policy "contact: admins update" on public.contact_messages
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on public.contact_messages from anon, authenticated;
grant insert (name, email, phone, topic, message) on public.contact_messages to anon, authenticated;
grant select, update (handled_at, handled_by) on public.contact_messages to authenticated;

-- Basic flood protection: at most 5 messages per email address per hour.
create or replace function public.contact_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.contact_messages
       where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You''ve sent several messages already. Please wait a little and try again.';
  end if;
  new.email := lower(trim(new.email));
  return new;
end;
$$;
revoke execute on function public.contact_rate_limit() from public, anon, authenticated;
drop trigger if exists contact_messages_rate_limit on public.contact_messages;
create trigger contact_messages_rate_limit
  before insert on public.contact_messages
  for each row execute function public.contact_rate_limit();

create or replace function public.on_contact_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.post_notify_event(jsonb_build_object('type', 'contact_message', 'message_id', new.id));
  return new;
end;
$$;
revoke execute on function public.on_contact_message() from public, anon, authenticated;
drop trigger if exists contact_messages_notify on public.contact_messages;
create trigger contact_messages_notify
  after insert on public.contact_messages
  for each row execute function public.on_contact_message();
