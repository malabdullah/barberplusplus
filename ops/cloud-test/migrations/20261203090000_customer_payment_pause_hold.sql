begin;
-- Hosted Test only. Keep an approved booking's remaining payment time across a
-- short customer-payment pause (owner decision, 3 December 2026).
--
-- - While new customer payments are paused, an approved booking awaiting
--   payment is not released when its pay-by time passes.
-- - When the pause ends, it gets the time it had left when its wait in the
--   pause began (for example 10 minutes), never past one minute before the
--   appointment. A booking approved during the pause keeps its own 30 minutes.
-- - Maximum hold: each booking is held at most 60 minutes from the moment its
--   wait in the pause began (the pause start, or its approval if later). After
--   that it is released, as it is one minute before the appointment, and
--   ending the pause does not extend it.
-- - A slot with an in-flight checkout (attempt creating, pending or
--   finalizing, within 10 minutes of its hold) is not released until the
--   booking sweep has reconciled that attempt.
-- - A released slot is never brought back.
--
-- The pause is set by the PAYMENTS_PAUSE_CUSTOMER / PAYMENTS_PAUSE_NEW Function
-- secrets. customer-booking records a pause here when it starts and after each
-- sweep; it never ends one, so an old copy of the Function cannot flip the
-- state back and forth. The operator ends it after unsetting the secret:
--   select public.payments_test_sync_customer_pause(false);
-- If that is forgotten, the per-booking 60-minute maximum still releases every
-- unpaid slot, and a booking approved later is held at most 60 minutes from
-- its approval.

create table payments_test.customer_pause (
  id boolean primary key default true check (id),
  paused_since timestamptz
);
insert into payments_test.customer_pause default values;
alter table payments_test.customer_pause enable row level security;
revoke all on table payments_test.customer_pause from public, anon, authenticated, service_role;

-- When a booking's wait in the pause began: the pause start, or its approval
-- (30 minutes before its pay-by time) if that was later.
create function payments_test.pause_wait_start(p_due timestamptz, p_since timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select greatest(p_since, p_due - interval '30 minutes')
$$;

-- The pay-by time after a pause ends: the time left when its wait began,
-- counted from now, capped one minute before the appointment.
create function payments_test.resumed_due(p_due timestamptz, p_since timestamptz, p_cutoff timestamptz, p_now timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select least(p_cutoff, p_due + greatest(interval '0', p_now - payments_test.pause_wait_start(p_due, p_since)))
$$;

create function payments_test.awaiting_release_due(p_booking public.bookings, p_since timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select
    -- One minute before the appointment, always.
    ((p_booking.date + p_booking.time) at time zone 'Asia/Kuwait') - interval '1 minute' <= clock_timestamp()
    -- The maximum hold, per booking.
    or (p_since is not null and payments_test.pause_wait_start(p_booking.online_payment_due_at, p_since) + interval '60 minutes' <= clock_timestamp())
    -- No pause: the normal pay-by time.
    or (p_since is null and p_booking.online_payment_due_at <= clock_timestamp())
$$;
revoke all on function payments_test.pause_wait_start(timestamptz, timestamptz) from public, anon, authenticated, service_role;
revoke all on function payments_test.resumed_due(timestamptz, timestamptz, timestamptz, timestamptz) from public, anon, authenticated, service_role;
revoke all on function payments_test.awaiting_release_due(public.bookings, timestamptz) from public, anon, authenticated, service_role;

create or replace function private.b_wallet_expire_approvals() returns void
language plpgsql security definer set search_path = '' as $$
declare appointment uuid; since timestamptz;
begin
  select paused_since into since from payments_test.customer_pause where id;
  for appointment in select b.id from public.bookings b
    where b.status='pending' and b.online_payment_state='awaiting_payment'
      and payments_test.awaiting_release_due(b, since)
      -- Reconcile an in-flight checkout before releasing its slot.
      and not exists(select 1 from payments_test.booking_attempts a where a.id=b.id
        and a.state in ('creating','pending','finalizing') and a.hold_until > clock_timestamp() - interval '10 minutes')
    order by b.online_payment_due_at for update of b skip locked limit 40
  loop
    perform private.b_wallet_change_state(appointment,'cancelled','expired');
  end loop;
end
$$;

-- Records the pause. Starting notes the time (a repeat keeps the first start).
-- Ending moves each still-awaiting booking's pay-by time forward by the paused
-- time it waited through, unless it is past its 60-minute maximum, which the
-- expiry job then releases. One booking that cannot be updated is skipped and
-- counted, never blocking the others.
create function payments_test.sync_customer_pause(p_paused boolean) returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare since timestamptz; resumed integer := 0; skipped integer := 0; appointment record; prior text;
begin
  if p_paused is null then raise exception 'INVALID_REQUEST'; end if;
  select paused_since into since from payments_test.customer_pause where id for update;
  if p_paused and since is null then
    update payments_test.customer_pause set paused_since = clock_timestamp() where id;
  elsif not p_paused and since is not null then
    prior := current_setting('barber.b_wallet_operation', true);
    for appointment in select b.id, b.online_payment_due_at,
        ((b.date + b.time) at time zone 'Asia/Kuwait') - interval '1 minute' as cutoff
      from public.bookings b
      where b.status='pending' and b.online_payment_state='awaiting_payment'
        and payments_test.pause_wait_start(b.online_payment_due_at, since) + interval '60 minutes' > clock_timestamp()
      order by b.id
      for update of b
    loop
      begin
        perform set_config('barber.b_wallet_operation', appointment.id::text, true);
        update public.bookings set online_payment_due_at =
            payments_test.resumed_due(appointment.online_payment_due_at, since, appointment.cutoff, clock_timestamp())
          where id = appointment.id;
        resumed := resumed + 1;
      exception when others then
        skipped := skipped + 1;
      end;
    end loop;
    perform set_config('barber.b_wallet_operation', coalesce(prior, ''), true);
    update payments_test.customer_pause set paused_since = null where id;
  end if;
  select paused_since into since from payments_test.customer_pause where id;
  return jsonb_build_object('paused', since is not null, 'pausedSince', since, 'resumed', resumed, 'skipped', skipped);
end
$$;
revoke all on function payments_test.sync_customer_pause(boolean) from public, anon, authenticated, service_role;

-- PostgREST exposes public functions only; this wrapper is service-role only.
create function public.payments_test_sync_customer_pause(p_paused boolean) returns jsonb
language sql security definer set search_path = '' as $$ select payments_test.sync_customer_pause(p_paused) $$;
revoke all on function public.payments_test_sync_customer_pause(boolean) from public, anon, authenticated, service_role;
grant execute on function public.payments_test_sync_customer_pause(boolean) to service_role;

notify pgrst,'reload schema';
commit;
