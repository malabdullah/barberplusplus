begin;
-- Hosted Test only. Keep an approved booking's remaining payment time across a
-- short customer-payment pause, and never release a slot that may already be
-- paid as an ordinary unpaid booking (owner decisions and Codex review,
-- 3 December 2026).
--
-- Holding an unpaid approved booking (status pending, payment awaiting):
-- - While new customer payments are paused, its pay-by time does not lapse.
-- - When the pause ends, it gets the time it had left when its wait in the
--   pause began (the pause start, or its approval if later), counted from the
--   moment the pause ended and never past one minute before the appointment.
-- - Maximum hold: 60 minutes from when its wait in the pause began. After that
--   it is released and ending the pause does not extend it.
--
-- Money first, in every state (paused or not):
-- - A booking whose checkout may have reached MyFatoorah (an attempt being
--   created, pending, finalizing, or locally expired with an invoice) is never
--   released by the timer. Only the provider decides it: the booking sweep
--   either captures a verified payment, which confirms the booking while it is
--   still held, or records a provider-closed invoice as failed, which releases
--   it. Local expiry alone is not evidence that no money was captured.
-- - If MyFatoorah still has not decided at the appointment cutoff, or two
--   hours after the checkout hold (the sweep checks every minute, so this means
--   the provider is not answering or does not know the invoice), the slot is
--   released and the booking is listed in payments_test.payment_release_review.
--   A payment that arrives after that goes to the existing review and refund
--   path; it never confirms a released booking.
-- - A released slot is never brought back.
--
-- Ending a pause is recoverable: every booking to restore is queued first with
-- the pause start and the moment the pause ended, then restored one by one. A
-- booking that cannot be updated stays queued (and held) and is retried by the
-- next call; a restored booking leaves the queue, so it is never extended twice.
--
-- Who records the pause: the operator, with
--   select public.payments_test_sync_customer_pause(true);   -- start
--   select public.payments_test_sync_customer_pause(false);  -- end (or retry)
-- customer-booking also records a start when it boots and after each sweep
-- while PAYMENTS_PAUSE_CUSTOMER/PAYMENTS_PAUSE_NEW is set, sending the time it
-- booted. A start report from a copy that booted before the last end (plus five
-- minutes for secret propagation) is ignored, so an old copy cannot restart a
-- pause the operator has ended. Only the operator ends a pause.

create table payments_test.customer_pause (
  id boolean primary key default true check (id),
  paused_since timestamptz,
  resumed_at timestamptz
);
insert into payments_test.customer_pause default values;

-- remaining: the time the booking had left when its wait in the pause began;
-- restored as resumed_at + remaining. If a new pause starts while a booking is
-- still queued, ending that pause carries over what was left of it.
create table payments_test.pause_resume_queue (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  since timestamptz not null,
  resumed_at timestamptz not null,
  remaining interval not null check (remaining >= interval '0')
);

create table payments_test.payment_release_review (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  attempt_state text not null,
  released_at timestamptz not null default clock_timestamp()
);

alter table payments_test.customer_pause enable row level security;
alter table payments_test.pause_resume_queue enable row level security;
alter table payments_test.payment_release_review enable row level security;
revoke all on table payments_test.customer_pause, payments_test.pause_resume_queue, payments_test.payment_release_review
  from public, anon, authenticated, service_role;

-- When a booking's wait in the pause began: the pause start, or its approval
-- (30 minutes before its original pay-by time) if that was later.
create function payments_test.pause_wait_start(p_due timestamptz, p_since timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select greatest(p_since, p_due - interval '30 minutes')
$$;

-- Reference formula, used by the tests: the pay-by time after a pause ends at
-- p_resumed is the time it had left when its wait began, counted from
-- p_resumed, capped at the cutoff. The resume queue stores that time left and
-- applies it as resumed_at + remaining.
create function payments_test.resumed_due(p_due timestamptz, p_since timestamptz, p_cutoff timestamptz, p_resumed timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select least(p_cutoff, p_due + greatest(interval '0', p_resumed - payments_test.pause_wait_start(p_due, p_since)))
$$;

-- True while the booking's checkout may have reached MyFatoorah and the
-- provider has not decided it. Paid, failed and review attempts are decided.
-- An attempt still creating after its hold, or expired without an invoice,
-- never gave the customer a checkout link.
create function payments_test.payment_uncertain(p_booking uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists(select 1 from payments_test.booking_attempts a where a.id = p_booking and (
    a.state in ('finalizing','pending')
    or (a.state = 'creating' and a.hold_until > clock_timestamp())
    or (a.state = 'expired' and a.session_id is not null)
    -- The invoice request was sent but its answer never recorded: the invoice
    -- may exist at MyFatoorah. This stays evidence at any age; only the slot
    -- hold is bounded (payment_unresolved), and release routes it to review.
    or (a.state in ('creating','expired') and a.session_id is null
      and exists(select 1 from myfatoorah_test.booking_invoices i
        where i.attempt_id = a.id and i.create_claimed and i.invoice_id is null))))
$$;

-- Uncertain and still within the window in which the booking sweep is
-- expected to get MyFatoorah's answer: the timer must wait for it.
create function payments_test.payment_unresolved(p_booking uuid)
returns boolean language sql stable set search_path = '' as $$
  select payments_test.payment_uncertain(p_booking) and exists(select 1 from payments_test.booking_attempts a
    where a.id = p_booking and a.provider = 'myfatoorah'
      and a.hold_until > clock_timestamp() - interval '2 hours'
      and a.created_at > clock_timestamp() - interval '24 hours')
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
revoke all on function payments_test.pause_wait_start(timestamptz, timestamptz),
  payments_test.resumed_due(timestamptz, timestamptz, timestamptz, timestamptz),
  payments_test.payment_uncertain(uuid),
  payments_test.payment_unresolved(uuid),
  payments_test.awaiting_release_due(public.bookings, timestamptz)
  from public, anon, authenticated, service_role;

create or replace function private.b_wallet_expire_approvals() returns void
language plpgsql security definer set search_path = '' as $$
declare held_id uuid; pause_since timestamptz;
begin
  select paused_since into pause_since from payments_test.customer_pause where id;
  for held_id in select b.id from public.bookings b
    left join payments_test.pause_resume_queue q on q.booking_id = b.id
    where b.status='pending' and b.online_payment_state='awaiting_payment'
      -- A booking still queued for restoring is held under the current pause,
      -- or else under the pause it waited through.
      and (payments_test.awaiting_release_due(b, coalesce(pause_since, q.since))
        -- Between pauses, a queued booking whose restore keeps failing still
        -- ends at its own restored pay-by time.
        or (pause_since is null and q.booking_id is not null and q.resumed_at + q.remaining <= clock_timestamp()))
      -- Only the provider decides a possibly paid slot before the cutoff.
      and (not payments_test.payment_unresolved(b.id)
        or ((b.date + b.time) at time zone 'Asia/Kuwait') - interval '1 minute' <= clock_timestamp())
    order by b.online_payment_due_at for update of b skip locked limit 40
  loop
    -- Released while money may still be at MyFatoorah: list it for review.
    if payments_test.payment_uncertain(held_id) then
      insert into payments_test.payment_release_review(booking_id, attempt_state)
        select a.id, a.state from payments_test.booking_attempts a where a.id = held_id
        on conflict (booking_id) do nothing;
    end if;
    delete from payments_test.pause_resume_queue where booking_id = held_id;
    perform private.b_wallet_change_state(held_id,'cancelled','expired');
  end loop;
end
$$;

-- Restores queued bookings one at a time. Locks the booking first and then its
-- queue row, the same order as the expiry job, and skips a booking someone
-- else holds; anything not restored stays queued for the next call.
create function payments_test.restore_paused_bookings() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare restored integer := 0; failed integer := 0; booking uuid; item record; prior text;
begin
  prior := current_setting('barber.b_wallet_operation', true);
  for booking in select q.booking_id from payments_test.pause_resume_queue q order by q.booking_id loop
    begin
      perform 1 from public.bookings b where b.id = booking for update skip locked;
      if not found then
        if not exists(select 1 from public.bookings b where b.id = booking) then
          delete from payments_test.pause_resume_queue where booking_id = booking;
        else failed := failed + 1; end if;
        continue;
      end if;
      delete from payments_test.pause_resume_queue q where q.booking_id = booking returning q.resumed_at, q.remaining into item;
      if not found then continue; end if;
      perform set_config('barber.b_wallet_operation', booking::text, true);
      update public.bookings b set online_payment_due_at = least(((b.date + b.time) at time zone 'Asia/Kuwait') - interval '1 minute',
          item.resumed_at + item.remaining)
        where b.id = booking and b.status='pending' and b.online_payment_state='awaiting_payment';
      if found then restored := restored + 1; end if;
      perform set_config('barber.b_wallet_operation', coalesce(prior, ''), true);
    exception when others then
      failed := failed + 1;
    end;
  end loop;
  perform set_config('barber.b_wallet_operation', coalesce(prior, ''), true);
  return jsonb_build_object('restored', restored, 'failed', failed);
end
$$;
revoke all on function payments_test.restore_paused_bookings() from public, anon, authenticated, service_role;

-- Records the pause (see the header). p_reported_from is the boot time of the
-- Function copy reporting a start; the operator leaves it null.
create function payments_test.sync_customer_pause(p_paused boolean, p_reported_from timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare state payments_test.customer_pause%rowtype; work jsonb := '{"restored":0,"failed":0}'; ignored boolean := false;
begin
  if p_paused is null or (p_reported_from is not null and not p_paused) then raise exception 'INVALID_REQUEST'; end if;
  select * into state from payments_test.customer_pause where id for update;
  if p_paused then
    if state.paused_since is null then
      -- A fast clock on the reporting copy must not get past the rule.
      if p_reported_from is not null and state.resumed_at is not null
         and least(p_reported_from, clock_timestamp()) <= state.resumed_at + interval '5 minutes' then
        ignored := true;
      else
        -- Finish restoring the last pause first, so its bookings are not
        -- measured against the new one.
        work := payments_test.restore_paused_bookings();
        update payments_test.customer_pause set paused_since = clock_timestamp() where id;
      end if;
    end if;
  else
    if state.paused_since is not null then
      insert into payments_test.pause_resume_queue as q (booking_id, since, resumed_at, remaining)
        select b.id, state.paused_since, clock_timestamp(),
            greatest(interval '0', b.online_payment_due_at - payments_test.pause_wait_start(b.online_payment_due_at, state.paused_since))
          from public.bookings b
          left join payments_test.pause_resume_queue old on old.booking_id = b.id
          where b.status='pending' and b.online_payment_state='awaiting_payment'
            -- Within its maximum hold for this pause (a booking still queued
            -- from the last pause waited from this pause's start).
            and case when old.booking_id is null
              then payments_test.pause_wait_start(b.online_payment_due_at, state.paused_since)
              else state.paused_since end + interval '60 minutes' > clock_timestamp()
        -- Still queued from the last pause: it had (last end + remaining)
        -- when this pause began; carry over what was left of that.
        on conflict (booking_id) do update set since = excluded.since, resumed_at = excluded.resumed_at,
          remaining = greatest(interval '0', q.resumed_at + q.remaining - excluded.since);
      update payments_test.customer_pause set paused_since = null, resumed_at = clock_timestamp() where id;
    end if;
    -- Restore queued bookings, including any left by an earlier try.
    work := payments_test.restore_paused_bookings();
  end if;
  select * into state from payments_test.customer_pause where id;
  return jsonb_build_object('paused', state.paused_since is not null, 'pausedSince', state.paused_since,
    'ignored', ignored, 'restored', (work->>'restored')::int, 'failed', (work->>'failed')::int,
    'outstanding', (select count(*) from payments_test.pause_resume_queue));
end
$$;
revoke all on function payments_test.sync_customer_pause(boolean, timestamptz) from public, anon, authenticated, service_role;

-- PostgREST exposes public functions only; this wrapper is service-role only.
create function public.payments_test_sync_customer_pause(p_paused boolean, p_reported_from timestamptz default null) returns jsonb
language sql security definer set search_path = '' as $$ select payments_test.sync_customer_pause(p_paused, p_reported_from) $$;
revoke all on function public.payments_test_sync_customer_pause(boolean, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.payments_test_sync_customer_pause(boolean, timestamptz) to service_role;

-- A verified MyFatoorah payment for an approved booking the database is still
-- holding (pending, awaiting payment) confirms it even after the checkout hold
-- or pay-by time passed during a pause or reconciliation, as long as the
-- appointment cutoff (one minute before it) has not passed. Wallet-funded parts keep their original rule
-- (the wallet reservation ends with the hold). Anything else still goes to
-- review and the existing refund path.
do $$ declare f oid; definition text; changed text;
begin
  select p.oid into strict f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='payments_test' and p.proname='booking_with_wallet';
  definition := pg_get_functiondef(f);
  if (length(definition)-length(replace(definition,E'    if a.hold_until>clock_timestamp() and\n       (a.approved_booking or','')))
     <> length(E'    if a.hold_until>clock_timestamp() and\n       (a.approved_booking or') then raise exception 'capture hold condition must match once'; end if;
  changed := replace(definition,
    E'    if a.hold_until>clock_timestamp() and\n       (a.approved_booking or',
    E'    if (a.hold_until>clock_timestamp() or (a.approved_booking and a.wallet_fils=0)) and\n       (a.approved_booking or');
  if changed = definition then raise exception 'capture hold condition not found'; end if;
  definition := changed;
  if (length(definition)-length(replace(definition,E'            or approved.online_payment_due_at<=clock_timestamp() or approved.price*1000<>a.total_fils','')))
     <> length(E'            or approved.online_payment_due_at<=clock_timestamp() or approved.price*1000<>a.total_fils') then
    raise exception 'capture window condition must match once'; end if;
  changed := replace(definition,
    E'            or approved.online_payment_due_at<=clock_timestamp() or approved.price*1000<>a.total_fils',
    E'            or (approved.online_payment_due_at<=clock_timestamp() and a.wallet_fils<>0)\n'
    || E'            or ((approved.date+approved.time) at time zone ''Asia/Kuwait'') - interval ''1 minute''<=clock_timestamp()\n'
    || E'            or approved.price*1000<>a.total_fils');
  if changed = definition then raise exception 'capture window condition not found'; end if;
  execute changed;
end $$;

-- The approved-booking view tells the website when the database is holding a
-- booking past its pay-by time (pause or provider check) and whether new
-- customer payments are paused, so the page needs no rebuild.
do $$ declare f oid; definition text; changed text;
begin
  select p.oid into strict f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='b_wallet_api' and p.proname='booking';
  definition := pg_get_functiondef(f);
  if (length(definition)-length(replace(definition,$r$'payBy',appointment.online_payment_due_at,$r$,'')))
     <> length($r$'payBy',appointment.online_payment_due_at,$r$) then raise exception 'booking view must match once'; end if;
  changed := replace(definition,
    $r$'payBy',appointment.online_payment_due_at,$r$,
    $r$'payBy',appointment.online_payment_due_at,
    'held',appointment.status='pending' and appointment.online_payment_state='awaiting_payment'
      and appointment.online_payment_due_at<=clock_timestamp()
      and (exists(select 1 from payments_test.customer_pause where id and paused_since is not null)
        or exists(select 1 from payments_test.pause_resume_queue where booking_id=appointment.id)
        or payments_test.payment_unresolved(appointment.id)),
    'checkingPayment',payments_test.payment_unresolved(appointment.id),
    'paymentsPaused',exists(select 1 from payments_test.customer_pause where id and paused_since is not null),$r$);
  if changed = definition then raise exception 'booking view not found'; end if;
  execute changed;
end $$;

-- Admin and Super Admin can free an approved booking's slot early (owner,
-- 3 December 2026), never while its payment may still be coming through.
-- Every release is recorded once per request id (who, why, when, the payment
-- state and pay-by time it replaced, and whether a pause was on); every
-- refused try is recorded too. No foreign keys, so the record outlives the
-- booking.
create table payments_test.hold_release_audit (
  request_id uuid primary key,
  actor_id uuid not null,
  booking_id uuid not null,
  reason text not null check (length(reason) between 3 and 240),
  attempt_state text,
  pay_by timestamptz,
  paused boolean not null,
  released_at timestamptz not null default clock_timestamp()
);
create index hold_release_audit_booking on payments_test.hold_release_audit(booking_id);
create table payments_test.hold_release_refusals (
  id bigint generated always as identity primary key,
  request_id uuid not null,
  actor_id uuid not null,
  booking_id uuid not null,
  reason text not null,
  code text not null,
  refused_at timestamptz not null default clock_timestamp()
);
alter table payments_test.hold_release_audit enable row level security;
alter table payments_test.hold_release_refusals enable row level security;
revoke all on table payments_test.hold_release_audit, payments_test.hold_release_refusals from public, anon, authenticated, service_role;

create function public.payments_test_admin_holds(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '12s' set lock_timeout = '3s' as $$
declare request uuid; booking uuid; reason text; prior payments_test.hold_release_audit%rowtype;
  appointment public.bookings%rowtype; paused boolean; refusal text; attempt text; prior_operation text;
begin
  -- is_admin() is the live role (stored admin or agent) with an MFA session.
  if not public.is_admin() then raise exception 'WALLET_FORBIDDEN' using errcode='42501'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 2048 then raise exception 'WALLET_INVALID'; end if;
  select paused_since is not null into paused from payments_test.customer_pause where id;
  if p_action = 'list' then
    return jsonb_build_object('paused', paused,
      'more', (select count(*) > 100 from public.bookings where status='pending' and online_payment_state='awaiting_payment'),
      'bookings', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'shop', br.name, 'shopAr', br.name_ar, 'date', b.date, 'time', b.time,
        'payBy', b.online_payment_due_at, 'held', b.online_payment_due_at <= clock_timestamp(),
        'checkingPayment', payments_test.payment_uncertain(b.id),
        'queued', exists(select 1 from payments_test.pause_resume_queue q where q.booking_id = b.id))
        order by b.online_payment_due_at)
      from (select * from public.bookings where status='pending' and online_payment_state='awaiting_payment'
        order by online_payment_due_at limit 100) b
      join public.branches br on br.id = b.branch_id), '[]'::jsonb));
  end if;
  if p_action is distinct from 'release' then raise exception 'WALLET_INVALID'; end if;
  begin
    request := nullif(p_data->>'requestId','')::uuid;
    booking := nullif(p_data->>'bookingId','')::uuid;
  exception when invalid_text_representation then raise exception 'WALLET_INVALID';
  end;
  reason := btrim(coalesce(p_data->>'reason',''));
  if request is null or booking is null or length(reason) not between 3 and 240 then raise exception 'WALLET_REASON_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(request::text, 527441));
  select * into prior from payments_test.hold_release_audit where request_id = request;
  if found then
    if prior.actor_id <> auth.uid() or prior.booking_id <> booking or prior.reason <> reason then raise exception 'WALLET_RETRY_CHANGED'; end if;
    return jsonb_build_object('id', booking, 'released', true);
  end if;
  -- Same first lock as a payment checkout, attach or capture for this booking,
  -- so a payment cannot be part-way through while we decide.
  perform pg_advisory_xact_lock(hashtextextended(booking::text, 0));
  select * into appointment from public.bookings where id = booking for update;
  select a.state into attempt from payments_test.booking_attempts a where a.id = booking;
  if appointment.id is null or appointment.status <> 'pending'
     or appointment.online_payment_state is distinct from 'awaiting_payment' then
    refusal := 'WALLET_PAYMENT_WINDOW_CLOSED';
  elsif payments_test.payment_uncertain(booking) then
    refusal := 'WALLET_PAYMENT_UNRESOLVED';
  end if;
  if refusal is not null then
    -- Recorded, then reported as a normal reply (an error would undo the record).
    insert into payments_test.hold_release_refusals(request_id, actor_id, booking_id, reason, code)
      values(request, auth.uid(), booking, reason, refusal);
    return jsonb_build_object('id', booking, 'released', false, 'error', refusal);
  end if;
  delete from payments_test.pause_resume_queue where booking_id = booking;
  -- The same transition as an expiry, made as a staff cancellation: the
  -- booking policy guard requires the reason on this update and records the
  -- Admin as the actor (staff_cancellation, modified_by_*).
  prior_operation := current_setting('barber.b_wallet_operation', true);
  perform set_config('barber.b_wallet_operation', booking::text, true);
  update public.bookings set status = 'cancelled', online_payment_state = 'expired',
      staff_cancellation = jsonb_build_object('reason', reason)
    where id = booking;
  perform set_config('barber.b_wallet_operation', coalesce(prior_operation, ''), true);
  insert into payments_test.hold_release_audit(request_id, actor_id, booking_id, reason, attempt_state, pay_by, paused)
    values(request, auth.uid(), booking, reason, attempt, appointment.online_payment_due_at, paused);
  return jsonb_build_object('id', booking, 'released', true);
end
$$;
revoke all on function public.payments_test_admin_holds(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.payments_test_admin_holds(text, jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
