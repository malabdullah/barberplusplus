-- Hosted Test only. B-Wallet with MyFatoorah bookings (migration
-- 20261202160000). Synthetic provider facts; the transaction rolls back.
begin;
create temp table mf_wallet_checks(label text);
create function pg_temp.check(value boolean,label text) returns void language plpgsql as $$
begin
 if value is distinct from true then raise exception 'MyFatoorah wallet: %',label; end if;
 insert into mf_wallet_checks values(label);
end $$;
do $test$
declare manager uuid:=gen_random_uuid();manager_session uuid:=gen_random_uuid();owner_claims text;
 customer_user uuid:=gen_random_uuid();customer_session uuid:=gen_random_uuid();customer uuid:=gen_random_uuid();
 shop uuid:=gen_random_uuid();worker uuid:=gen_random_uuid();service uuid:=gen_random_uuid();
 bid uuid;area bigint;governorate bigint;hours jsonb;wallet uuid;auth_scope jsonb;basket jsonb;quoted jsonb;attempt jsonb;
 booking uuid;cap uuid;amount bigint;tender bigint;scenario text;chosen_date date;selected_slot text;elapsed integer;
 before_refund bigint;invoice text;pid text;
begin
 perform set_config('request.jwt.claims','{}',true);
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
  (manager,manager||'@example.test',now(),'{"role":"manager"}'),
  (customer_user,customer_user||'@example.test',now(),'{"role":"customer"}');
 insert into auth.sessions(id,user_id,aal) values(manager_session,manager,'aal1'),(customer_session,customer_user,'aal1');
 owner_claims:=jsonb_build_object('sub',manager,'session_id',manager_session,'role','authenticated','aal','aal1')::text;
 insert into public.customers(id,name,email) values(customer,'MyFatoorah wallet QA',customer_user||'@example.test');
 insert into private.customer_accounts(user_id,customer_id) values(customer_user,customer);
 select id,governorate_id into area,governorate from public.areas order by id limit 1;
 select jsonb_object_agg(d,jsonb_build_object('open','09:00','close','21:00')) into hours
  from unnest(array['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])d;
 insert into public.branches(id,manager_id,name,status,publication_state,governorate_id,area_id,working_hours)
  values(shop,manager,'MyFatoorah Wallet QA','active','draft',governorate,area,hours);
 select business_id into bid from private.billing_shops where branch_id=shop;
 update private.billing_subscriptions set trial_started_at=now(),trial_ends_at=now()+interval '14 days' where business_id=bid;
 insert into public.services(id,branch_id,name,duration,price) values(service,shop,'Wallet haircut',30,5);
 insert into public.barbers(id,branch_id,name,status,management_mode,service_ids,availability,availability_approved_at)
  values(worker,shop,'Wallet managed barber','inactive','managed',array[service],
   (select jsonb_object_agg(d,jsonb_build_object('enabled',true,'start','09:00','end','21:00'))
    from unnest(array['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])d),now());
 update public.barbers set status='active' where id=worker;
 perform set_config('request.jwt.claims',owner_claims,true);
 perform public.manage_shop_publication(shop,'publish','draft');
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 insert into upayments_test.booking_fixture values(shop,true);
 insert into myfatoorah_test.booking_shops values(shop,true);
 insert into upayments_test.shop_payment_methods values(shop,'both');
 insert into private.settlement_rates(shop_id,rate_bps,created_by,reason) values(shop,500,manager,'Rollback-only MyFatoorah wallet');
 insert into private.settlement_agreements(shop_id,fee_bearer,created_by,reason) values(shop,'platform',manager,'Rollback-only MyFatoorah wallet');
 update private.b_wallet_settings set enabled=true,accept_new_payments=true;
 auth_scope:=jsonb_build_object('account_user_id',customer_user,'session_id',customer_session);
 wallet:=private.b_wallet_lock(customer);
 perform private.b_wallet_credit(wallet,'goodwill',50000,gen_random_uuid(),now(),now()+interval '6 months');

 perform pg_temp.check((select column_default like '%myfatoorah%' from information_schema.columns
  where table_schema='private' and table_name='b_wallet_topups' and column_name='provider'),'new top-ups default to MyFatoorah');

 foreach scenario in array array['wallet-only','split','late-capture'] loop
  for elapsed in 2..8 loop
   chosen_date:=(now() at time zone 'Asia/Kuwait')::date+elapsed;
   basket:=auth_scope||jsonb_build_object('branch_id',shop,'barber_id',worker,'service_ids',jsonb_build_array(service),'date',chosen_date);
   quoted:=public.myfatoorah_test_booking('slots',null,basket);
   selected_slot:=quoted->'slots'->>0;
   exit when selected_slot is not null;
  end loop;
  perform pg_temp.check(selected_slot is not null and quoted->>'wallet_payment'='true' and quoted->>'payment_provider'='myfatoorah','wallet offered for '||scenario);
  booking:=gen_random_uuid();cap:=gen_random_uuid();
  amount:=round((quoted->>'price')::numeric*1000)::bigint;
  tender:=case when scenario='wallet-only' then amount else amount/2 end;
  basket:=basket||jsonb_build_object('id',booking,'time',selected_slot,'name','Wallet QA','country_code','+965',
   'email',customer_user||'@example.test','language','en','expected_price',quoted->>'price',
   'expected_duration',quoted->>'duration','booking_policy',quoted->'booking_policy');
  attempt:=public.myfatoorah_test_booking('start',booking,jsonb_build_object('booking',basket,'capability',cap,'wallet_fils',tender));
  perform pg_temp.check(attempt->>'provider'='myfatoorah' and attempt->>'state'='creating'
   and (select provider='myfatoorah' and wallet_fils=tender and wallet_id=wallet from upayments_test.booking_attempts where id=booking),'MyFatoorah attempt keeps the wallet part for '||scenario);
  attempt:=public.myfatoorah_test_booking('inquire',booking,'{}');
  perform pg_temp.check((attempt->>'externalFils')::bigint=amount-tender,'card part only for '||scenario);
  if scenario='wallet-only' then
   attempt:=public.myfatoorah_test_booking('wallet-capture',booking,'{}');
   perform pg_temp.check(not exists(select 1 from myfatoorah_test.booking_invoices where attempt_id=booking and create_claimed),'no MyFatoorah invoice for a wallet-only booking');
  else
   perform pg_temp.check(public.myfatoorah_test_booking('claim-create',booking)='true'::jsonb,'invoice claimed for '||scenario);
   invoice:=(100000000+floor(random()*800000000))::bigint::text;pid:=(7000000000+floor(random()*999999999))::bigint::text;
   perform public.myfatoorah_test_booking('attach',booking,jsonb_build_object('sessionId',invoice,'checkoutUrl','https://demo.myfatoorah.com/KWT/ie/wallet'));
   if scenario='late-capture' then update upayments_test.booking_attempts set hold_until=now()-interval '1 minute' where id=booking; end if;
   begin
    perform public.myfatoorah_test_booking('capture',booking,jsonb_build_object('sessionId',invoice,'paymentId',pid,'externalIdentifier',booking,'currency','KWD','totalFils',amount));
    raise exception 'full amount accepted';
   exception when raise_exception then
    perform pg_temp.check(sqlerrm='UPAYMENTS_PROVIDER_MISMATCH','MyFatoorah must be paid only the card part for '||scenario);
   end;
   attempt:=public.myfatoorah_test_booking('capture',booking,jsonb_build_object('sessionId',invoice,'paymentId',pid,'externalIdentifier',booking,'currency','KWD','totalFils',amount-tender));
  end if;
  if scenario='late-capture' then
   perform pg_temp.check(attempt->>'state'='review' and not exists(select 1 from private.b_wallet_movements where reference=booking and kind='spend'),'late capture spends no wallet money');
   attempt:=public.myfatoorah_test_booking('inquire',booking,'{}');
   perform pg_temp.check((attempt->>'refundDue')::boolean and (attempt->>'externalFils')::bigint=amount-tender and attempt->>'paymentId'=pid,'late card part is due back through MyFatoorah');
   perform pg_temp.check(public.myfatoorah_test_booking('claim-refund',booking,'{}')='true'::jsonb,'late card part claims a MyFatoorah refund');
   continue;
  end if;
  perform pg_temp.check(attempt->>'state'='paid' and (select status='confirmed' and online_payment_state='paid' from public.bookings where id=booking),'confirmed after full payment for '||scenario);
  perform pg_temp.check((select count(*)=1 and sum(amount_fils)=-tender from private.b_wallet_movements where reference=booking and kind='spend'),'one wallet debit for '||scenario);
  perform pg_temp.check((select count(*)=1 and sum(amount_fils)=amount from private.settlement_receipts where booking_id=booking),'one gross shop receipt for '||scenario);
  perform public.b_wallet_cancel_service(jsonb_build_object('user_id',customer_user,'session_id',customer_session,
   'booking_id',booking,'destination','wallet','expected_date',chosen_date,'expected_time',selected_slot));
  before_refund:=(private.b_wallet_summary(wallet,now(),null)->>'balanceFils')::bigint;
  perform pg_temp.check(public.myfatoorah_test_booking('claim-refund',booking,'{}')='false'::jsonb,'wallet refund needs no MyFatoorah request for '||scenario);
  perform public.myfatoorah_test_booking('claim-refund',booking,'{}');
  perform pg_temp.check((private.b_wallet_summary(wallet,now(),null)->>'balanceFils')::bigint-before_refund=amount,'full refund credited to the wallet exactly once for '||scenario);
  perform pg_temp.check((select refund_state='refunded' from upayments_test.booking_attempts where id=booking),'refund final for '||scenario);
 end loop;
end
$test$;
set constraints all immediate;
select count(*) as assertions, array_agg(label order by label) as passed from mf_wallet_checks;
rollback;
