begin;
-- MyFatoorah booking refunds on hosted Test (owner decision 2026-12-02:
-- MyFatoorah is the only payment gateway).
--
-- Before: a cancelled paid booking or a late capture was parked in manual
-- refund review, and the MyFatoorah check depended on the UPayments sweeper
-- to expire holds and close unanswered refund requests.
-- After: the MyFatoorah sweep returns those attempts so the Function sends one
-- MyFatoorah refund request, which MyFatoorah then carries out (owner,
-- 2 Dec 2026). The existing provider-neutral steps record it
-- (claim-refund -> requesting -> pending -> refunded, with the shop
-- settlement reversed once); any doubt goes to review. A refund request is
-- never repeated: an unanswered request moves to review after three minutes.
-- The sweep also expires its own holds.
-- Attempts already in refund review stay there for manual handling.
create or replace function public.myfatoorah_test_booking(p_action text, p_id uuid default null::uuid, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
 set statement_timeout to '12s'
as $function$
declare a upayments_test.booking_attempts%rowtype; shop uuid; result jsonb; invoice text; wallet_path boolean;
begin
 if p_action='route' then
  if p_data?'capability' then select shop_id into shop from upayments_test.booking_attempts
   where capability_hash=extensions.digest(((p_data->>'capability')::uuid)::text,'sha256') and provider='myfatoorah';
  elsif p_id is not null then
   select shop_id into shop from upayments_test.booking_attempts where id=p_id and provider='myfatoorah';
   if shop is null then select branch_id into shop from public.bookings where id=p_id; end if;
  else shop:=(p_data->>'branch_id')::uuid; end if;
  return to_jsonb(exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop));
 end if;
 if p_action='sweep' then
  if p_data->>'secret' is distinct from (select decrypted_secret from vault.decrypted_secrets where name='upayments_test_booking_sweep')
   or length(coalesce(p_data->>'secret',''))<>64 then raise exception 'UPAYMENTS_FORBIDDEN'; end if;
  -- An unanswered refund request is never sent again automatically.
  update upayments_test.booking_attempts pay set refund_state='review'
   where pay.provider='myfatoorah' and pay.refund_state='requesting' and pay.next_check<clock_timestamp();
  update upayments_test.booking_attempts pay set state='expired',booking_data=null
   where pay.provider='myfatoorah' and pay.state in ('creating','pending') and pay.hold_until<=clock_timestamp();
  return coalesce((select jsonb_agg(id) from (select pay.id from upayments_test.booking_attempts pay
    left join myfatoorah_test.booking_invoices i on i.attempt_id=pay.id
    where pay.provider='myfatoorah' and pay.next_check<=clock_timestamp() and (
     (pay.state in ('pending','expired','failed') and i.invoice_id is not null and pay.created_at>clock_timestamp()-interval '24 hours')
     or pay.refund_state='pending'
     or (pay.refund_state is null and (pay.state='review' or (pay.state='paid'
      and exists(select 1 from public.bookings b where b.id=pay.id and b.status='cancelled'))))
    ) order by pay.next_check limit 8) rows),'[]'::jsonb);
 end if;
 if p_action='read' then
  select * into a from upayments_test.booking_attempts where provider='myfatoorah'
   and capability_hash=extensions.digest(((p_data->>'capability')::uuid)::text,'sha256');
  if not found then return null; end if;
 else
  if p_id is not null then
   perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
   select * into a from upayments_test.booking_attempts where id=p_id;
   if found and a.provider<>'myfatoorah' then raise exception 'UPAYMENTS_FORBIDDEN'; end if;
  end if;
 end if;
 shop:=a.shop_id;
 if p_action in ('start','request-approval') then shop:=(p_data->'booking'->>'branch_id')::uuid;
 elsif p_action='slots' then shop:=(p_data->>'branch_id')::uuid;
 elsif p_action='approval-checkout' and shop is null then select branch_id into shop from public.bookings where id=p_id; end if;
 -- Refund steps must finish for an existing attempt even if its shop has
 -- since left the MyFatoorah list.
 if p_action in ('inquire','defer','claim-refund','refund-pending','refund-review','refunded') then
  if a.id is null then raise exception 'UPAYMENTS_NOT_AVAILABLE'; end if;
 elsif shop is null or not exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop) then raise exception 'UPAYMENTS_NOT_AVAILABLE'; end if;
 if p_action in ('start','request-approval','approval-checkout') then
  if not exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop and enabled)
    or coalesce((p_data->>'wallet_fils')::bigint,0)<>0 then raise exception 'UPAYMENTS_NOT_AVAILABLE'; end if;
  result:=upayments_test.booking_with_methods(p_action,p_id,case when p_action='approval-checkout' then p_data||jsonb_build_object('wallet_fils',0) else p_data-'wallet_fils' end);
  if p_action='request-approval' then return result; end if;
  update upayments_test.booking_attempts set provider='myfatoorah',wallet_id=null where id=p_id and wallet_fils=0;
  insert into myfatoorah_test.booking_invoices(attempt_id) values(p_id) on conflict do nothing;
  select * into a from upayments_test.booking_attempts where id=p_id;
  return result||jsonb_build_object('provider','myfatoorah','create',a.state='creating');
 elsif p_action='slots' then
  result:=upayments_test.booking_with_methods('slots',null,p_data);
  return result||jsonb_build_object('payment_provider','myfatoorah','wallet_payment',false,
    'online_payment',coalesce((result->>'online_payment')::boolean,false) and exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop and enabled),
    'approval_payment',coalesce((result->>'wallet_payment')::boolean,false) and upayments_test.shop_payment_method(shop)<>'at_shop' and exists(select 1 from myfatoorah_test.booking_shops where shop_id=shop and enabled));
 elsif p_action='claim-create' then
  update myfatoorah_test.booking_invoices set create_claimed=true where attempt_id=p_id and not create_claimed
    and a.state='creating' and a.hold_until>clock_timestamp()+interval '1 minute';
  return to_jsonb(found);
 elsif p_action='inquire' then
  select invoice_id into invoice from myfatoorah_test.booking_invoices where attempt_id=p_id;
  return jsonb_build_object('id',a.id,'sessionId',invoice,'totalFils',a.total_fils,'holdUntil',a.hold_until,'state',a.state,
   'paymentId',case when a.track_id ~ '^myfatoorah:[0-9]{1,100}$' then substr(a.track_id,12) end,
   'refundState',a.refund_state,'refundOrderId',a.refund_order_id,
   'refundDue',a.refund_state is null and (a.state='review' or (a.state='paid'
     and exists(select 1 from public.bookings b where b.id=a.id and b.status='cancelled'))));
 elsif p_action='attach' then
  if coalesce(p_data->>'sessionId','')!~'^[0-9]{1,30}$' or coalesce(p_data->>'checkoutUrl','')!~'^https://demo[.]myfatoorah[.]com/' then raise exception 'UPAYMENTS_PROVIDER_MISMATCH'; end if;
  update myfatoorah_test.booking_invoices set invoice_id=p_data->>'sessionId'
   where attempt_id=p_id and create_claimed and invoice_id is null;
  if not found then raise exception 'UPAYMENTS_PROVIDER_MISMATCH'; end if;
 elsif p_action='capture' then
  select invoice_id into invoice from myfatoorah_test.booking_invoices where attempt_id=p_id;
  if invoice is null or invoice is distinct from p_data->>'sessionId' or coalesce(p_data->>'paymentId','')!~'^[0-9]{1,100}$'
   or p_data->>'externalIdentifier' is distinct from p_id::text or p_data->>'currency' is distinct from 'KWD'
   or (p_data->>'totalFils')::bigint is distinct from a.total_fils then raise exception 'UPAYMENTS_PROVIDER_MISMATCH'; end if;
  p_data:=p_data||jsonb_build_object('providerOrderId',invoice,'trackId','myfatoorah:'||(p_data->>'paymentId'));
 elsif p_action='claim-refund' then
  if a.refund_state is not null or not (a.state='review' or (a.state='paid'
    and exists(select 1 from public.bookings b where b.id=p_id and b.status='cancelled'))) then return 'false'::jsonb; end if;
  -- The shared engine returns wallet-backed refunds to the wallet itself
  -- (with its own partial-refund check); everything else goes to MyFatoorah.
  wallet_path:=a.state='paid' and a.wallet_id is not null and (a.wallet_fils>0 or a.wallet_refund_preference='wallet');
  -- Without a verified MyFatoorah payment there is nothing to refund against.
  if not wallet_path and coalesce(a.track_id,'')!~'^myfatoorah:[0-9]{1,100}$' then
   update upayments_test.booking_attempts set refund_state='review' where id=p_id;
   return 'false'::jsonb;
  end if;
  -- Take the same receipt lock as manual refund recording and reversals
  -- before deciding. Any refund already recorded on the receipt (partial or
  -- full), or a reversal of the original receipt, means the shop's share may
  -- already be taken back, so no MyFatoorah request is sent and a person
  -- reviews it. Once this claim commits, the guard trigger below refuses a
  -- manual refund or reversal until the automatic refund is settled.
  if a.receipt_id is not null then
   perform 1 from private.settlement_receipts where id=a.receipt_id for update;
   if not wallet_path and (exists(select 1 from private.settlement_journals j where j.receipt_id=a.receipt_id and j.kind='refund')
     or exists(select 1 from private.settlement_journals x join private.settlement_journals j on j.id=x.reverses_id
      where j.receipt_id=a.receipt_id and j.kind='receipt')) then
    update upayments_test.booking_attempts set refund_state='review' where id=p_id;
    return 'false'::jsonb;
   end if;
  end if;
  return upayments_test.booking_with_methods(p_action,p_id,p_data);
 elsif p_action in ('refund-pending','refunded') then
  if coalesce(p_data->>'refundOrderId','')!~'^[A-Za-z0-9_-]{1,64}$' then raise exception 'UPAYMENTS_PROVIDER_MISMATCH'; end if;
 elsif p_action not in ('read','failed','defer','refund-review') then raise exception 'INVALID_REQUEST';
 end if;
 result:=upayments_test.booking_with_methods(p_action,coalesce(p_id,a.id),p_data);
 return result||jsonb_build_object('provider','myfatoorah');
end $function$;

-- Manual refund recording and reversals (settlement_api.dispatch
-- 'record-refund' and 'reverse-event') lock the receipt before inserting
-- their journal, as claim-refund now does. While a MyFatoorah refund is being
-- requested or awaited, nothing may be reversed on that receipt, and only the
-- attempt's own 'refunded' step may add a refund journal to it.
create or replace function private.myfatoorah_refund_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
 if exists(select 1 from upayments_test.booking_attempts a
   where a.receipt_id=new.receipt_id and a.provider='myfatoorah' and a.refund_state in ('requesting','pending')
     and (new.kind='reversal' or new.created_by is distinct from a.id)) then
  raise exception 'SETTLEMENT_REFUND_IN_PROGRESS';
 end if;
 return new;
end $function$;
revoke all on function private.myfatoorah_refund_guard() from public;
drop trigger if exists myfatoorah_refund_guard on private.settlement_journals;
create trigger myfatoorah_refund_guard before insert on private.settlement_journals
 for each row when (new.kind in ('refund','reversal')) execute function private.myfatoorah_refund_guard();
notify pgrst,'reload schema';
commit;
