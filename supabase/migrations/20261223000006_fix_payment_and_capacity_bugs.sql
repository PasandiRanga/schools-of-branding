-- QA fixes (23 Dec 2026)
--  B1  A card payment that lands after the person switched to bank transfer must still
--      give them a ticket instead of failing on the one-booking-per-person rule.
--  B2  A bank slip for an expired hold is only accepted if a seat is still free.
--  B3  Approving a slip can't overbook unless the admin explicitly forces it.

-- ---------------------------------------------------------------- B1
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

  -- Another live booking for the same person and programme (e.g. they switched to bank transfer).
  select * into v_other from public.bookings
   where programme_id = v_booking.programme_id and user_id = v_booking.user_id
     and id <> v_booking.id and status not in ('rejected', 'cancelled')
   for update;

  if found and v_other.status = 'confirmed' then
    -- They already hold a ticket: keep the record of this payment so the team can refund it.
    update public.bookings
       set status = 'cancelled',
           payhere_payment_id = p_payment_id,
           admin_note = 'Paid by card after already holding ticket ' || coalesce(v_other.ticket_code, '')
                        || '. Refund needed.'
     where id = v_booking.id
    returning * into v_booking;
    return v_booking;
  elsif found then
    -- The card payment wins; the unpaid or unreviewed bank-transfer booking is closed.
    update public.bookings
       set status = 'cancelled',
           admin_note = 'Replaced by card payment ' || p_order_id
                        || case when v_other.slip_path is not null then '. A slip was also uploaded: check for a double payment.' else '' end
     where id = v_other.id;
  end if;

  select * into v_prog from public.programmes where id = v_booking.programme_id;

  -- A paid booking is confirmed even if its 30-minute hold lapsed; flag it if that overfills the room.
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

-- ---------------------------------------------------------------- B2
create or replace function public.submit_bank_slip(p_booking_id uuid, p_slip_path text)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_prog public.programmes;
begin
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> auth.uid()::text then
    raise exception 'Invalid slip file.';
  end if;

  select * into v_booking from public.bookings
   where id = p_booking_id and user_id = auth.uid()
     and payment_method = 'bank_transfer' and status = 'pending_payment';
  if not found then
    raise exception 'This booking cannot accept a payment slip.';
  end if;

  -- Lock the programme so the seat check below can't race another booking.
  select * into v_prog from public.programmes where id = v_booking.programme_id for update;

  if v_booking.created_at <= now() - interval '48 hours' then
    -- The hold lapsed. Accept only if a seat is still free (the lapsed hold no longer counts).
    if v_prog.status <> 'published' or v_prog.starts_at <= now()
       or (v_prog.capacity is not null and public.seats_taken(v_prog.id) >= v_prog.capacity) then
      raise exception 'Your 48-hour seat hold expired and the programme is now full. If you already transferred the money, contact us with reference SOB-% and we''ll sort it out.',
        upper(substr(replace(v_booking.id::text, '-', ''), 1, 8));
    end if;
  end if;

  update public.bookings
     set slip_path = p_slip_path, status = 'pending_approval', admin_note = null
   where id = v_booking.id
  returning * into v_booking;
  return v_booking;
end;
$$;

-- ---------------------------------------------------------------- B3
drop function if exists public.approve_booking(uuid);
create or replace function public.approve_booking(p_booking_id uuid, p_force boolean default false)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_prog public.programmes;
  v_confirmed integer;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;

  select * into v_booking from public.bookings
   where id = p_booking_id and status in ('pending_approval', 'pending_payment');
  if not found then
    raise exception 'Only pending bookings can be approved.';
  end if;

  select * into v_prog from public.programmes where id = v_booking.programme_id for update;
  select count(*) into v_confirmed from public.bookings
   where programme_id = v_prog.id and status = 'confirmed';
  if v_prog.capacity is not null and v_confirmed >= v_prog.capacity and not p_force then
    raise exception 'FULL: % of % seats are already confirmed.', v_confirmed, v_prog.capacity
      using errcode = 'P0001', hint = 'over_capacity';
  end if;

  update public.bookings
     set status = 'confirmed',
         ticket_code = coalesce(ticket_code, public.new_ticket_code()),
         confirmed_at = now(),
         reviewed_by = auth.uid(),
         admin_note = case when v_prog.capacity is not null and v_confirmed >= v_prog.capacity
                           then 'Approved over capacity by an admin.' else null end
   where id = v_booking.id
  returning * into v_booking;
  return v_booking;
end;
$$;

revoke execute on function public.approve_booking(uuid, boolean) from public, anon;
grant execute on function public.approve_booking(uuid, boolean) to authenticated;
revoke execute on function public.confirm_payhere_payment(text, text, numeric) from public, anon, authenticated;
revoke execute on function public.submit_bank_slip(uuid, text) from public, anon;
