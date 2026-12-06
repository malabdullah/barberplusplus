begin;
-- Group booking: one signed-in customer books back-to-back appointments with
-- one barber for several people (for example themself and their son). Each
-- person gets an ordinary booking, so completion, payments, reports and native
-- apps keep working; a shared group_id and the person's name link them.

insert into public.admin_settings(setting_key,setting_value,description,category) values
  ('customer_group_booking_max_people','4'::jsonb,'Most people one customer can book together in one visit (2 to 10)','limits')
on conflict (setting_key) do nothing;
alter table public.admin_settings add constraint admin_settings_group_booking_max_people check (
  setting_key::text <> 'customer_group_booking_max_people'
  or (jsonb_typeof(setting_value)='number' and setting_value::text ~ '^[0-9]{1,2}$'
      and (setting_value::text)::integer between 2 and 10));

-- A copy of the name is kept on the booking, so renaming or removing a saved
-- person never changes appointments already booked.
alter table public.bookings add column group_id uuid;
alter table public.bookings add column person_name text;
alter table public.bookings add constraint bookings_person_name_check check (
  person_name is null or (person_name = btrim(person_name) and char_length(person_name) between 1 and 40
    and person_name !~ '[[:cntrl:]<>]'));
create index bookings_group_id_idx on public.bookings(group_id) where group_id is not null;

create function private.customer_group_booking_max_people() returns integer
language sql stable security definer set search_path='' as $$
  select coalesce((select least(10,greatest(2,(s.setting_value::text)::integer)) from public.admin_settings s
    where s.setting_key='customer_group_booking_max_people' and jsonb_typeof(s.setting_value)='number'
      and s.setting_value::text ~ '^[0-9]{1,2}$'),4);
$$;
revoke all on function private.customer_group_booking_max_people() from public,anon,authenticated,service_role;
-- The gateway runs customer_group_booking as service_role, like customer_booking.
grant execute on function private.customer_group_booking_max_people() to service_role;

-- Group fields are set only while customer_group_booking is inserting its own
-- bookings, through a transaction-local map keyed by booking ID. Any other
-- insert or later update keeps them unchanged.
create function private.apply_booking_group() returns trigger
language plpgsql security definer set search_path='' as $$
declare entry jsonb;
begin
  if tg_op='INSERT' then
    entry:=nullif(current_setting('barber.booking_group',true),'')::jsonb->(new.id::text);
    new.group_id:=case when entry is null then null else (entry->>'group_id')::uuid end;
    new.person_name:=case when entry is null then null else nullif(entry->>'person_name','') end;
  else
    new.group_id:=old.group_id;
    new.person_name:=case when new.customer_deleted_at is not null and old.customer_deleted_at is null then null else old.person_name end;
  end if;
  return new;
end;
$$;
revoke all on function private.apply_booking_group() from public,anon,authenticated,service_role;
create trigger apply_booking_group before insert or update on public.bookings
  for each row execute function private.apply_booking_group();

-- Rounds a duration up to the 15-minute booking grid, so every next person
-- starts on a bookable time right after the previous one.
create function private.group_booking_step(p_minutes integer) returns integer
language sql immutable set search_path='' as $$ select ((p_minutes+14)/15)*15; $$;
revoke all on function private.group_booking_step(integer) from public,anon,authenticated,service_role;
grant execute on function private.group_booking_step(integer) to service_role;
grant execute on function private.customer_saved_person_name(text) to service_role;

-- Groups are paid at the shop. Hosted Test's payment overlay records which
-- methods each shop accepts (payments_test.shop_payment_method); where it is
-- not installed, as in production, or not owned by this routine's owner, every
-- shop is paid at the shop and this returns false. The shared lock is the one the overlay takes for an online
-- booking, and the method change takes it exclusively, so a change cannot
-- slip between this check and the group's insert.
create function private.customer_group_shop_online_only(p_shop uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare method text;
begin
  -- Run the lookup only when this routine's owner also owns it and its schema,
  -- so no other role can plant code that runs with the definer's rights.
  if p_shop is null or not exists(select 1 from pg_catalog.pg_proc f join pg_catalog.pg_namespace s on s.oid=f.pronamespace
      where f.oid=pg_catalog.to_regprocedure('payments_test.shop_payment_method(uuid)')
        and f.proowner=s.nspowner
        and f.proowner=(select h.proowner from pg_catalog.pg_proc h where h.oid='private.customer_group_shop_online_only(uuid)'::pg_catalog.regprocedure)) then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended(p_shop::text,71428));
  execute 'select payments_test.shop_payment_method($1)' into method using p_shop;
  return method is not distinct from 'online';
end;
$$;
revoke all on function private.customer_group_shop_online_only(uuid) from public,anon,authenticated,service_role;
grant execute on function private.customer_group_shop_online_only(uuid) to service_role;

-- Actions:
--   slots: start times where every person fits back to back.
--   book:  all-or-nothing; any failure (a taken time, a changed price) books nobody.
-- Each person goes through the existing customer booking routines, so service,
-- price, billing, self-booking, shop policy and capacity checks are unchanged.
create function public.customer_group_booking(p_action text,p_data jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  people jsonb:=p_data->'people';
  person jsonb;
  cap integer:=private.customer_group_booking_max_people();
  n integer;
  i integer;
  quote jsonb;
  quotes jsonb:='[]'::jsonb;
  total integer:=0;
  start_at time;
  step integer:=0;
  slots jsonb;
  receipt jsonb;
  receipts jsonb:='[]'::jsonb;
  ids uuid[]:='{}';
  group_map jsonb:='{}'::jsonb;
  person_name text;
  base jsonb;
  existing integer;
begin
  if p_action is null or p_action not in ('slots','book') then raise exception 'INVALID_REQUEST'; end if;
  if jsonb_typeof(people) is distinct from 'array' then raise exception 'INVALID_SELECTION'; end if;
  n:=jsonb_array_length(people);
  if n<2 then raise exception 'INVALID_SELECTION'; end if;
  base:=p_data-'people'-'time'-'id'-'group_id';
  for i in 0..n-1 loop
    if jsonb_typeof(people->i) is distinct from 'object' or jsonb_typeof((people->i)->'service_ids') is distinct from 'array' then
      raise exception 'INVALID_SELECTION'; end if;
  end loop;

  if p_action='book' then
    if nullif(p_data->>'account_user_id','') is null then raise exception 'AUTH_REQUIRED'; end if;
    if coalesce(p_data->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'INVALID_REQUEST'; end if;
    for i in 0..n-1 loop
      if coalesce((people->i)->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'INVALID_REQUEST'; end if;
      ids:=ids||((people->i)->>'id')::uuid;
      if (people->i) ? 'person_name' and jsonb_typeof((people->i)->'person_name') not in ('string','null') then raise exception 'INVALID_PERSON_NAME'; end if;
      person_name:=private.customer_saved_person_name((people->i)->>'person_name');
      if person_name is not null and (char_length(person_name)>40 or person_name ~ '[[:cntrl:]<>]') then raise exception 'INVALID_PERSON_NAME'; end if;
      group_map:=group_map||jsonb_build_object(ids[i+1]::text,jsonb_build_object('group_id',ids[1],'person_name',person_name));
    end loop;
    if cardinality(ids)<>(select count(distinct x) from unnest(ids) x) then raise exception 'INVALID_REQUEST'; end if;
    -- Retries of the same signed checkout are serialized. A committed group is
    -- returned as stored, before any check that may have changed since.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('group:'||ids[1]::text,0));
    select count(*) into existing from public.bookings where id=any(ids);
    if existing>0 then
      if existing<>n or (select count(*) from public.bookings where group_id=ids[1])<>n
        or exists(select 1 from public.bookings where id=any(ids) and group_id is distinct from ids[1]) then raise exception 'INVALID_REQUEST'; end if;
      -- Only the account that booked the group gets it back.
      if (select count(*) from private.customer_booking_owners o where o.booking_id=any(ids)
          and o.account_user_id=(p_data->>'account_user_id')::uuid)<>n then raise exception 'INVALID_REQUEST'; end if;
      for i in 0..n-1 loop
        receipt:=public.native_customer_booking('book',base||jsonb_build_object('id',ids[i+1],'service_ids',(people->i)->'service_ids','time',p_data->>'time'));
        receipts:=receipts||jsonb_build_array(receipt||jsonb_build_object('person_name',(select b.person_name from public.bookings b where b.id=ids[i+1])));
      end loop;
      return jsonb_build_object('group_id',ids[1],'bookings',receipts);
    end if;
  end if;

  if n>cap then raise exception 'GROUP_TOO_LARGE'; end if;
  -- Checked only for a new group, after a stored one was returned above, and
  -- for every client: a shop taking online payment only refuses groups.
  if private.customer_group_shop_online_only((p_data->>'branch_id')::uuid) then raise exception 'GROUP_PAY_AT_SHOP_ONLY'; end if;
  -- Prices and durations come from the same quote a single booking uses.
  for i in 0..n-1 loop
    person:=people->i;
    quote:=public.customer_booking('slots',base||jsonb_build_object('service_ids',person->'service_ids'));
    if p_action='book' and person ? 'expected_duration'
      and (person->>'expected_duration')::integer is distinct from (quote->>'duration')::integer then raise exception 'PRICE_CHANGED'; end if;
    quotes:=quotes||jsonb_build_array(jsonb_build_object('duration',(quote->>'duration')::integer,'price',(quote->>'price')::numeric));
    total:=total+case when i<n-1 then private.group_booking_step((quote->>'duration')::integer) else (quote->>'duration')::integer end;
    if i=0 then slots:=quote->'slots'; end if;
  end loop;
  if p_action='slots' then
    -- A start works when the first person's start is offered and the barber is
    -- free for the whole padded visit from it.
    return jsonb_build_object('slots',coalesce((select jsonb_agg(to_char(w.start_time,'HH24:MI') order by w.start_time)
        from private.booking_start_windows((p_data->>'barber_id')::uuid,(p_data->>'date')::date) w
        where w.free_minutes>=total and slots ? to_char(w.start_time,'HH24:MI')),'[]'::jsonb),
      'people',quotes,'duration',total,
      'price',(select sum((q->>'price')::numeric) from jsonb_array_elements(quotes) q),
      'max_people',cap,'today',quote->'today','last_date',quote->'last_date',
      'confirmation_required',quote->'confirmation_required','booking_policy',quote->'booking_policy');
  end if;

  start_at:=(p_data->>'time')::time;
  -- The whole padded visit must be free, so nobody else sits inside a gap.
  if not exists(select 1 from private.booking_start_windows((p_data->>'barber_id')::uuid,(p_data->>'date')::date,start_at,start_at) w
    where w.start_time=start_at and w.free_minutes>=total) then raise exception 'SLOT_UNAVAILABLE'; end if;
  perform set_config('barber.booking_group',group_map::text,true);
  for i in 0..n-1 loop
    person:=people->i;
    receipt:=public.native_customer_booking('book',base||jsonb_build_object(
      'id',ids[i+1],'service_ids',person->'service_ids','time',to_char(start_at+make_interval(mins=>step),'HH24:MI'))
      ||case when person ? 'expected_price' then jsonb_build_object('expected_price',person->'expected_price','expected_duration',person->'expected_duration') else '{}'::jsonb end);
    step:=step+private.group_booking_step((receipt->>'duration')::integer);
    receipts:=receipts||jsonb_build_array(receipt||jsonb_build_object('person_name',group_map->(ids[i+1]::text)->>'person_name'));
  end loop;
  perform set_config('barber.booking_group','',true);
  return jsonb_build_object('group_id',ids[1],'bookings',receipts);
end;
$$;
revoke all on function public.customer_group_booking(text,jsonb) from public,anon,authenticated;
grant execute on function public.customer_group_booking(text,jsonb) to service_role;
-- Account history shows who each appointment was for. Patch only the public
-- projection of the installed routine, keeping newer guards and fields.
do $$
declare definition text; needle text;
begin
  definition:=pg_get_functiondef('public.customer_account_api(text,jsonb)'::regprocedure);
  needle:=$target$'shop_address',br.address,$target$;
  if (length(definition)-length(replace(definition,needle,'')))/length(needle)<>1 then raise exception 'Unexpected customer history projection'; end if;
  if position($target$'person_name',b.person_name$target$ in definition)=0 then execute replace(definition,needle,$target$'shop_address',br.address,'person_name',b.person_name,'group_id',b.group_id,$target$);end if;
end;
$$;
commit;
