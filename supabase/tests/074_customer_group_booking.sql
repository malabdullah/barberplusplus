begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public,pg_catalog;
select no_plan();
select ok(not has_function_privilege('anon','public.customer_group_booking(text,jsonb)','EXECUTE'),'anonymous direct group booking denied');
select ok(not has_function_privilege('authenticated','public.customer_group_booking(text,jsonb)','EXECUTE'),'signed-in callers cannot forge gateway identity');
select ok(has_function_privilege('service_role','public.customer_group_booking(text,jsonb)','EXECUTE'),'gateway can book groups');
select ok(not has_function_privilege('service_role','private.apply_booking_group()','EXECUTE'),'group trigger is internal');
select ok(has_function_privilege('service_role','private.customer_group_shop_online_only(uuid)','EXECUTE')
  and not has_function_privilege('anon','private.customer_group_shop_online_only(uuid)','EXECUTE')
  and not has_function_privilege('authenticated','private.customer_group_shop_online_only(uuid)','EXECUTE'),'group payment check is gateway-only');
select is((select setting_value from public.admin_settings where setting_key='customer_group_booking_max_people'),'4'::jsonb,'default group size is four');
select throws_ok($$update public.admin_settings set setting_value='1'::jsonb where setting_key='customer_group_booking_max_people'$$,'23514',null,'group of one rejected as a limit');
select throws_ok($$update public.admin_settings set setting_value='11'::jsonb where setting_key='customer_group_booking_max_people'$$,'23514',null,'group above ten rejected as a limit');

insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
('a7340000-0000-4000-8000-000000000001','group-manager@example.test',now(),'{"role":"manager"}'),
('a7340000-0000-4000-8000-000000000002','group-customer@example.test',now(),'{"role":"customer"}');
insert into auth.sessions(id,user_id) values
('a7340000-0000-4000-8000-000000000011','a7340000-0000-4000-8000-000000000001'),
('a7340000-0000-4000-8000-000000000012','a7340000-0000-4000-8000-000000000002');
insert into public.branches(id,name,manager_id,city,governorate_id,area_id,image_url) values
('a7340000-0000-4000-8000-000000000101','Group QA Shop','a7340000-0000-4000-8000-000000000001','Group QA City',9001,9001,'/booking-demo/market-street.png');
insert into public.services(id,branch_id,name,duration,price) values
('a7340000-0000-4000-8000-000000000201','a7340000-0000-4000-8000-000000000101','Group QA Cut',30,3),
('a7340000-0000-4000-8000-000000000202','a7340000-0000-4000-8000-000000000101','Group QA Beard',15,2),
('a7340000-0000-4000-8000-000000000203','a7340000-0000-4000-8000-000000000101','Group QA Quick',20,1);
-- A managed barber profile makes the shop publishable without a barber login.
insert into public.barbers(id,branch_id,name,management_mode,invite_status,service_ids,availability) values
('a7340000-0000-4000-8000-000000000301','a7340000-0000-4000-8000-000000000101','Group QA Barber','managed','accepted',
 array['a7340000-0000-4000-8000-000000000201','a7340000-0000-4000-8000-000000000202','a7340000-0000-4000-8000-000000000203']::uuid[],
 '{"monday":{"enabled":true,"start":"09:00","end":"13:00"}}');
select set_config('request.jwt.claims','{"sub":"a7340000-0000-4000-8000-000000000001","role":"authenticated","session_id":"a7340000-0000-4000-8000-000000000011","app_metadata":{"role":"manager"}}',true);
select public.manage_shop_publication('a7340000-0000-4000-8000-000000000101','publish','draft');
select set_config('request.jwt.claims','{}',true);
select set_config('grp.day',(((current_timestamp at time zone 'Asia/Kuwait')::date)+(8-extract(isodow from current_timestamp at time zone 'Asia/Kuwait')::int))::text,true);
select set_config('grp.identity','{"user_id":"a7340000-0000-4000-8000-000000000002","session_id":"a7340000-0000-4000-8000-000000000012","name":"Group Customer"}',true);
select public.customer_account_api('email-ensure',current_setting('grp.identity')::jsonb);
select set_config('grp.customer',public.customer_account_api('profile',current_setting('grp.identity')::jsonb)->>'customerId',true);
update public.customers set phone='59978641',country_code='+965' where id=current_setting('grp.customer')::uuid;
select set_config('grp.base',jsonb_build_object('branch_id','a7340000-0000-4000-8000-000000000101','barber_id','a7340000-0000-4000-8000-000000000301',
  'date',current_setting('grp.day'),'name','Group Customer','country_code','+965','phone','59978641','notes','Bring the booster seat',
  'account_user_id','a7340000-0000-4000-8000-000000000002','session_id','a7340000-0000-4000-8000-000000000012','language','en')::text,true);
-- Me: cut + beard (45 min). Ali: cut (30 min).
select set_config('grp.people',jsonb_build_array(
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000501','person_name',null,'service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000201','a7340000-0000-4000-8000-000000000202'),'expected_price','5','expected_duration','45'),
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000502','person_name','  Ali  ','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000201'),'expected_price','3','expected_duration','30'))::text,true);

-- Slots: the whole visit (45 + 30 minutes) must fit back to back.
select set_config('grp.slots',public.customer_group_booking('slots',current_setting('grp.base')::jsonb||jsonb_build_object('people',current_setting('grp.people')::jsonb))::text,true);
select is((current_setting('grp.slots')::jsonb->>'duration')::integer,75,'visit length adds each person');
select is((current_setting('grp.slots')::jsonb->>'price')::numeric,8::numeric,'visit price adds each person');
select ok((current_setting('grp.slots')::jsonb->'slots') ? '09:00','opening start offered');
select ok((current_setting('grp.slots')::jsonb->'slots') ? '11:45','last start that fits before closing offered');
select ok(not (current_setting('grp.slots')::jsonb->'slots') ? '12:00','start that would run past closing withheld');

-- Guards before anything is written.
select throws_ok($$select public.customer_group_booking('book',(current_setting('grp.base')::jsonb-'account_user_id')||jsonb_build_object('time','09:00','people',current_setting('grp.people')::jsonb))$$,'P0001','AUTH_REQUIRED','guests cannot book a group');
select throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',jsonb_build_array(current_setting('grp.people')::jsonb->0)))$$,'P0001','INVALID_SELECTION','a group needs two people');
select throws_ok($$select public.customer_group_booking('slots',current_setting('grp.base')::jsonb||jsonb_build_object('people',
  current_setting('grp.people')::jsonb||current_setting('grp.people')::jsonb||jsonb_build_array(current_setting('grp.people')::jsonb->0)))$$,'P0001','GROUP_TOO_LARGE','five people exceed the default limit');
select throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',
  jsonb_set(current_setting('grp.people')::jsonb,'{1,person_name}','"<b>Ali</b>"')))$$,'P0001','INVALID_PERSON_NAME','markup in a name rejected');
select throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',
  jsonb_set(current_setting('grp.people')::jsonb,'{1,expected_duration}','"15"')))$$,'P0001','PRICE_CHANGED','changed duration refused');
select throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',
  jsonb_set(current_setting('grp.people')::jsonb,'{1,id}',to_jsonb(current_setting('grp.people')::jsonb->0->>'id'))))$$,'P0001','INVALID_REQUEST','one booking ID per person');
select is((select count(*)::integer from public.bookings where barber_id='a7340000-0000-4000-8000-000000000301'),0,'refused requests booked nobody');

-- The gateway calls as service_role; every helper must be reachable from it.
set local role service_role;
select is(jsonb_array_length(public.customer_group_booking('slots',current_setting('grp.base')::jsonb||jsonb_build_object('people',current_setting('grp.people')::jsonb))->'people'),2,'service_role can read group times');
reset role;

-- Booking: two ordinary bookings, back to back, linked by the first ID.
set local role service_role;
select set_config('grp.receipt',public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',current_setting('grp.people')::jsonb))::text,true);
reset role;
select is(current_setting('grp.receipt')::jsonb->>'group_id','a7340000-0000-4000-8000-000000000501','service_role books the group, named by the first booking');
select results_eq($$select id::text,to_char(time,'HH24:MI'),duration,price,group_id::text,person_name,notes from public.bookings where barber_id='a7340000-0000-4000-8000-000000000301' order by time$$,
  $$values('a7340000-0000-4000-8000-000000000501','09:00',45,5.000::numeric(12,3),'a7340000-0000-4000-8000-000000000501',null::text,'Bring the booster seat'),
          ('a7340000-0000-4000-8000-000000000502','09:45',30,3.000::numeric(12,3),'a7340000-0000-4000-8000-000000000501','Ali','Bring the booster seat')$$,
  'each person gets their own priced booking right after the previous one');
select is((select count(distinct customer_id)::integer from public.bookings where group_id='a7340000-0000-4000-8000-000000000501'),1,'both bookings belong to the booker');
select is(public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',current_setting('grp.people')::jsonb))->>'group_id',
  'a7340000-0000-4000-8000-000000000501','a retry returns the same group');
select is((select count(*)::integer from public.bookings where barber_id='a7340000-0000-4000-8000-000000000301'),2,'a retry books nobody new');

-- Another account replaying the same signed IDs gets nothing back.
select throws_ok($$select public.customer_group_booking('book',jsonb_set(current_setting('grp.base')::jsonb,'{account_user_id}','"a7340000-0000-4000-8000-000000000003"')
  ||jsonb_build_object('time','09:00','people',current_setting('grp.people')::jsonb))$$,'P0001','INVALID_REQUEST','another account cannot recover the group');

-- Shop payment method. Without the hosted Test payment overlay (as in
-- production) every shop is paid at the shop. A stand-in overlay, rolled back
-- with this file, reads the method from a transaction setting. Where the real
-- overlay is installed (hosted Test) the stand-in is not created and these
-- checks are skipped, so the real routine is never replaced.
select set_config('grp.overlay',(to_regprocedure('payments_test.shop_payment_method(uuid)') is not null)::text,true);
select ok(current_setting('grp.overlay')::boolean
  or not private.customer_group_shop_online_only('a7340000-0000-4000-8000-000000000101'),'without the Test payment overlay groups stay pay at the shop');
do $standin$ begin
  if not current_setting('grp.overlay')::boolean then
    create schema payments_test;
    create function payments_test.shop_payment_method(p_shop uuid) returns text language sql stable set search_path='' as
      $method$ select coalesce(nullif(current_setting('grp.method',true),''),'at_shop') $method$;
    -- A lookup owned by another role is never run with the definer's rights.
    grant create on schema payments_test to service_role;
    alter function payments_test.shop_payment_method(uuid) owner to service_role;
    perform set_config('grp.method','online',true);
    if private.customer_group_shop_online_only('a7340000-0000-4000-8000-000000000101') then raise exception 'foreign-owned lookup was run'; end if;
    alter function payments_test.shop_payment_method(uuid) owner to current_user;
  end if;
end $standin$;
select set_config('grp.method','online',true);
set local role service_role;
select case when current_setting('grp.overlay')::boolean then skip('hosted Test payment overlay installed',1) else
  is(public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',current_setting('grp.people')::jsonb))->>'group_id',
  'a7340000-0000-4000-8000-000000000501','a retry recovers the stored group after the shop turns online-only') end;
select is((select count(*)::integer from public.bookings where barber_id='a7340000-0000-4000-8000-000000000301'),2,'recovery under the new policy books nobody new');
select case when current_setting('grp.overlay')::boolean then skip('hosted Test payment overlay installed',1) else
  throws_ok($$select public.customer_group_booking('slots',current_setting('grp.base')::jsonb||jsonb_build_object('people',current_setting('grp.people')::jsonb))$$,
  'P0001','GROUP_PAY_AT_SHOP_ONLY','an online-only shop offers no group times') end;
select case when current_setting('grp.overlay')::boolean then skip('hosted Test payment overlay installed',1) else
  throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','11:00','people',jsonb_build_array(
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000541','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000201')),
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000542','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000202')))))$$,
  'P0001','GROUP_PAY_AT_SHOP_ONLY','an online-only shop refuses a new group') end;
reset role;
select is((select count(*)::integer from public.bookings where barber_id='a7340000-0000-4000-8000-000000000301'),2,'the refused group booked nobody');
select set_config('grp.method','both',true);
select case when current_setting('grp.overlay')::boolean then skip('hosted Test payment overlay installed',1) else
  ok(not private.customer_group_shop_online_only('a7340000-0000-4000-8000-000000000101'),'a shop also taking payment at the shop accepts groups') end;
select set_config('grp.method','at_shop',true);
select is((public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',
  jsonb_set(current_setting('grp.people')::jsonb,'{1,person_name}','"Renamed"')))->'bookings'->1->>'person_name'),'Ali','a retry returns the stored name, not the request');
select throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',
  jsonb_build_array(current_setting('grp.people')::jsonb->0)||jsonb_build_array(current_setting('grp.people')::jsonb->0)))$$,'P0001','INVALID_REQUEST','duplicate IDs refused on retry');
select throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','09:00','people',
  jsonb_build_array(current_setting('grp.people')::jsonb->0,jsonb_build_object('id','a7340000-0000-4000-8000-000000000599','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000201')))))$$,
  'P0001','INVALID_REQUEST','a retry cannot add someone to an existing group');

-- Odd lengths: the next person starts on the next 15-minute step.
select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','11:00','people',jsonb_build_array(
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000521','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000203')),
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000522','person_name','Omar','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000202')))));
select is((select to_char(time,'HH24:MI') from public.bookings where id='a7340000-0000-4000-8000-000000000522'),'11:30','20 minutes rounds the next start up to 11:30');

-- All or nothing: the first person fits at 10:30 but the second collides at
-- 11:00, so the first is not kept either.
select throws_ok($$select public.customer_group_booking('book',current_setting('grp.base')::jsonb||jsonb_build_object('time','10:30','people',jsonb_build_array(
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000511','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000201')),
  jsonb_build_object('id','a7340000-0000-4000-8000-000000000512','service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000201')))))$$,'P0001','SLOT_UNAVAILABLE','taken time refused');
select is((select count(*)::integer from public.bookings where id in ('a7340000-0000-4000-8000-000000000511','a7340000-0000-4000-8000-000000000512')),0,'a refused group keeps nobody');

-- Group fields are only set by the group routine and cannot be changed later.
select set_config('grp.single',jsonb_build_object('id','a7340000-0000-4000-8000-000000000531','branch_id','a7340000-0000-4000-8000-000000000101','barber_id','a7340000-0000-4000-8000-000000000301',
  'service_ids',jsonb_build_array('a7340000-0000-4000-8000-000000000201'),'date',current_setting('grp.day'),'time','12:15','name','Single Guest','country_code','+965','phone','59978642')::text,true);
select public.customer_booking('book',current_setting('grp.single')::jsonb);
select ok((select group_id is null and person_name is null from public.bookings where id='a7340000-0000-4000-8000-000000000531'),'a single booking has no group');
update public.bookings set group_id='a7340000-0000-4000-8000-000000000531',person_name='Forged' where id='a7340000-0000-4000-8000-000000000502';
select ok((select group_id='a7340000-0000-4000-8000-000000000501' and person_name='Ali' from public.bookings where id='a7340000-0000-4000-8000-000000000502'),'updates cannot move or rename a group booking');

-- Account history shows who each appointment was for.
select is((select h->>'person_name' from jsonb_array_elements(public.customer_account_api('bookings',current_setting('grp.identity')::jsonb)) h
  where h->>'id'='a7340000-0000-4000-8000-000000000502'),'Ali','history carries the person name');
select is((select h->>'group_id' from jsonb_array_elements(public.customer_account_api('bookings',current_setting('grp.identity')::jsonb)) h
  where h->>'id'='a7340000-0000-4000-8000-000000000501'),'a7340000-0000-4000-8000-000000000501','history carries the group');

-- Account deletion clears the stored name.
update public.bookings set customer_deleted_at=clock_timestamp() where id='a7340000-0000-4000-8000-000000000502';
select ok((select person_name is null from public.bookings where id='a7340000-0000-4000-8000-000000000502'),'customer deletion clears the person name');
select * from finish();
rollback;
