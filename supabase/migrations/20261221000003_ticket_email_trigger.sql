-- When a booking becomes confirmed, ask the send-ticket Edge Function to email it.
-- The function is authenticated with a random secret kept in Vault (never in plain SQL).

select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'ticket_webhook_secret',
  'Shared secret between the bookings trigger and the send-ticket Edge Function'
)
where not exists (select 1 from vault.secrets where name = 'ticket_webhook_secret');

-- The Edge Function (service role) checks a received secret with this.
create or replace function public.verify_webhook_secret(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'ticket_webhook_secret' and decrypted_secret = p_secret
  );
$$;
revoke execute on function public.verify_webhook_secret(text) from public, anon, authenticated;
grant execute on function public.verify_webhook_secret(text) to service_role;

create or replace function public.notify_ticket_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'confirmed'
     and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    perform net.http_post(
      url := 'https://uufhndqwciasxcobjqzl.supabase.co/functions/v1/send-ticket',
      body := jsonb_build_object('booking_id', new.id),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-webhook-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'ticket_webhook_secret')
      ),
      timeout_milliseconds := 10000
    );
  end if;
  return new;
end;
$$;
revoke execute on function public.notify_ticket_confirmed() from public, anon, authenticated;

create trigger bookings_ticket_email
  after insert or update of status on public.bookings
  for each row execute function public.notify_ticket_confirmed();
