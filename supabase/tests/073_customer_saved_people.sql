begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public,pg_catalog;
select no_plan();
select ok((select relrowsecurity from pg_class where oid='private.customer_saved_people'::regclass),'saved people storage has RLS');
select ok(not has_table_privilege('authenticated','private.customer_saved_people','SELECT'),'signed-in callers cannot read raw saved people');
select ok(not has_table_privilege('service_role','private.customer_saved_people','INSERT'),'gateway cannot bypass the validated API');
select ok(not has_function_privilege('anon','public.customer_people_api(text,jsonb)','EXECUTE'),'anonymous direct RPC denied');
select ok(not has_function_privilege('authenticated','public.customer_people_api(text,jsonb)','EXECUTE'),'customers and staff cannot forge gateway identity');
select ok(has_function_privilege('service_role','public.customer_people_api(text,jsonb)','EXECUTE'),'gateway can call the scoped API');
select ok(not has_function_privilege('service_role','private.customer_saved_people_limit()','EXECUTE'),'limit helper is internal');
select is((select setting_value from public.admin_settings where setting_key='customer_saved_people_limit'),'6'::jsonb,'default limit is six');
select throws_ok($$update public.admin_settings set setting_value='0'::jsonb where setting_key='customer_saved_people_limit'$$,'23514',null,'limit below one rejected');
select throws_ok($$update public.admin_settings set setting_value='21'::jsonb where setting_key='customer_saved_people_limit'$$,'23514',null,'limit above twenty rejected');
select throws_ok($$update public.admin_settings set setting_value='"6"'::jsonb where setting_key='customer_saved_people_limit'$$,'23514',null,'text limit rejected');
select throws_ok($$update public.admin_settings set setting_value='2.5'::jsonb where setting_key='customer_saved_people_limit'$$,'23514',null,'fractional limit rejected');

insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
('a7330000-0000-4000-8000-000000000101','people-one@example.test',now(),'{"role":"customer"}'),
('a7330000-0000-4000-8000-000000000102','people-two@example.test',now(),'{"role":"customer"}'),
('a7330000-0000-4000-8000-000000000103','people-manager@example.test',now(),'{"role":"manager"}');
insert into auth.sessions(id,user_id) values
('a7330000-0000-4000-8000-000000000201','a7330000-0000-4000-8000-000000000101'),
('a7330000-0000-4000-8000-000000000202','a7330000-0000-4000-8000-000000000102'),
('a7330000-0000-4000-8000-000000000203','a7330000-0000-4000-8000-000000000103');
select set_config('ppl.one','{"user_id":"a7330000-0000-4000-8000-000000000101","session_id":"a7330000-0000-4000-8000-000000000201","name":"People One"}',true);
select set_config('ppl.two','{"user_id":"a7330000-0000-4000-8000-000000000102","session_id":"a7330000-0000-4000-8000-000000000202","name":"People Two"}',true);
select public.customer_account_api('email-ensure',current_setting('ppl.one')::jsonb);
select public.customer_account_api('email-ensure',current_setting('ppl.two')::jsonb);

select is(public.customer_people_api('people-list',current_setting('ppl.one')::jsonb),'{"limit":6,"people":[]}'::jsonb,'empty list carries the limit');
select is(public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"  Ali   (son) "}')->'people'->0->>'name','Ali (son)','name is trimmed and inner spaces collapsed');
select is(jsonb_array_length(public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"علي"}')->'people'),2,'Arabic names are accepted');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"ali (SON)"}')$$,'P0001','PERSON_EXISTS','duplicate name rejected regardless of case');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"   "}')$$,'P0001','INVALID_PERSON_NAME','blank name rejected');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||jsonb_build_object('name',repeat('a',41)))$$,'P0001','INVALID_PERSON_NAME','name over forty characters rejected');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"<b>x</b>"}')$$,'P0001','INVALID_PERSON_NAME','markup characters rejected');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":12}')$$,'P0001','INVALID_PERSON_NAME','non-text name rejected');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"x","person_id":"not-a-uuid"}')$$,'P0001','INVALID_REQUEST','malformed id rejected');
select throws_ok($$select public.customer_people_api('people-drop',current_setting('ppl.one')::jsonb)$$,'P0001','INVALID_REQUEST','unknown action rejected');

-- Ownership: another customer cannot see, rename or remove these people.
select set_config('ppl.ali',(select p->>'id' from jsonb_array_elements(public.customer_people_api('people-list',current_setting('ppl.one')::jsonb)->'people') p where p->>'name'='Ali (son)'),true);
select is(public.customer_people_api('people-list',current_setting('ppl.two')::jsonb)->'people','[]'::jsonb,'another customer sees none');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.two')::jsonb||jsonb_build_object('name','Stolen','person_id',current_setting('ppl.ali')))$$,'P0001','PERSON_NOT_FOUND','another customer cannot rename');
select is(jsonb_array_length(public.customer_people_api('people-remove',current_setting('ppl.two')::jsonb||jsonb_build_object('person_id',current_setting('ppl.ali')))->'people'),0,'another customer removal is a no-op');
select is(jsonb_array_length(public.customer_people_api('people-list',current_setting('ppl.one')::jsonb)->'people'),2,'owner keeps both people');
select is((select p->>'name' from jsonb_array_elements(public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||jsonb_build_object('name','Ali','person_id',current_setting('ppl.ali')))->'people') p where p->>'id'=current_setting('ppl.ali')),'Ali','owner can rename');
select is(jsonb_array_length(public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||jsonb_build_object('name','ALI','person_id',current_setting('ppl.ali')))->'people'),2,'renaming to own name in another case is allowed');

-- Limit: the platform limit blocks new people; lowering it keeps existing ones.
update public.admin_settings set setting_value='3'::jsonb where setting_key='customer_saved_people_limit';
select is(jsonb_array_length(public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"Omar"}')->'people'),3,'save up to the limit');
select throws_ok($$select public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||'{"name":"Sara"}')$$,'P0001','PEOPLE_LIMIT','limit blocks another person');
update public.admin_settings set setting_value='1'::jsonb where setting_key='customer_saved_people_limit';
select is(public.customer_people_api('people-list',current_setting('ppl.one')::jsonb)->>'limit','1','list reports the lowered limit');
select is(jsonb_array_length(public.customer_people_api('people-list',current_setting('ppl.one')::jsonb)->'people'),3,'lowering the limit keeps existing people');
select is((select p->>'name' from jsonb_array_elements(public.customer_people_api('people-save',current_setting('ppl.one')::jsonb||jsonb_build_object('name','Ali Jr','person_id',current_setting('ppl.ali')))->'people') p where p->>'id'=current_setting('ppl.ali')),'Ali Jr','renaming still works above a lowered limit');
select is(jsonb_array_length(public.customer_people_api('people-remove',current_setting('ppl.one')::jsonb||jsonb_build_object('person_id',current_setting('ppl.ali')))->'people'),2,'owner can remove');
select is(jsonb_array_length(public.customer_people_api('people-remove',current_setting('ppl.one')::jsonb||jsonb_build_object('person_id',current_setting('ppl.ali')))->'people'),2,'repeated removal is harmless');
update public.admin_settings set setting_value='6'::jsonb where setting_key='customer_saved_people_limit';

-- Staff and revoked sessions are refused.
select throws_ok($$select public.customer_people_api('people-list','{"user_id":"a7330000-0000-4000-8000-000000000103","session_id":"a7330000-0000-4000-8000-000000000203"}')$$,'P0001','AUTH_REQUIRED','manager cannot use customer saved people');
select throws_ok($$select public.customer_people_api('people-list',current_setting('ppl.one')::jsonb||'{"session_id":"a7330000-0000-4000-8000-000000000202"}')$$,'P0001','AUTH_REQUIRED','session must belong to the account');

-- Account deletion removes saved names even though the customer row is kept.
select set_config('ppl.customer',public.customer_account_api('profile',current_setting('ppl.one')::jsonb)->>'customerId',true);
select ok((select count(*) from private.customer_saved_people where customer_id=current_setting('ppl.customer')::uuid)>0,'saved people exist before deletion');
update public.customers set account_deleted_at=clock_timestamp() where id=current_setting('ppl.customer')::uuid;
select is((select count(*)::integer from private.customer_saved_people where customer_id=current_setting('ppl.customer')::uuid),0,'account deletion removes saved people');
delete from auth.sessions where id='a7330000-0000-4000-8000-000000000202';
select throws_ok($$select public.customer_people_api('people-list',current_setting('ppl.two')::jsonb)$$,'P0001','AUTH_REQUIRED','revoked sessions cannot access saved people');
select * from finish();
rollback;
