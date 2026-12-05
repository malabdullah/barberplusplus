begin;
-- Saved people: names a signed-in customer keeps for booking other people,
-- such as a son. A saved person is a label only: no contact details, account
-- link or access to anything. Contact details stay on the canonical customer.

-- Platform limit, editable by platform administrators through admin_settings.
insert into public.admin_settings(setting_key,setting_value,description,category) values
  ('customer_saved_people_limit','6'::jsonb,'Most people a customer can save on their profile for booking others (1 to 20)','limits')
on conflict (setting_key) do nothing;
-- Administrators may edit admin_settings rows directly; only a whole number
-- from 1 to 20 is accepted for this key.
alter table public.admin_settings add constraint admin_settings_saved_people_limit check (
  setting_key::text <> 'customer_saved_people_limit'
  or (jsonb_typeof(setting_value)='number' and setting_value::text ~ '^[0-9]{1,2}$'
      and (setting_value::text)::integer between 1 and 20));

create table private.customer_saved_people (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint customer_saved_person_name check (
    name = btrim(name) and char_length(name) between 1 and 40 and name !~ '[[:cntrl:]<>]')
);
create unique index customer_saved_person_name_unique on private.customer_saved_people(customer_id, lower(name));
alter table private.customer_saved_people enable row level security;
revoke all on private.customer_saved_people from public,anon,authenticated,service_role;

create function private.customer_saved_people_limit() returns integer
language sql stable security definer set search_path='' as $$
  select coalesce((select least(20,greatest(1,(s.setting_value::text)::integer)) from public.admin_settings s
    where s.setting_key='customer_saved_people_limit' and jsonb_typeof(s.setting_value)='number'
      and s.setting_value::text ~ '^[0-9]{1,2}$'),6);
$$;
revoke all on function private.customer_saved_people_limit() from public,anon,authenticated,service_role;

-- Collapses inner whitespace and trims; the table constraint rejects the rest.
create function private.customer_saved_person_name(p_name text) returns text
language sql immutable set search_path='' as $$
  select nullif(btrim(regexp_replace(coalesce(p_name,''),'[[:space:]]+',' ','g')),'');
$$;
revoke all on function private.customer_saved_person_name(text) from public,anon,authenticated,service_role;

-- The gateway verifies the bearer token; the database independently resolves
-- the live session, trusted role and canonical customer with the existing API.
create function private.customer_people_api(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  profile jsonb;
  owner_id uuid;
  person uuid;
  person_name text;
  cap integer;
begin
  if p_action is null or p_action not in ('people-list','people-save','people-remove') then raise exception 'INVALID_REQUEST'; end if;
  profile:=private.customer_account_api('profile',p_data);
  owner_id:=nullif(profile->>'customerId','')::uuid;
  if owner_id is null then raise exception 'AUTH_REQUIRED'; end if;
  cap:=private.customer_saved_people_limit();
  if p_action<>'people-list' then
    if p_data ? 'person_id' and nullif(p_data->>'person_id','') is not null then
      if p_data->>'person_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'INVALID_REQUEST'; end if;
      person:=(p_data->>'person_id')::uuid;
    end if;
    -- One customer's saves are serialized so the limit holds under concurrency.
    perform 1 from public.customers where id=owner_id for update;
    if p_action='people-remove' then
      if person is null then raise exception 'INVALID_REQUEST'; end if;
      -- Removing an already removed person is a harmless retry.
      delete from private.customer_saved_people where id=person and customer_id=owner_id;
    else
      if jsonb_typeof(p_data->'name') is distinct from 'string' or char_length(p_data->>'name')>200 then raise exception 'INVALID_PERSON_NAME'; end if;
      person_name:=private.customer_saved_person_name(p_data->>'name');
      if person_name is null or char_length(person_name)>40 or person_name ~ '[[:cntrl:]<>]' then raise exception 'INVALID_PERSON_NAME'; end if;
      if exists(select 1 from private.customer_saved_people where customer_id=owner_id and lower(name)=lower(person_name)
        and id is distinct from person) then raise exception 'PERSON_EXISTS'; end if;
      if person is null then
        -- A lowered limit keeps existing people; it only blocks new ones.
        if (select count(*) from private.customer_saved_people where customer_id=owner_id)>=cap then raise exception 'PEOPLE_LIMIT'; end if;
        insert into private.customer_saved_people(customer_id,name) values(owner_id,person_name);
      else
        update private.customer_saved_people set name=person_name,updated_at=clock_timestamp()
          where id=person and customer_id=owner_id;
        if not found then raise exception 'PERSON_NOT_FOUND'; end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('limit',cap,'people',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.name,'createdAt',p.created_at) order by p.created_at,p.id),'[]'::jsonb)
    from private.customer_saved_people p where p.customer_id=owner_id));
end;
$$;
revoke all on function private.customer_people_api(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.customer_people_api(text,jsonb) to service_role;
create function public.customer_people_api(p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select private.customer_people_api(p_action,p_data); $$;
revoke all on function public.customer_people_api(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.customer_people_api(text,jsonb) to service_role;

-- Account deletion anonymizes the customer row rather than deleting it, so the
-- cascade above does not fire. Remove saved names in that same transaction.
create function private.forget_customer_saved_people() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from private.customer_saved_people where customer_id=new.id;
  return new;
end;
$$;
revoke all on function private.forget_customer_saved_people() from public,anon,authenticated,service_role;
create trigger forget_customer_saved_people after update of account_deleted_at on public.customers
  for each row when (old.account_deleted_at is null and new.account_deleted_at is not null)
  execute function private.forget_customer_saved_people();
commit;
