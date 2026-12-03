-- Hosted Test only. Synthetic fixtures inside one transaction that is rolled
-- back. Run after 20261203090000_customer_payment_pause_hold.sql.
begin;
do $$
<<qa>>
declare member uuid:=gen_random_uuid(); live uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid();
 admin uuid:=gen_random_uuid(); admin_session uuid:=gen_random_uuid(); factor uuid:=gen_random_uuid();
 shop uuid; worker uuid; service uuid; base jsonb; quote jsonb; result jsonb; day integer:=2;
 short_pause uuid:=gen_random_uuid(); long_pause uuid:=gen_random_uuid(); in_flight uuid:=gen_random_uuid(); late_approval uuid:=gen_random_uuid();
 remaining interval; i integer; probe public.bookings; due_before timestamptz; stale uuid:=gen_random_uuid(); fresh uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
  (member,member||'@example.test',now(),'{"role":"customer"}'),(admin,admin||'@example.test',now(),'{"role":"agent"}');
 insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(factor,admin,'totp','verified',now(),now());
 insert into auth.sessions(id,user_id,aal,factor_id) values(live,member,'aal1',null),(admin_session,admin,'aal2',factor);
 insert into public.customers(id,name,email) values(customer,'Pause hold QA',member||'@example.test');
 insert into private.customer_accounts(user_id,customer_id) values(member,customer);
 select f.shop_id,b.id,s.id into strict shop,worker,service from myfatoorah_test.booking_shops f
  join public.barbers b on b.branch_id=f.shop_id join public.services s on s.branch_id=f.shop_id and s.id=any(b.service_ids)
  where f.enabled and b.status='active' and s.status='active' order by s.name limit 1;
 update public.barbers set auto_confirm_bookings=false where id=worker;
 assert (select paused_since is null from payments_test.customer_pause), 'starts unpaused';

 -- Six approved bookings awaiting payment, on separate days.
 foreach result in array array[to_jsonb(short_pause),to_jsonb(long_pause),to_jsonb(in_flight),to_jsonb(late_approval),to_jsonb(stale),to_jsonb(fresh)] loop
  base:=jsonb_build_object('branch_id',shop,'barber_id',worker,'service_ids',jsonb_build_array(service),
   'date',((now() at time zone 'Asia/Kuwait')::date+day)::text);
  quote:=public.myfatoorah_test_booking('slots',null,base);
  base:=base||jsonb_build_object('id',result#>>'{}','time',quote->'slots'->>0,'expected_price',quote->>'price',
   'expected_duration',quote->>'duration','booking_policy',quote->'booking_policy','name','Pause hold QA',
   'email',member||'@example.test','account_user_id',member,'session_id',live,'country_code','+965','language','en');
  perform public.myfatoorah_test_booking('request-approval',(result#>>'{}')::uuid,jsonb_build_object('booking',base));
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id',admin_session,'aal','aal2','role','authenticated')::text,true);
  perform public.confirm_pending_booking((result#>>'{}')::uuid);
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  assert (select status='pending' and online_payment_state='awaiting_payment' from public.bookings where id=(result#>>'{}')::uuid);
  day:=day+1;
 end loop;

 -- 0. Pure rules: the resumed pay-by is capped one minute before the
 --    appointment; a wait begins at the pause start or the approval.
 assert payments_test.resumed_due(now()+interval '10 minutes',now()-interval '20 minutes',now()+interval '15 minutes',now())=now()+interval '15 minutes', 'resume capped at cutoff';
 assert payments_test.resumed_due(now()-interval '5 minutes',now()-interval '20 minutes',now()+interval '1 day',now())=now()+interval '15 minutes', 'time left restored';
 assert payments_test.pause_wait_start(now()+interval '26 minutes',now()-interval '20 minutes')=now()-interval '4 minutes', 'approval during pause';
 select * into strict probe from public.bookings where id=short_pause;
 probe.date:=(clock_timestamp() at time zone 'Asia/Kuwait')::date;
 probe.time:=((clock_timestamp()+interval '30 seconds') at time zone 'Asia/Kuwait')::time;
 assert payments_test.awaiting_release_due(probe,clock_timestamp()-interval '5 minutes'), 'cutoff releases during a pause';

 -- 1. Short pause: a booking whose pay-by passes during the pause is held,
 --    then gets the time it had left when the pause began.
 perform set_config('barber.b_wallet_operation',short_pause::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '5 minutes' where id=short_pause;
 perform set_config('barber.b_wallet_operation','',true);
 result:=public.payments_test_sync_customer_pause(true);
 assert result->>'paused'='true';
 -- Pretend the pause began 20 minutes ago, when 15 minutes were left.
 update payments_test.customer_pause set paused_since=clock_timestamp()-interval '20 minutes';
 -- A repeated pause record keeps the first start.
 result:=public.payments_test_sync_customer_pause(true);
 assert (result->>'pausedSince')::timestamptz < clock_timestamp()-interval '19 minutes', 'first pause start kept';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='pending' and online_payment_state='awaiting_payment' from public.bookings where id=short_pause), 'held during a short pause';
 -- 2. In-flight checkout: not released before reconciliation, even unpaused.
 insert into payments_test.booking_attempts(id,capability_hash,account_checkout,shop_id,barber_id,appointment,hold_until,total_fils,rate_id,agreement_id,state,approved_booking,provider)
  select in_flight,extensions.digest(gen_random_uuid()::text,'sha256'),true,shop,worker,tsrange(now()::timestamp,now()::timestamp+interval '30 minutes'),
   clock_timestamp()-interval '2 minutes',1000,r.id,g.id,'pending',true,'myfatoorah'
  from private.settlement_rates r, private.settlement_agreements g where r.shop_id=shop and g.shop_id=shop limit 1;
 assert found, 'in-flight attempt fixture';
 perform set_config('barber.b_wallet_operation',in_flight::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '1 minute' where id=in_flight;
 perform set_config('barber.b_wallet_operation','',true);
 -- 3. Approved during the pause (window began 4 minutes ago).
 perform set_config('barber.b_wallet_operation',late_approval::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()+interval '26 minutes' where id=late_approval;
 perform set_config('barber.b_wallet_operation','',true);

 result:=public.payments_test_sync_customer_pause(false);
 assert result->>'paused'='false' and (result->>'resumed')::int>=3 and result->>'skipped'='0', result::text;
 select online_payment_due_at-clock_timestamp() into remaining from public.bookings where id=short_pause;
 assert remaining between interval '14 minutes' and interval '16 minutes', 'short pause keeps the 15 minutes left: '||remaining;
 select online_payment_due_at-clock_timestamp() into remaining from public.bookings where id=late_approval;
 assert remaining between interval '29 minutes' and interval '31 minutes', 'late approval keeps its own 30 minutes: '||remaining;

 perform set_config('barber.b_wallet_operation',in_flight::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '1 minute' where id=in_flight;
 perform set_config('barber.b_wallet_operation','',true);
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='pending' from public.bookings where id=in_flight), 'in-flight checkout holds its slot';
 update payments_test.booking_attempts set hold_until=clock_timestamp()-interval '11 minutes' where id=in_flight;
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='cancelled' and online_payment_state='expired' from public.bookings where id=in_flight), 'released after the reconcile grace';

 -- 4. Past the 60-minute maximum: ending the pause does not extend the
 --    booking, and it is released.
 perform set_config('barber.b_wallet_operation',long_pause::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '35 minutes' where id=long_pause;
 perform set_config('barber.b_wallet_operation','',true);
 select online_payment_due_at into due_before from public.bookings where id=long_pause;
 perform public.payments_test_sync_customer_pause(true);
 update payments_test.customer_pause set paused_since=clock_timestamp()-interval '61 minutes';
 perform public.payments_test_sync_customer_pause(false);
 assert (select online_payment_due_at=due_before from public.bookings where id=long_pause), 'not extended past the maximum hold';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='cancelled' and online_payment_state='expired' from public.bookings where id=long_pause), 'long pause releases';

 -- 5. A pause left on by mistake: the maximum counts from each booking's own
 --    approval, so a fresh approval is held, an old one is released.
 perform public.payments_test_sync_customer_pause(true);
 update payments_test.customer_pause set paused_since=clock_timestamp()-interval '3 hours';
 perform set_config('barber.b_wallet_operation',fresh::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '1 minute' where id=fresh;
 perform set_config('barber.b_wallet_operation',stale::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '31 minutes' where id=stale;
 perform set_config('barber.b_wallet_operation','',true);
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='pending' from public.bookings where id=fresh), 'fresh approval held under a stale pause';
 assert (select status='cancelled' and online_payment_state='expired' from public.bookings where id=stale), 'stale pause still releases after 60 minutes';
 perform public.payments_test_sync_customer_pause(false);

 -- 6. Ending a pause never brings back a released slot.
 assert (select count(*)=0 from public.bookings where id in (long_pause,in_flight,stale) and status<>'cancelled'), 'no resurrection';

 -- 7. Idempotent and service-role only.
 result:=public.payments_test_sync_customer_pause(false);
 assert result->>'paused'='false' and result->>'resumed'='0';
 assert not has_function_privilege('authenticated','public.payments_test_sync_customer_pause(boolean)','execute');
 assert not has_function_privilege('anon','public.payments_test_sync_customer_pause(boolean)','execute');
 assert has_function_privilege('service_role','public.payments_test_sync_customer_pause(boolean)','execute');
 assert not has_table_privilege('authenticated','payments_test.customer_pause','select');
 assert not has_function_privilege('authenticated','payments_test.sync_customer_pause(boolean)','execute');
end qa $$;
rollback;
