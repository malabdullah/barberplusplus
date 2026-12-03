begin;
-- Remove UPayments from hosted Test (owner, 2 Dec 2026: MyFatoorah is the only
-- payment gateway; remove UPayments completely).
-- Requires 20261202150000 (refunds) and 20261202160000 (wallet) first.
--
-- 1. Drops the UPayments subscription sandbox (its API wrappers, attempts,
--    capacity quotes and fixture) and the UPayments booking wrapper.
-- 2. Renames the provider-neutral booking engine schema upayments_test to
--    payments_test and rewrites every function body that referred to it, the
--    sweep secret name and the sweep path. Rows, grants and owners are kept.
-- 3. Closes old UPayments top-ups still awaiting review, so those Test
--    wallets can top up through MyFatoorah.
-- 4. Adds public.test_shop_booking for the non-payment booking actions
--    (slots, book at the shop) that the old wrapper also served.
-- Historical rows keep provider 'upayments' as a record; error codes such as
-- UPAYMENTS_NOT_AVAILABLE stay because the iOS and Android apps match them.

drop function public.upayments_test_manager(text,jsonb);
drop function public.upayments_test_provider(text,uuid,jsonb);
drop function public.upayments_test_booking(text,uuid,jsonb);
drop function upayments_test.manager_api(text,jsonb);
drop function upayments_test.provider_api(text,uuid,jsonb);
drop function upayments_test.view_attempt(upayments_test.attempts);
drop function upayments_test.capacity_basis_matches(private.billing_subscriptions,jsonb);
drop table upayments_test.capacity_quotes, upayments_test.attempts, upayments_test.fixture;

alter schema upayments_test rename to payments_test;
alter table payments_test.booking_attempts alter column provider set default 'myfatoorah';
alter trigger upayments_test_booking_hold on public.bookings rename to booking_payment_hold;

do $$ declare f record; definition text; begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname not in ('pg_catalog','information_schema') and p.prokind='f'
     and (p.prosrc like '%upayments_test%' or p.prosrc like '%/customer-booking/upayments/sweep%')
     and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') loop
  definition:=pg_get_functiondef(f.oid);
  definition:=replace(definition,'upayments_test_booking_sweep','booking_payments_sweep');
  definition:=replace(definition,'/customer-booking/upayments/sweep','/customer-booking/payments/sweep');
  definition:=replace(definition,'upayments_test.','payments_test.');
  execute definition;
 end loop;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname not in ('pg_catalog','information_schema') and p.prosrc like '%upayments_test%') then
  raise exception 'A function still refers to upayments_test';
 end if;
end $$;

select vault.update_secret(id,null,'booking_payments_sweep') from vault.secrets where name='upayments_test_booking_sweep';
do $$ begin
 if not exists(select 1 from vault.secrets where name='booking_payments_sweep') then raise exception 'Sweep secret missing'; end if;
end $$;
select cron.unschedule('upayments-test-booking-sweep');
select cron.schedule('booking-payments-sweep','* * * * *','select payments_test.kick_booking_payments()');

-- Old UPayments top-ups still awaiting review (synthetic, 24 Nov 2026, never
-- credited) would keep those Test wallets from starting a MyFatoorah top-up.
update private.b_wallet_topups set state='failed',checkout_url=null
 where provider='upayments' and state in ('creating','pending','review');

-- Booking actions that take no online payment, for every shop.
create function public.test_shop_booking(p_action text, p_id uuid, p_data jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
 set statement_timeout to '12s'
as $function$
begin
 if p_action='slots' then
  return payments_test.booking_with_methods('slots',null,p_data)||jsonb_build_object('online_payment',false,'wallet_payment',false);
 elsif p_action='book-at-shop' then
  return payments_test.booking_with_methods('book-at-shop',p_id,p_data);
 end if;
 raise exception 'UPAYMENTS_NOT_AVAILABLE';
end $function$;
revoke all on function public.test_shop_booking(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.test_shop_booking(text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
