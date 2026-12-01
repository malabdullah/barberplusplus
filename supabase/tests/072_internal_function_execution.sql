begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, pg_catalog;
select plan(28);

create temporary table internal_routines on commit drop as
select unnest(array['cleanup_old_notifications()','check_booking_conflict()','detect_suspicious_booking_activity()',
  'detect_suspicious_login_activity()','update_customer_booking_stats()','update_notification_preferences_timestamp()',
  'update_updated_at()','update_updated_at_column()']) as signature;

select ok(not has_function_privilege('anon','public.'||signature,'EXECUTE'), signature||' denies anonymous callers') from internal_routines order by signature;
select ok(not has_function_privilege('authenticated','public.'||signature,'EXECUTE'), signature||' denies signed-in callers') from internal_routines order by signature;
select ok(has_function_privilege('service_role','public.'||signature,'EXECUTE'), signature||' keeps server access') from internal_routines order by signature;

-- A new privileged routine must not silently become callable by visitors.
-- Exact signatures, so a new overload is caught too. Add one only after review.
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef and has_function_privilege('anon',p.oid,'EXECUTE')
    and p.oid <> all (array['public.enforce_account_session()','public.enforce_password_session()',
      'public.is_admin()','public.is_barber()','public.get_user_branch_ids()','public.get_barber_branch_id()',
      'public.shop_booking_policy(uuid)']::regprocedure[]::oid[])
$$, 'only reviewed privileged routines accept anonymous callers');

-- Triggers still work for a caller without EXECUTE on the trigger function.
create table public.internal_execution_probe (id integer primary key, updated_at timestamptz);
insert into public.internal_execution_probe values (1, timestamptz '2000-01-01 00:00:00+00');
create trigger probe_updated_at before update on public.internal_execution_probe for each row execute function public.update_updated_at();
grant select, update on public.internal_execution_probe to authenticated;
set local role authenticated;
select lives_ok($$update public.internal_execution_probe set id=1 where id=1$$, 'signed-in update runs the trigger');
select ok((select updated_at > timestamptz '2000-01-01 00:00:00+00' from public.internal_execution_probe where id=1), 'the trigger changed the row');
-- cleanup_old_notifications() is ambiguous with its defaulted overload, so a
-- direct call cannot prove permission; its privileges are asserted above.
select throws_ok($$select public.update_updated_at()$$, '42501', null, 'signed-in callers cannot run an internal routine');
reset role;

select * from finish();
rollback;
