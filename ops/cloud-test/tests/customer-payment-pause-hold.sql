-- Hosted Test only. Synthetic fixtures inside one transaction that is rolled
-- back. Run after 20261203090000_customer_payment_pause_hold.sql.
begin;
do $qa$
<<qa>>
declare member uuid:=gen_random_uuid(); live uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid();
 admin uuid:=gen_random_uuid(); admin_session uuid:=gen_random_uuid(); factor uuid:=gen_random_uuid();
 shop uuid; worker uuid; service uuid; base jsonb; quote jsonb; result jsonb; day integer:=2;
 short_pause uuid:=gen_random_uuid(); long_pause uuid:=gen_random_uuid(); in_flight uuid:=gen_random_uuid(); late_approval uuid:=gen_random_uuid();
 remaining interval; i integer; probe public.bookings; due_before timestamptz; stale uuid:=gen_random_uuid(); fresh uuid:=gen_random_uuid();
 late_paid uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid(); manager_factor uuid:=gen_random_uuid(); manager_session uuid:=gen_random_uuid(); closed uuid:=gen_random_uuid(); at_cutoff uuid:=gen_random_uuid(); stuck uuid:=gen_random_uuid(); view jsonb; unanswered uuid:=gen_random_uuid();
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

 -- Eleven approved bookings awaiting payment, on separate days.
 foreach result in array array[to_jsonb(short_pause),to_jsonb(long_pause),to_jsonb(in_flight),to_jsonb(late_approval),to_jsonb(stale),to_jsonb(fresh),to_jsonb(late_paid),to_jsonb(closed),to_jsonb(at_cutoff),to_jsonb(stuck),to_jsonb(unanswered)] loop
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


 -- 0. Reference rules (resumed_due is the formula the queue implements as
 --    resume time + time left): capped one minute before the appointment; a
 --    wait begins at the pause start or the approval.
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
 result:=public.payments_test_sync_customer_pause(true);
 assert (result->>'pausedSince')::timestamptz < clock_timestamp()-interval '19 minutes', 'first pause start kept';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='pending' and online_payment_state='awaiting_payment' from public.bookings where id=short_pause), 'held during a short pause';
 -- Approved during the pause (window began 4 minutes ago).
 perform set_config('barber.b_wallet_operation',late_approval::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()+interval '26 minutes' where id=late_approval;
 perform set_config('barber.b_wallet_operation','',true);
 result:=public.payments_test_sync_customer_pause(false);
 assert result->>'paused'='false' and (result->>'restored')::int>=2 and result->>'failed'='0' and result->>'outstanding'='0', result::text;
 select online_payment_due_at-clock_timestamp() into remaining from public.bookings where id=short_pause;
 assert remaining between interval '14 minutes' and interval '16 minutes', 'short pause keeps the 15 minutes left: '||remaining;
 select online_payment_due_at-clock_timestamp() into remaining from public.bookings where id=late_approval;
 assert remaining between interval '29 minutes' and interval '31 minutes', 'late approval keeps its own 30 minutes: '||remaining;

 -- 2. Money first. Attempts with an invoice: pending (delayed sweep or
 --    inconclusive reply) and locally expired by the sweep.
 insert into payments_test.booking_attempts(id,capability_hash,account_checkout,shop_id,barber_id,appointment,hold_until,total_fils,rate_id,agreement_id,state,approved_booking,provider,session_id,next_check)
  select x.id,extensions.digest(gen_random_uuid()::text,'sha256'),true,shop,worker,tsrange(bk.date+bk.time,bk.date+bk.time+make_interval(mins=>bk.duration),'[)'),
   clock_timestamp()-interval '40 minutes',(bk.price*1000)::bigint,r.id,g.id,x.state,true,'myfatoorah',(1000000+x.n)::text,clock_timestamp()+interval '1 hour'
  from (values(in_flight,'pending',1),(late_paid,'expired',2),(closed,'expired',3)) x(id,state,n)
  join public.bookings bk on bk.id=x.id
  cross join lateral (select * from private.settlement_rates where shop_id=shop or shop_id is null order by shop_id nulls last,created_at desc limit 1) r
  cross join lateral (select * from private.settlement_agreements where shop_id=shop order by created_at desc limit 1) g;
 assert (select count(*)=3 from payments_test.booking_attempts where id in (in_flight,late_paid,closed)), 'attempt fixtures';
 perform set_config('barber.b_wallet_operation',in_flight::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '35 minutes' where id=in_flight;
 perform set_config('barber.b_wallet_operation',late_paid::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '35 minutes' where id=late_paid;
 perform set_config('barber.b_wallet_operation',closed::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '35 minutes' where id=closed;
 perform set_config('barber.b_wallet_operation','',true);
 -- Unpaused, hold and pay-by long past: the timer never releases them.
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select count(*)=3 from public.bookings where id in (in_flight,late_paid,closed) and status='pending' and online_payment_state='awaiting_payment'), 'possibly paid slots are held';
 -- Also through a long pause.
 perform public.payments_test_sync_customer_pause(true);
 update payments_test.customer_pause set paused_since=clock_timestamp()-interval '2 hours';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select count(*)=3 from public.bookings where id in (in_flight,late_paid,closed) and status='pending'), 'held through a long pause';
 perform public.payments_test_sync_customer_pause(false);
 -- A late verified payment on a locally expired attempt confirms the held booking.
 result:=payments_test.booking_with_wallet('capture',late_paid,jsonb_build_object('sessionId','1000002','totalFils',
   (select total_fils from payments_test.booking_attempts where id=late_paid),'currency','KWD','trackId','myfatoorah:'||(floor(random()*1e12))::bigint,'providerOrderId','1000002'));
 assert (select state='paid' from payments_test.booking_attempts where id=late_paid), 'late capture recorded paid';
 assert (select status='confirmed' and online_payment_state='paid' from public.bookings where id=late_paid), 'late capture confirms the held booking';
 -- MyFatoorah reports the invoice closed: only then is the slot released.
 perform payments_test.booking_with_wallet('failed',closed,'{}');
 assert (select status='cancelled' and online_payment_state='expired' from public.bookings where id=closed), 'provider-closed invoice releases';
 -- At the appointment cutoff with no answer: released and listed for review.
 -- The booking moves to about 30 seconds from now first (the booking hold
 -- guard refuses moving a booking that has an open attempt), then gets its
 -- pending attempt for that new appointment.
 begin
  perform set_config('barber.b_wallet_operation',at_cutoff::text,true);
  update public.bookings set date=((clock_timestamp()+interval '30 seconds') at time zone 'Asia/Kuwait')::date,
    time=((clock_timestamp()+interval '30 seconds') at time zone 'Asia/Kuwait')::time(0) where id=at_cutoff;
  assert found, 'cutoff fixture moved';
  perform set_config('barber.b_wallet_operation','',true);
 end;
 insert into payments_test.booking_attempts(id,capability_hash,account_checkout,shop_id,barber_id,appointment,hold_until,total_fils,rate_id,agreement_id,state,approved_booking,provider,session_id,next_check)
  select at_cutoff,extensions.digest(gen_random_uuid()::text,'sha256'),true,shop,worker,tsrange(bk.date+bk.time,bk.date+bk.time+make_interval(mins=>bk.duration),'[)'),
   clock_timestamp()+interval '5 minutes',(bk.price*1000)::bigint,r.id,g.id,'pending',true,'myfatoorah','1000004',clock_timestamp()+interval '1 hour'
  from public.bookings bk
  cross join lateral (select * from private.settlement_rates where shop_id=shop or shop_id is null order by shop_id nulls last,created_at desc limit 1) r
  cross join lateral (select * from private.settlement_agreements where shop_id=shop order by created_at desc limit 1) g
  where bk.id=at_cutoff;
 assert payments_test.payment_unresolved(at_cutoff), 'cutoff booking has an undecided payment';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='cancelled' from public.bookings where id=at_cutoff), 'released at the cutoff';
 assert (select attempt_state='pending' from payments_test.payment_release_review where booking_id=at_cutoff), 'cutoff release listed for review';
 -- A payment arriving after that never confirms the released booking.
 perform payments_test.booking_with_wallet('capture',at_cutoff,jsonb_build_object('sessionId','1000004','totalFils',
   (select total_fils from payments_test.booking_attempts where id=at_cutoff),'currency','KWD','trackId','myfatoorah:'||(floor(random()*1e12))::bigint,'providerOrderId','1000004'));
 assert (select state='review' from payments_test.booking_attempts where id=at_cutoff), 'late payment after release goes to review';
 assert (select status='cancelled' from public.bookings where id=at_cutoff), 'released booking stays released';
 assert (select status='pending' from public.bookings where id=in_flight), 'unanswered checkout still held';
 -- The customer's view: held while the provider check runs.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'session_id',live,'aal','aal1','role','authenticated')::text,true);
 view:=public.b_wallet_booking('view',in_flight,'{}');
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 assert view->>'state'='awaiting_payment' and view->>'held'='true' and view->>'checkingPayment'='true' and view->>'paymentsPaused'='false', view::text;
 -- Which attempt states count as possibly paid.
 update payments_test.booking_attempts set state='creating',session_id=null,hold_until=clock_timestamp()-interval '1 minute' where id=closed;
 assert not payments_test.payment_uncertain(closed), 'creating past its hold never gave out a link';
 update payments_test.booking_attempts set state='expired' where id=closed;
 assert not payments_test.payment_uncertain(closed), 'expired without an invoice';
 update payments_test.booking_attempts set state='creating',hold_until=clock_timestamp()+interval '5 minutes' where id=closed;
 assert payments_test.payment_uncertain(closed), 'checkout being created';
 update payments_test.booking_attempts set state='failed' where id=closed;
 assert not payments_test.payment_uncertain(closed), 'provider-closed';
 -- An invoice request sent but never answered stays evidence at any age: held
 -- for two hours after the hold, then released and listed; Admin can never free it.
 insert into payments_test.booking_attempts(id,capability_hash,account_checkout,shop_id,barber_id,appointment,hold_until,total_fils,rate_id,agreement_id,state,approved_booking,provider,next_check)
  select unanswered,extensions.digest(gen_random_uuid()::text,'sha256'),true,shop,worker,tsrange(bk.date+bk.time,bk.date+bk.time+make_interval(mins=>bk.duration),'[)'),
   clock_timestamp()-interval '119 minutes',(bk.price*1000)::bigint,r.id,g.id,'expired',true,'myfatoorah',clock_timestamp()+interval '1 hour'
  from public.bookings bk
  cross join lateral (select * from private.settlement_rates where shop_id=shop or shop_id is null order by shop_id nulls last,created_at desc limit 1) r
  cross join lateral (select * from private.settlement_agreements where shop_id=shop order by created_at desc limit 1) g
  where bk.id=unanswered;
 insert into myfatoorah_test.booking_invoices(attempt_id,create_claimed) values(unanswered,true);
 perform set_config('barber.b_wallet_operation',unanswered::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '119 minutes' where id=unanswered;
 perform set_config('barber.b_wallet_operation','',true);
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='pending' from public.bookings where id=unanswered), 'unanswered create held within two hours';
 update payments_test.booking_attempts set hold_until=clock_timestamp()-interval '121 minutes' where id=unanswered;
 assert payments_test.payment_uncertain(unanswered) and not payments_test.payment_unresolved(unanswered), 'still evidence after two hours';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id',admin_session,'aal','aal2','role','authenticated')::text,true);
 view:=public.payments_test_admin_holds('release',jsonb_build_object('bookingId',unanswered,'reason','Boundary check','requestId',gen_random_uuid()));
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 assert view->>'error'='WALLET_PAYMENT_UNRESOLVED', 'Admin cannot free an unanswered create: '||view::text;
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='cancelled' and online_payment_state='expired' from public.bookings where id=unanswered), 'unanswered create released after two hours';
 assert (select attempt_state='expired' from payments_test.payment_release_review where booking_id=unanswered), 'unanswered create listed for review';
 -- MyFatoorah silent for two hours after the hold: released and listed.
 update payments_test.booking_attempts set hold_until=clock_timestamp()-interval '121 minutes' where id=in_flight;
 assert payments_test.payment_uncertain(in_flight) and not payments_test.payment_unresolved(in_flight), 'out of the provider window';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='cancelled' from public.bookings where id=in_flight), 'released after two silent hours';
 assert (select attempt_state='pending' from payments_test.payment_release_review where booking_id=in_flight), 'silent release listed for review';

 -- 3. Past the 60-minute maximum: ending the pause does not extend the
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

 -- 4. A pause left on by mistake: the maximum counts from each booking's own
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

 -- 5. Ending the pause is recoverable: a booking that cannot be updated stays
 --    queued and held, and a retry restores it without extending others twice.
 update payments_test.customer_pause set paused_since=clock_timestamp()-interval '10 minutes';
 perform set_config('barber.b_wallet_operation',stuck::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '2 minutes' where id=stuck;
 perform set_config('barber.b_wallet_operation','',true);
 execute format($f$create function pg_temp.qa_refuse() returns trigger language plpgsql as $b$ begin
   if new.id=%L and new.online_payment_due_at is distinct from old.online_payment_due_at then raise exception 'QA_REFUSED'; end if;
   return new; end $b$ $f$, stuck);
 create trigger qa_refuse before update on public.bookings for each row execute function pg_temp.qa_refuse();
 result:=public.payments_test_sync_customer_pause(false);
 assert result->>'failed'='1' and result->>'outstanding'='1' and result->>'paused'='false', result::text;
 select online_payment_due_at into due_before from public.bookings where id=fresh;
 assert due_before > clock_timestamp(), 'fresh booking restored';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='pending' from public.bookings where id=stuck), 'queued booking stays held';
 assert (select q.remaining between interval '7 minutes 50 seconds' and interval '8 minutes 10 seconds' from payments_test.pause_resume_queue q where q.booking_id=stuck), 'queued with 8 minutes left';
 -- Back-to-back: pause 1 ended 16 minutes ago with the booking still queued
 -- (8 minutes left), pause 2 began a minute later and lasted 15 minutes. At
 -- pause 2's start the booking had 7 minutes left; that is what it gets.
 update payments_test.pause_resume_queue set resumed_at=clock_timestamp()-interval '16 minutes' where booking_id=stuck;
 result:=public.payments_test_sync_customer_pause(true);
 assert result->>'paused'='true' and result->>'failed'='1' and result->>'outstanding'='1', result::text;
 update payments_test.customer_pause set paused_since=clock_timestamp()-interval '15 minutes';
 for i in 1..30 loop perform private.b_wallet_expire_approvals(); end loop;
 assert (select status='pending' from public.bookings where id=stuck), 'held through the second pause';
 result:=public.payments_test_sync_customer_pause(false);
 assert result->>'failed'='1' and result->>'outstanding'='1', result::text;
 assert (select q.remaining between interval '6 minutes 50 seconds' and interval '7 minutes 10 seconds' from payments_test.pause_resume_queue q where q.booking_id=stuck), 'carried over 7 minutes';
 drop trigger qa_refuse on public.bookings;
 result:=public.payments_test_sync_customer_pause(false);
 assert (result->>'restored')::int>=1 and result->>'failed'='0' and result->>'outstanding'='0', result::text;
 select online_payment_due_at-clock_timestamp() into remaining from public.bookings where id=stuck;
 assert remaining between interval '6 minutes' and interval '8 minutes', 'retry restores the 7 minutes left: '||remaining;
 -- fresh was restored once after pause 1 and then waited through the real
 -- 15-minute pause 2: exactly 15 more minutes, not a second pause-1 credit.
 assert (select online_payment_due_at between due_before+interval '14 minutes 50 seconds' and due_before+interval '15 minutes 10 seconds' from public.bookings where id=fresh), 'not extended twice';

 -- 6. Stale start reports: a copy that booted before the end is ignored; a
 --    copy that booted well after it, or the operator, starts a pause.
 result:=public.payments_test_sync_customer_pause(true,clock_timestamp()-interval '1 hour');
 assert result->>'ignored'='true' and result->>'paused'='false', result::text;
 -- A fast clock cannot pass the rule.
 result:=public.payments_test_sync_customer_pause(true,clock_timestamp()+interval '6 minutes');
 assert result->>'ignored'='true', result::text;
 update payments_test.customer_pause set resumed_at=clock_timestamp()-interval '10 minutes';
 result:=public.payments_test_sync_customer_pause(true,clock_timestamp()-interval '1 minute');
 assert result->>'ignored'='false' and result->>'paused'='true', result::text;
 perform public.payments_test_sync_customer_pause(false);
 begin
  perform public.payments_test_sync_customer_pause(false,clock_timestamp());
  assert false, 'a Function copy cannot end a pause';
 exception when raise_exception then
  assert sqlerrm='INVALID_REQUEST', sqlerrm;
 end;

 -- 7. The customer's view: past pay-by and not held reads as not held; held
 --    and paused while a pause runs.
 perform set_config('barber.b_wallet_operation',fresh::text,true);
 update public.bookings set online_payment_due_at=clock_timestamp()-interval '1 minute' where id=fresh;
 perform set_config('barber.b_wallet_operation','',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'session_id',live,'aal','aal1','role','authenticated')::text,true);
 view:=public.b_wallet_booking('view',fresh,'{}');
 assert view->>'held'='false' and view->>'paymentsPaused'='false', view::text;
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 perform public.payments_test_sync_customer_pause(true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'session_id',live,'aal','aal1','role','authenticated')::text,true);
 view:=public.b_wallet_booking('view',fresh,'{}');
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 assert view->>'state'='awaiting_payment' and view->>'held'='true' and view->>'checkingPayment'='false' and view->>'paymentsPaused'='true', view::text;
 perform public.payments_test_sync_customer_pause(false);

 -- 7b. Admin frees a slot early: never while a payment may be coming through,
 --     once per request id, with a reason, and recorded.
 insert into payments_test.booking_attempts(id,capability_hash,account_checkout,shop_id,barber_id,appointment,hold_until,total_fils,rate_id,agreement_id,state,approved_booking,provider,session_id,next_check)
  select fresh,extensions.digest(gen_random_uuid()::text,'sha256'),true,shop,worker,tsrange(bk.date+bk.time,bk.date+bk.time+make_interval(mins=>bk.duration),'[)'),
   clock_timestamp()+interval '5 minutes',(bk.price*1000)::bigint,r.id,g.id,'pending',true,'myfatoorah','1000009',clock_timestamp()+interval '1 hour'
  from public.bookings bk
  cross join lateral (select * from private.settlement_rates where shop_id=shop or shop_id is null order by shop_id nulls last,created_at desc limit 1) r
  cross join lateral (select * from private.settlement_agreements where shop_id=shop order by created_at desc limit 1) g
  where bk.id=fresh;
 assert (select status='pending' and online_payment_state='awaiting_payment' from public.bookings where id=fresh), '7b starts with fresh awaiting payment';
 -- Only Admin and Super Admin with an MFA session.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id',admin_session,'aal','aal1','role','authenticated')::text,true);
 begin
  perform public.payments_test_admin_holds('list','{}');
  assert false, 'aal1 admin listed holds';
 exception when insufficient_privilege then null;
 end;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values(manager,manager||'@example.test',now(),'{"role":"manager"}');
 insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(manager_factor,manager,'totp','verified',now(),now());
 insert into auth.sessions(id,user_id,aal,factor_id) values(manager_session,manager,'aal2',manager_factor);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'session_id',manager_session,'aal','aal2','role','authenticated')::text,true);
 begin
  perform public.payments_test_admin_holds('list','{}');
  assert false, 'manager listed holds';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id',admin_session,'aal','aal2','role','authenticated')::text,true);
 view:=public.payments_test_admin_holds('list','{}');
 assert exists(select 1 from jsonb_array_elements(view->'bookings') x where x->>'id'=fresh::text and x->>'checkingPayment'='true'), view::text;
 view:=public.payments_test_admin_holds('release',jsonb_build_object('bookingId',fresh,'reason','Customer asked','requestId',gen_random_uuid()));
 assert view->>'released'='false' and view->>'error'='WALLET_PAYMENT_UNRESOLVED', view::text;
 assert (select status='pending' from public.bookings where id=fresh), 'not released with a payment in flight';
 assert exists(select 1 from payments_test.hold_release_refusals where booking_id=fresh and actor_id=admin and code='WALLET_PAYMENT_UNRESOLVED'), 'refusal recorded';
 -- An invoice request sent but never answered also counts as possibly paid.
 update payments_test.booking_attempts set state='creating',session_id=null,hold_until=clock_timestamp()-interval '1 minute' where id=fresh;
 insert into myfatoorah_test.booking_invoices(attempt_id,create_claimed) values(fresh,true)
  on conflict (attempt_id) do update set create_claimed=true,invoice_id=null;
 assert payments_test.payment_uncertain(fresh), 'unanswered invoice request';
 update myfatoorah_test.booking_invoices set create_claimed=false where attempt_id=fresh;
 begin
  perform public.payments_test_admin_holds('release',jsonb_build_object('bookingId',fresh,'reason','x','requestId',gen_random_uuid()));
  assert false, 'no reason accepted';
 exception when raise_exception then assert sqlerrm='WALLET_REASON_REQUIRED', sqlerrm;
 end;
 update payments_test.booking_attempts set state='failed' where id=fresh;
 result:=jsonb_build_object('id',gen_random_uuid());
 view:=public.payments_test_admin_holds('release',jsonb_build_object('bookingId',fresh,'reason','Customer asked','requestId',result->>'id'));
 assert view->>'released'='true', view::text;
 assert (select status='cancelled' and online_payment_state='expired' from public.bookings where id=fresh), 'admin release cancels';
 assert (select actor_id=admin and reason='Customer asked' from payments_test.hold_release_audit where request_id=(result->>'id')::uuid), 'admin release recorded';
 assert (select staff_cancellation->>'reason'='Customer asked' and staff_cancellation->>'actor'='admin'
   and staff_cancellation->>'user_id'=admin::text and modified_by_user_id=admin from public.bookings where id=fresh), 'staff cancellation matches the audit';
 view:=public.payments_test_admin_holds('release',jsonb_build_object('bookingId',fresh,'reason','Customer asked','requestId',result->>'id'));
 assert view->>'released'='true' and (select count(*)=1 from payments_test.hold_release_audit where booking_id=fresh), 'retry is idempotent';
 begin
  perform public.payments_test_admin_holds('release',jsonb_build_object('bookingId',fresh,'reason','Changed reason','requestId',result->>'id'));
  assert false, 'changed retry accepted';
 exception when raise_exception then assert sqlerrm='WALLET_RETRY_CHANGED', sqlerrm;
 end;
 view:=public.payments_test_admin_holds('release',jsonb_build_object('bookingId',fresh,'reason','Again','requestId',gen_random_uuid()));
 assert view->>'released'='false' and view->>'error'='WALLET_PAYMENT_WINDOW_CLOSED', view::text;
 assert (select attempt_state='failed' and paused=false and pay_by is not null from payments_test.hold_release_audit where booking_id=fresh), 'audit has payment state, pay-by and pause';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'session_id',live,'aal','aal1','role','authenticated')::text,true);
 begin
  perform public.payments_test_admin_holds('list','{}');
  assert false, 'customer listed holds';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 assert has_function_privilege('authenticated','public.payments_test_admin_holds(text,jsonb)','execute');
 assert not has_function_privilege('anon','public.payments_test_admin_holds(text,jsonb)','execute');
 assert not has_table_privilege('authenticated','payments_test.hold_release_audit','select');
 assert not has_table_privilege('authenticated','payments_test.hold_release_refusals','select');

 -- 8. Ending a pause never brings back a released slot.
 assert (select count(*)=0 from public.bookings where id in (long_pause,stale,closed,at_cutoff,in_flight,fresh) and status<>'cancelled'), 'no resurrection';

 -- 9. Idempotent and service-role only.
 result:=public.payments_test_sync_customer_pause(false);
 assert result->>'paused'='false' and result->>'restored'='0' and result->>'outstanding'='0', result::text;
 assert not has_function_privilege('authenticated','public.payments_test_sync_customer_pause(boolean,timestamptz)','execute');
 assert not has_function_privilege('anon','public.payments_test_sync_customer_pause(boolean,timestamptz)','execute');
 assert has_function_privilege('service_role','public.payments_test_sync_customer_pause(boolean,timestamptz)','execute');
 assert not has_table_privilege('authenticated','payments_test.customer_pause','select');
 assert not has_table_privilege('authenticated','payments_test.payment_release_review','select');
 assert not has_function_privilege('authenticated','payments_test.sync_customer_pause(boolean,timestamptz)','execute');
end qa $qa$;
rollback;
