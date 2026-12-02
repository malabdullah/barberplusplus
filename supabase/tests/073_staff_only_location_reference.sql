begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public,pg_catalog;
select plan(12);

insert into auth.users(id,email,raw_app_meta_data) values
('fa730000-0000-4000-8000-000000000001','location-manager@example.test','{"role":"manager"}'),
('fa730000-0000-4000-8000-000000000002','location-barber@example.test','{"role":"barber"}'),
('fa730000-0000-4000-8000-000000000003','location-customer@example.test','{}');
insert into auth.sessions(id,user_id) values
('fa730000-0000-4000-8000-000000000011','fa730000-0000-4000-8000-000000000001'),
('fa730000-0000-4000-8000-000000000012','fa730000-0000-4000-8000-000000000002'),
('fa730000-0000-4000-8000-000000000013','fa730000-0000-4000-8000-000000000003');
select set_config('location.areas',(select count(*)::text from public.areas),true);
select set_config('location.governorates',(select count(*)::text from public.governorates),true);
select ok(current_setting('location.areas')::int > 0,'reference areas exist');

select ok(not has_function_privilege('anon','public.can_read_location_reference()','EXECUTE'),'visitors cannot call the staff location check');
select ok(has_function_privilege('authenticated','public.can_read_location_reference()','EXECUTE'),'signed-in policies can call the staff location check');

set local role anon;
select is((select count(*) from public.areas),0::bigint,'visitors read no areas');
select is((select count(*) from public.governorates),0::bigint,'visitors read no governorates');
reset role;

select set_config('request.jwt.claims','{"sub":"fa730000-0000-4000-8000-000000000003","role":"authenticated","session_id":"fa730000-0000-4000-8000-000000000013","app_metadata":{}}',true);
set local role authenticated;
select is((select count(*) from public.areas),0::bigint,'signed-in customers read no areas');
select is((select count(*) from public.governorates),0::bigint,'signed-in customers read no governorates');
reset role;

select set_config('request.jwt.claims','{"sub":"fa730000-0000-4000-8000-000000000001","role":"authenticated","session_id":"fa730000-0000-4000-8000-000000000011","app_metadata":{"role":"manager"}}',true);
set local role authenticated;
select is((select count(*) from public.areas),current_setting('location.areas')::bigint,'managers read every area for shop setup');
select is((select count(*) from public.governorates),current_setting('location.governorates')::bigint,'managers read every governorate');
select is((select count(*) from public.areas a join public.governorates g on g.id=a.governorate_id),current_setting('location.areas')::bigint,'embedded governorate joins keep working for staff');
reset role;

select set_config('request.jwt.claims','{"sub":"fa730000-0000-4000-8000-000000000002","role":"authenticated","session_id":"fa730000-0000-4000-8000-000000000012","app_metadata":{"role":"barber"}}',true);
set local role authenticated;
select is((select count(*) from public.areas),current_setting('location.areas')::bigint,'barbers read area names for their shop');
reset role;

select set_config('request.jwt.claims','{"sub":"fa730000-0000-4000-8000-000000000001","role":"authenticated","session_id":"fa730000-0000-4000-8000-000000000099","app_metadata":{"role":"manager"}}',true);
set local role authenticated;
select is((select count(*) from public.areas),0::bigint,'an ended staff session reads no areas');
reset role;

select * from finish();
rollback;
