SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;
CREATE SCHEMA IF NOT EXISTS "public";
ALTER SCHEMA "public" OWNER TO "pg_database_owner";
COMMENT ON SCHEMA "public" IS 'standard public schema';
SET default_tablespace = '';
SET default_table_access_method = "heap";
CREATE TABLE IF NOT EXISTS "public"."bookings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "branch_id" "uuid" NOT NULL,
    "barber_id" "uuid" NOT NULL,
    "service_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "date" "date" NOT NULL,
    "time" time without time zone NOT NULL,
    "duration" integer DEFAULT 30 NOT NULL,
    "price" numeric(12,3) DEFAULT 0 NOT NULL,
    "status" "text" DEFAULT 'confirmed'::"text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "added_by_type" "text",
    "added_by_user_id" "uuid",
    "modified_by_type" "text",
    "modified_by_user_id" "uuid",
    "customer_id" "uuid",
    "cancel_notice_minutes" integer DEFAULT 0 NOT NULL,
    "reschedule_notice_minutes" integer DEFAULT 0 NOT NULL,
    "staff_cancellation" "jsonb",
    "service_snapshot" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "package_offer_id" "uuid",
    "package_snapshot" "jsonb",
    "cancelled_at" timestamp with time zone,
    "customer_deleted_at" timestamp with time zone,
    "group_id" "uuid",
    "person_name" "text",
    CONSTRAINT "bookings_added_by_type_check" CHECK (("added_by_type" = ANY (ARRAY['manager'::"text", 'barber'::"text", 'whatsapp_agent'::"text", 'admin'::"text", 'system'::"text", 'customer'::"text"]))),
    CONSTRAINT "bookings_cancel_notice_minutes_check" CHECK ((("cancel_notice_minutes" >= 0) AND ("cancel_notice_minutes" <= 525600))),
    CONSTRAINT "bookings_modified_by_type_check" CHECK (("modified_by_type" = ANY (ARRAY['manager'::"text", 'barber'::"text", 'whatsapp_agent'::"text", 'admin'::"text", 'system'::"text", 'customer'::"text"]))),
    CONSTRAINT "bookings_person_name_check" CHECK ((("person_name" IS NULL) OR (("person_name" = "btrim"("person_name")) AND (("char_length"("person_name") >= 1) AND ("char_length"("person_name") <= 40)) AND ("person_name" !~ '[[:cntrl:]<>]'::"text")))),
    CONSTRAINT "bookings_reschedule_notice_minutes_check" CHECK ((("reschedule_notice_minutes" >= 0) AND ("reschedule_notice_minutes" <= 525600))),
    CONSTRAINT "bookings_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'confirmed'::"text", 'completed'::"text", 'cancelled'::"text", 'no_show'::"text"])))
);
ALTER TABLE "public"."bookings" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."barbers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "branch_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "email" "text",
    "phone" "text",
    "status" "text" DEFAULT 'active'::"text",
    "avatar_url" "text",
    "availability" "jsonb" DEFAULT '{"friday": {"end": "21:00", "start": "14:00", "available": true}, "monday": {"end": "21:00", "start": "09:00", "available": true}, "sunday": {"end": "21:00", "start": "09:00", "available": false}, "tuesday": {"end": "21:00", "start": "09:00", "available": true}, "saturday": {"end": "21:00", "start": "09:00", "available": true}, "thursday": {"end": "21:00", "start": "09:00", "available": true}, "wednesday": {"end": "21:00", "start": "09:00", "available": true}}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "name_ar" "text",
    "country_code" "text" DEFAULT '+965'::"text",
    "service_ids" "uuid"[] DEFAULT '{}'::"uuid"[],
    "invite_status" character varying(20) DEFAULT 'pending'::character varying,
    "invite_sent_at" timestamp with time zone,
    "invite_accepted_at" timestamp with time zone,
    "time_offs" "jsonb" DEFAULT '[]'::"jsonb",
    "vacations" "jsonb" DEFAULT '[]'::"jsonb",
    "max_booking_days" integer DEFAULT 30,
    "manager_chair" boolean DEFAULT false NOT NULL,
    "availability_revision" integer DEFAULT 0 NOT NULL,
    "availability_approved_at" timestamp with time zone DEFAULT "now"(),
    "auto_confirm_bookings" boolean DEFAULT true NOT NULL,
    "management_mode" "text" DEFAULT 'account'::"text" NOT NULL,
    "service_durations" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "barbers_management_mode_check" CHECK (("management_mode" = ANY (ARRAY['account'::"text", 'managed'::"text"]))),
    CONSTRAINT "barbers_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'inactive'::"text", 'on_leave'::"text"]))),
    CONSTRAINT "managed_barber_has_no_account" CHECK ((("management_mode" <> 'managed'::"text") OR (("user_id" IS NULL) AND (NOT "manager_chair") AND ("email" IS NULL)))),
    CONSTRAINT "max_booking_days_range" CHECK ((("max_booking_days" >= 1) AND ("max_booking_days" <= 365)))
);
ALTER TABLE "public"."barbers" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."branches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "manager_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "address" "text",
    "city" "text",
    "country" "text" DEFAULT 'Kuwait'::"text",
    "phone" "text",
    "email" "text",
    "status" "text" DEFAULT 'active'::"text",
    "working_hours" "jsonb" DEFAULT '{"friday": {"open": "14:00", "close": "21:00"}, "monday": {"open": "09:00", "close": "21:00"}, "sunday": {"open": "09:00", "close": "21:00"}, "tuesday": {"open": "09:00", "close": "21:00"}, "saturday": {"open": "09:00", "close": "21:00"}, "thursday": {"open": "09:00", "close": "21:00"}, "wednesday": {"open": "09:00", "close": "21:00"}}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "name_ar" "text",
    "governorate_id" integer,
    "area_id" integer,
    "location_url" "text",
    "country_code" "text" DEFAULT '+965'::"text",
    "number_of_barbers" integer,
    "image_url" "text",
    "publication_state" "text" DEFAULT 'draft'::"text" NOT NULL,
    "paused_manual_booking_allowed" boolean DEFAULT false NOT NULL,
    CONSTRAINT "branches_publication_state_check" CHECK (("publication_state" = ANY (ARRAY['draft'::"text", 'published'::"text", 'paused'::"text"]))),
    CONSTRAINT "branches_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'inactive'::"text"])))
);
ALTER TABLE "public"."branches" OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."account_activity"("p_before" bigint DEFAULT NULL::bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  viewer uuid := auth.uid();
  viewer_role text;
  customer_account uuid;
begin
  perform public.enforce_account_session();
  if private.current_account_session() is null then raise sqlstate 'PT401' using message='SESSION_ENDED'; end if;
  select private.live_staff_role() into viewer_role;
  if viewer_role is null then select raw_app_meta_data->>'role' into viewer_role from auth.users where id=viewer; end if;
  if viewer_role='customer' then
    select coalesce((select account_user_id from private.customer_social_identities where user_id=viewer), viewer)
      into customer_account;
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',e.id,'happened_at',e.happened_at,'kind',e.kind,
      'shop',b.name,'shop_ar',b.name_ar,
      'reference',upper(left(replace(e.booking_id::text,'-',''),10)),
      'actor_role',coalesce(e.actor_role,case when e.kind='booking_created' and own.booking_id is not null then 'customer' end),
      'actor_name',case when e.actor_user_id=viewer then null
        when viewer_role in ('admin','manager') and e.actor_role in ('admin','manager','barber','agent','whatsapp_agent')
        then left(u.raw_user_meta_data->>'name',120) end,
      'by_you',coalesce(e.actor_user_id=viewer,false) or (viewer_role='customer' and e.kind='booking_created' and
        e.actor_role is null and own.account_user_id=customer_account)
    ) order by e.id desc), '[]'::jsonb)
    from (
      select a.* from private.account_activity a
      where (p_before is null or a.id<p_before) and (
        viewer_role='admin' or
        (viewer_role='manager' and a.branch_id in (select public.get_user_branch_ids())) or
        (viewer_role='barber' and a.barber_id in (
          select x.id from public.barbers x where x.user_id=viewer and x.status='active'
        )) or
        (viewer_role='agent' and a.actor_user_id=viewer) or
        (viewer_role='customer' and a.booking_id in (
          select o.booking_id from private.customer_booking_owners o where o.account_user_id=customer_account
        ))
      )
      order by a.id desc limit 25
    ) e
    left join public.branches b on b.id=e.branch_id
    left join private.customer_booking_owners own on own.booking_id=e.booking_id
    left join auth.users u on u.id=e.actor_user_id
  );
end;
$$;
ALTER FUNCTION "public"."account_activity"("p_before" bigint) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."account_deletion_access_allowed"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.current_account_session() is not null
$$;
ALTER FUNCTION "public"."account_deletion_access_allowed"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."account_tools_api"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.account_tools_api(p_action,p_data);$$;
ALTER FUNCTION "public"."account_tools_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."admin_account_email"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor uuid:=auth.uid(); target auth.users%rowtype; result jsonb; page_number integer;
begin
  perform public.enforce_account_session();
  if actor is null or auth.jwt()->>'aal' is distinct from 'aal2' or not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
  if p_action='list' then
    page_number:=coalesce((p_data->>'page')::integer,1);
    if page_number<1 or page_number>10000 then raise exception 'INVALID_REQUEST'; end if;
    select coalesce(jsonb_agg(x),'[]') into result from (
      select id,email,raw_user_meta_data->>'name' as name,raw_app_meta_data->>'role' as role,
        email_confirmed_at is not null as verified
      from auth.users where deleted_at is null and(public.is_super_admin()or raw_app_meta_data->>'role'not in('admin','agent')) order by created_at,id limit 25 offset (page_number-1)*25
    ) x;
    return jsonb_build_object('users',result,'hasMore',exists(select 1 from auth.users where deleted_at is null and(public.is_super_admin()or raw_app_meta_data->>'role'not in('admin','agent')) order by created_at,id offset page_number*25 limit 1));
  end if;
  if p_action<>'change' or length(trim(coalesce(p_data->>'reason','')))<8 or length(p_data->>'reason')>500 then raise exception 'INVALID_REQUEST'; end if;
  select * into target from auth.users where id=(p_data->>'userId')::uuid and deleted_at is null for update;
  if target.id is null or lower(coalesce(target.email,''))<>lower(coalesce(p_data->>'expectedEmail','')) then raise exception 'EMAIL_CHANGED_REFRESH'; end if;
  if target.raw_app_meta_data->>'role' in('admin','agent')and not public.is_super_admin()then raise exception 'FORBIDDEN'using errcode='42501';end if;
  result:=private.write_account_email(target.id,p_data->>'newEmail',actor,'admin_change',trim(p_data->>'reason'));
  return result||jsonb_build_object('success',true,'signedOut',target.id=actor);
end;
$$;
ALTER FUNCTION "public"."admin_account_email"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."admin_invitation_service"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare inv private.admin_invitations%rowtype;person auth.users%rowtype;job private.admin_deletions%rowtype;op uuid;
begin
 if p_action='delete-finish'then
  select *into job from private.admin_deletions where operation=(p_data->>'operation')::uuid and user_id=(p_data->>'userId')::uuid for update;
  if job.user_id is null or not exists(select 1 from auth.users where id=job.user_id and deleted_at is not null)then raise exception 'ADMIN_DELETION_PENDING';end if;
  if job.state<>'done'then
   update private.admin_deletions set state='done'where user_id=job.user_id;
   insert into public.audit_logs(admin_user_id,target_user_id,action_type,target_entity_type,target_entity_id,metadata)
    values(job.actor,job.user_id,'user_deleted','user',job.user_id,'{"source":"admin_account_management","auditRetained":true}');
  end if;
  return '{"success":true}';
 end if;
 select *into inv from private.admin_invitations where id=(p_data->>'id')::uuid and token_hash=p_data->>'tokenHash' for update;
 if inv.id is null then raise exception 'INVITE_INVALID';end if;
 if p_action='delivery'then
  if p_data->>'delivery'not in('sent','failed')then raise exception 'INVALID_REQUEST';end if;
  update private.admin_invitations set delivery=p_data->>'delivery'where id=inv.id;return '{"success":true}';
 end if;
 if inv.state='accepted'then raise exception 'INVITE_USED';end if;
 if inv.state='cancelled'then raise exception 'INVITE_CANCELLED';end if;
 if inv.expires_at<=now()then raise exception 'INVITE_EXPIRED';end if;
 if not private.admin_inviter_allowed(inv.created_by)then raise exception 'INVITE_INVALID';end if;
 if p_action='release'then
  update private.admin_invitations set state='pending',operation=null,lease_until=null
   where id=inv.id and operation=(p_data->>'operation')::uuid and state='processing';return '{"success":true}';
 end if;
 select *into person from auth.users where deleted_at is null and lower(email)=inv.email;
 if person.id is not null and(person.raw_app_meta_data->>'role'is distinct from 'admin_invited'
  or person.raw_app_meta_data->>'admin_invitation_id'is distinct from inv.id::text)then raise exception 'EMAIL_IN_USE';end if;
 if p_action='resolve'then return jsonb_build_object('id',inv.id,'name',inv.name,'email',inv.email);end if;
 if p_action='prepare'then
  if inv.state='processing'and inv.lease_until>now()then raise exception 'INVITE_PROCESSING';end if;
  op:=gen_random_uuid();
  update private.admin_invitations set state='processing',operation=op,lease_until=now()+interval'2 minutes'where id=inv.id;
  return jsonb_build_object('id',inv.id,'name',inv.name,'email',inv.email,'operation',op,'setupUser',person.id);
 end if;
 if p_action='finish'then
  if inv.state<>'processing'or inv.operation is distinct from(p_data->>'operation')::uuid or inv.lease_until<=now()
   or person.id is null or person.id is distinct from(p_data->>'userId')::uuid then raise exception 'INVITE_INVALID';end if;
  if p_data->>'password' is null or length(p_data->>'password')<12 or octet_length(p_data->>'password')>72
   or p_data->>'password'!~'[A-Z]'or p_data->>'password'!~'[a-z]'or p_data->>'password'!~'[0-9]'or p_data->>'password'!~'[!@#$%^&*(),.?":{}|<>]'then raise exception 'WEAK_PASSWORD';end if;
  -- Choose the credential and confirm the bound email in one locked transition.
  -- A competing public signup cannot substitute a password before confirmation.
  update auth.users set encrypted_password=extensions.crypt(p_data->>'password',extensions.gen_salt('bf',10)),email_confirmed_at=now(),confirmation_token='',confirmation_sent_at=null,
   raw_app_meta_data=(coalesce(raw_app_meta_data,'{}')-'admin_invitation_id')||'{"role":"agent"}',
   raw_user_meta_data=coalesce(raw_user_meta_data,'{}')||jsonb_build_object('name',inv.name),updated_at=now()where id=person.id;
  update private.admin_invitations set state='accepted',accepted_user_id=person.id,operation=null,lease_until=null where id=inv.id;
  insert into public.audit_logs(admin_user_id,target_user_id,action_type,target_entity_type,target_entity_id,metadata)
   values(inv.created_by,person.id,'role_assigned','user',person.id,jsonb_build_object('source','admin_invitation','invitationId',inv.id,'role','admin'));
  return jsonb_build_object('success',true,'email',inv.email);
 end if;
 raise exception 'INVALID_REQUEST';
end $_$;
ALTER FUNCTION "public"."admin_invitation_service"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."admin_manager_statuses"() RETURNS TABLE("id" "uuid", "is_active" boolean)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform public.enforce_account_session();
  if private.live_staff_role() is distinct from 'admin' then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
  return query select u.id,coalesce(u.banned_until<=now(),true) from auth.users u
    where u.raw_app_meta_data->>'role'='manager' and u.deleted_at is null;
end $$;
ALTER FUNCTION "public"."admin_manager_statuses"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."admin_push_api"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.admin_push_api(p_action,p_data);$$;
ALTER FUNCTION "public"."admin_push_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."admin_push_worker"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.admin_push_worker(p_action,p_data);$$;
ALTER FUNCTION "public"."admin_push_worker"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."admin_transfer_branch_manager"("p_branch_id" "uuid", "p_barber_id" "uuid", "p_expected_manager_id" "uuid", "p_keep_bookable" boolean DEFAULT NULL::boolean) RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select shop_handover.transfer_manager(p_branch_id,p_barber_id,p_expected_manager_id,p_keep_bookable)
$$;
ALTER FUNCTION "public"."admin_transfer_branch_manager"("p_branch_id" "uuid", "p_barber_id" "uuid", "p_expected_manager_id" "uuid", "p_keep_bookable" boolean) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."archive_service"("p_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare result public.services%rowtype;
begin
 select * into result from public.services where id=p_id for update;
 if result.id is null or not (coalesce(private.live_staff_role(),'')='admin' or coalesce(private.live_staff_role(),'')='manager' and result.branch_id in(select public.get_user_branch_ids())) then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
 update public.services set status='inactive' where id=p_id returning * into result;return to_jsonb(result);
end $$;
ALTER FUNCTION "public"."archive_service"("p_id" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."authorize_android_live_push_dispatch"("p_secret" "text") RETURNS boolean
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.android_live_push_dispatch_secret(p_secret);$$;
ALTER FUNCTION "public"."authorize_android_live_push_dispatch"("p_secret" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."barber_availability"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$ select private.availability_api(p_action,p_data); $$;
ALTER FUNCTION "public"."barber_availability"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."begin_admin_password_reset"("p_actor" "uuid", "p_target" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor_role text; target_role text; guard_id uuid;
begin
  if p_actor is null or p_target is null or p_actor = p_target then
    raise exception 'Invalid account selection';
  end if;
  -- Lock both users in a stable order. A concurrent role update must either
  -- finish before our recheck or encounter the persistent guard afterward.
  perform 1 from auth.users where id in (p_actor, p_target) order by id for update;
  select pg_catalog.lower(raw_app_meta_data ->> 'role') into actor_role from auth.users where id = p_actor;
  select pg_catalog.lower(raw_app_meta_data ->> 'role') into target_role from auth.users where id = p_target;
  if actor_role not in('admin','agent') or actor_role is null or target_role is null
     or target_role not in('manager','barber','customer')and not(actor_role='admin'and target_role='agent') then
    raise exception 'Account role is not eligible for reset';
  end if;
  if (select pg_catalog.count(*) from public.audit_logs where admin_user_id = p_actor
      and action_type = 'password_reset_requested' and created_at >= pg_catalog.now() - interval '1 hour') >= 10 then
    raise exception 'Password reset limit reached';
  end if;
  insert into private.admin_password_reset_guards(actor_id,target_id) values (p_actor,p_target) returning id into guard_id;
  insert into public.audit_logs(admin_user_id,target_user_id,action_type,target_entity_type,target_entity_id,metadata)
    values (p_actor,p_target,'password_reset_requested','user',p_target,'{"source":"admin_password_reset"}'::jsonb);
  return guard_id;
end;
$$;
ALTER FUNCTION "public"."begin_admin_password_reset"("p_actor" "uuid", "p_target" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."can_write_avatar_object"("object_name" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
 select auth.uid() is not null and private.live_staff_role() is not null
   and coalesce((select private.managed_barber_manager(b.branch_id) from public.barbers b
    where b.management_mode='managed' and b.id::text=left(split_part(object_name,'/',2),36)
     and split_part(object_name,'/',1)='barbers'),true)
 and object_name ~ '^(branches|barbers|profiles)/[0-9a-f-]{36}-[0-9]+\.(jpg|jpeg|png|webp|gif)$'
 and (private.live_staff_role()='admin'
  or split_part(object_name,'/',1)='profiles' and left(split_part(object_name,'/',2),36)=auth.uid()::text and private.live_staff_role() in ('manager','barber')
  or private.live_staff_role()='manager' and (
    split_part(object_name,'/',1)='branches' and exists(select 1 from public.branches b where b.id::text=left(split_part(object_name,'/',2),36) and b.manager_id=auth.uid())
    or split_part(object_name,'/',1)='barbers' and exists(select 1 from public.barbers b join public.branches s on s.id=b.branch_id where b.id::text=left(split_part(object_name,'/',2),36) and s.manager_id=auth.uid()))
  or private.live_staff_role()='barber' and split_part(object_name,'/',1)='barbers' and exists(select 1 from public.barbers where id::text=left(split_part(object_name,'/',2),36) and user_id=auth.uid()));
$_$;
ALTER FUNCTION "public"."can_write_avatar_object"("object_name" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."cancel_booking_reminder"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status != 'cancelled' THEN
    UPDATE booking_reminders
    SET status = 'cancelled'
    WHERE booking_id = NEW.id AND status = 'pending';
  END IF;
  
  RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."cancel_booking_reminder"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."check_auth_rate_limit"("p_identifier" "text", "p_max_attempts" integer DEFAULT 5, "p_window_seconds" integer DEFAULT 60, "p_lockout_seconds" integer DEFAULT 300) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
  v_record auth_rate_limits%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_window_start TIMESTAMPTZ;
  v_retry_after INTEGER;
BEGIN
  -- Get or create rate limit record
  SELECT * INTO v_record FROM auth_rate_limits WHERE identifier = p_identifier FOR UPDATE;
  
  IF NOT FOUND THEN
    -- First attempt for this identifier
    INSERT INTO auth_rate_limits (identifier, attempt_count, first_attempt_at, updated_at)
    VALUES (p_identifier, 1, v_now, v_now);
    
    RETURN jsonb_build_object(
      'allowed', true,
      'retryAfter', 0,
      'remaining', p_max_attempts - 1
    );
  END IF;
  
  -- Check if currently locked out
  IF v_record.locked_until IS NOT NULL AND v_record.locked_until > v_now THEN
    v_retry_after := EXTRACT(EPOCH FROM (v_record.locked_until - v_now))::INTEGER;
    RETURN jsonb_build_object(
      'allowed', false,
      'retryAfter', v_retry_after,
      'remaining', 0
    );
  END IF;
  
  -- Check if window has expired (reset counter)
  v_window_start := v_now - (p_window_seconds || ' seconds')::INTERVAL;
  IF v_record.first_attempt_at < v_window_start THEN
    -- Reset the counter
    UPDATE auth_rate_limits 
    SET attempt_count = 1, first_attempt_at = v_now, locked_until = NULL, updated_at = v_now
    WHERE identifier = p_identifier;
    
    RETURN jsonb_build_object(
      'allowed', true,
      'retryAfter', 0,
      'remaining', p_max_attempts - 1
    );
  END IF;
  
  -- Increment counter
  IF v_record.attempt_count >= p_max_attempts THEN
    -- Lock out the user
    UPDATE auth_rate_limits 
    SET locked_until = v_now + (p_lockout_seconds || ' seconds')::INTERVAL, updated_at = v_now
    WHERE identifier = p_identifier;
    
    RETURN jsonb_build_object(
      'allowed', false,
      'retryAfter', p_lockout_seconds,
      'remaining', 0
    );
  END IF;
  
  -- Allow the attempt, increment counter
  UPDATE auth_rate_limits 
  SET attempt_count = attempt_count + 1, updated_at = v_now
  WHERE identifier = p_identifier;
  
  RETURN jsonb_build_object(
    'allowed', true,
    'retryAfter', 0,
    'remaining', p_max_attempts - v_record.attempt_count - 1
  );
END;
$$;
ALTER FUNCTION "public"."check_auth_rate_limit"("p_identifier" "text", "p_max_attempts" integer, "p_window_seconds" integer, "p_lockout_seconds" integer) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."check_booking_conflict"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  conflict_count INTEGER;
  new_end_time TIME;
  existing_start TIME;
  existing_end TIME;
BEGIN
  -- Calculate end time for the new booking
  new_end_time := NEW.time + (NEW.duration * INTERVAL '1 minute');
  
  -- Check for overlapping bookings for the same barber on the same date
  SELECT COUNT(*) INTO conflict_count
  FROM bookings
  WHERE barber_id = NEW.barber_id
    AND date = NEW.date
    AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    AND status NOT IN ('cancelled', 'no_show')
    AND (
      -- New booking starts during an existing booking
      (NEW.time >= time AND NEW.time < time + (duration * INTERVAL '1 minute'))
      OR
      -- New booking ends during an existing booking
      (new_end_time > time AND new_end_time <= time + (duration * INTERVAL '1 minute'))
      OR
      -- New booking completely contains an existing booking
      (NEW.time <= time AND new_end_time >= time + (duration * INTERVAL '1 minute'))
    );
  
  IF conflict_count > 0 THEN
    RAISE EXCEPTION 'Booking conflict: This time slot overlaps with an existing booking for this barber'
      USING ERRCODE = 'P0001';
  END IF;
  
  RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."check_booking_conflict"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."cleanup_old_notifications"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
    DELETE FROM public.notifications
    WHERE is_read = true
      AND created_at < NOW() - INTERVAL '30 days';
    
    DELETE FROM public.notifications
    WHERE created_at < NOW() - INTERVAL '90 days';
END;
$$;
ALTER FUNCTION "public"."cleanup_old_notifications"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."cleanup_old_notifications"("retention_days" integer DEFAULT 30, "batch_size" integer DEFAULT 1000) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  total_deleted INTEGER := 0;
  batch_deleted INTEGER;
  cutoff_date TIMESTAMPTZ;
BEGIN
  cutoff_date := NOW() - (retention_days || ' days')::INTERVAL;

  LOOP
    WITH deleted AS (
      DELETE FROM public.notifications
      WHERE id IN (
        SELECT id FROM public.notifications
        WHERE created_at < cutoff_date
        LIMIT batch_size
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id
    )
    SELECT COUNT(*) INTO batch_deleted FROM deleted;

    total_deleted := total_deleted + batch_deleted;
    EXIT WHEN batch_deleted = 0;
    PERFORM pg_sleep(0.1);
  END LOOP;

  RAISE NOTICE 'Notification cleanup completed: % notifications deleted (older than %)',
    total_deleted, cutoff_date;

  RETURN total_deleted;
END;
$$;
ALTER FUNCTION "public"."cleanup_old_notifications"("retention_days" integer, "batch_size" integer) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."configure_android_live_push"("p_data" "jsonb") RETURNS boolean
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.android_live_push_configure(p_data);$$;
ALTER FUNCTION "public"."configure_android_live_push"("p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."configure_customer_booking_email"("p_enabled" boolean, "p_api_url" "text", "p_secret" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare secret_id uuid;
begin
 if p_enabled is null or p_api_url not in ('https://qvkucvcjmojjbphlzlks.supabase.co','https://srv1073968.hstgr.cloud')
   or p_secret is null or p_secret !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_REQUEST';end if;
 select id into secret_id from vault.secrets where name='customer_booking_email_dispatch';
 if found then perform vault.update_secret(secret_id,p_secret);else perform vault.create_secret(p_secret,'customer_booking_email_dispatch');end if;
 insert into private.customer_booking_email_runtime(singleton,enabled,api_url)values(true,p_enabled,p_api_url)
 on conflict(singleton)do update set enabled=excluded.enabled,api_url=excluded.api_url,
 enabled_since=case when not customer_booking_email_runtime.enabled and excluded.enabled then clock_timestamp()else customer_booking_email_runtime.enabled_since end;
 return true;
end $_$;
ALTER FUNCTION "public"."configure_customer_booking_email"("p_enabled" boolean, "p_api_url" "text", "p_secret" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."configure_customer_checkout_policy"("p_policy" "text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_policy is null or p_policy not in ('standard','email_only') then raise exception 'INVALID_REQUEST'; end if;
  update private.customer_checkout_runtime set policy=p_policy,updated_at=clock_timestamp() where singleton;
  if not found then raise exception 'UNAVAILABLE'; end if;
  return p_policy;
end $$;
ALTER FUNCTION "public"."configure_customer_checkout_policy"("p_policy" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."configure_customer_deletion"("p_environment" "text", "p_enabled" boolean DEFAULT false, "p_test_users" "uuid"[] DEFAULT '{}'::"uuid"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare cfg private.customer_deletion_runtime%rowtype;ids uuid[]:=coalesce(p_test_users,'{}');target text;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role'then raise exception 'FORBIDDEN'using errcode='42501';end if;
 select *into cfg from private.customer_deletion_runtime where singleton for update;
 if p_enabled is null or p_environment not in('cloud-test','production')or p_environment is distinct from cfg.deployment_environment then raise exception 'INVALID_ENVIRONMENT';end if;
 if not p_enabled and exists(select 1 from private.customer_deletion_jobs where state='cleanup_pending')then raise exception 'DELETION_CLEANUP_PENDING';end if;
 if cardinality(ids)>100 then raise exception 'INVALID_REQUEST';end if;
 if p_environment='cloud-test'then
  if exists(select 1 from unnest(ids)x where not exists(select 1 from auth.users where id=x and raw_app_meta_data->>'deletion_qa'='true'and email like'%@example.test'))then raise exception 'TEST_ACCOUNT_ONLY';end if;
  target:='https://qvkucvcjmojjbphlzlks.supabase.co/functions/v1/customer-account-deletion';
 else
  if cardinality(ids)>0 then raise exception 'INVALID_REQUEST';end if;
  target:='https://srv1073968.hstgr.cloud/functions/v1/customer-account-deletion';
 end if;
 update private.customer_deletion_runtime set function_url=case when p_enabled then target else null end,
   test_mode=p_environment='cloud-test',allowed_test_users=ids where singleton;
 return public.customer_deletion_runtime_configuration();
end $$;
ALTER FUNCTION "public"."configure_customer_deletion"("p_environment" "text", "p_enabled" boolean, "p_test_users" "uuid"[]) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."configure_customer_push"("p_config" "jsonb", "p_dispatch_secret" "text") RETURNS boolean
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select private.configure_customer_push(p_config,p_dispatch_secret);
$$;
ALTER FUNCTION "public"."configure_customer_push"("p_config" "jsonb", "p_dispatch_secret" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."configure_customer_push_credential"("p_environment" "text", "p_config" "jsonb") RETURNS boolean
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.configure_customer_push_credential(p_environment,p_config);$$;
ALTER FUNCTION "public"."configure_customer_push_credential"("p_environment" "text", "p_config" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."configure_customer_push_runtime"("p_api_url" "text", "p_topic" "text", "p_environments" "text"[]) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
 insert into private.customer_push_runtime(singleton,api_url,topic,environments) values(true,p_api_url,p_topic,p_environments)
 on conflict(singleton) do update set api_url=excluded.api_url,topic=excluded.topic,environments=excluded.environments;
 return true;
end $$;
ALTER FUNCTION "public"."configure_customer_push_runtime"("p_api_url" "text", "p_topic" "text", "p_environments" "text"[]) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."confirm_pending_booking"("p_booking_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare b public.bookings%rowtype; actor text:=private.live_staff_role(); contact jsonb;
begin
 if actor is null then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 select * into b from public.bookings where id=p_booking_id for update;
 if b.id is null or not (actor='admin' or actor='manager' and exists(select 1 from public.branches where id=b.branch_id and manager_id=auth.uid())
  or actor='barber' and exists(select 1 from public.barbers where id=b.barber_id and user_id=auth.uid() and not manager_chair)) then
  raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if b.status<>'pending' then raise exception 'BOOKING_NOT_PENDING';end if;
 if b.date+b.time <= (clock_timestamp() at time zone 'Asia/Kuwait') then raise exception 'BOOKING_ALREADY_STARTED';end if;
 update public.bookings set status='confirmed',modified_by_type=actor,modified_by_user_id=auth.uid() where id=b.id returning * into b;
 select jsonb_build_object('id',id,'name',name,'country_code',country_code,'phone',phone) into contact from public.customers where id=b.customer_id;
 return to_jsonb(b)||jsonb_build_object('customer',contact);
end $$;
ALTER FUNCTION "public"."confirm_pending_booking"("p_booking_id" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."correct_registration_email"("p_email" "text", "p_new_email" "text", "p_password" "text", "p_audience" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare person auth.users%rowtype; old_address text:=lower(trim(p_email));
begin
  if auth.role() is distinct from 'service_role' then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  if coalesce(p_audience,'') not in ('customer','team') or length(coalesce(p_password,''))<8 or octet_length(p_password)>72 then raise exception 'REGISTRATION_CANNOT_CORRECT'; end if;
  select * into person from auth.users where lower(email)=old_address and deleted_at is null for update;
  -- Recover safely from a lost response after a successful correction.
  if person.id is null then
    select u.* into person from auth.users u join private.account_email_changes e on e.user_id=u.id
      where e.old_email=old_address and e.new_email=lower(trim(p_new_email)) and e.kind='registration_correction'
        and e.created_at>now()-interval '10 minutes' and u.email=e.new_email and u.deleted_at is null
      order by e.created_at desc limit 1 for update of u;
  end if;
  if person.id is null or person.email_confirmed_at is not null or (person.banned_until is not null and person.banned_until>now())
    or coalesce(person.encrypted_password,'')='' or extensions.crypt(p_password,person.encrypted_password) is distinct from person.encrypted_password
    or not exists(select 1 from auth.identities where user_id=person.id and provider='email')
    or (p_audience='customer' and coalesce(person.raw_app_meta_data->>'role','')<>'customer')
    or (p_audience='team' and coalesce(person.raw_app_meta_data->>'role','') not in ('manager','barber','agent')) then
    raise exception 'REGISTRATION_CANNOT_CORRECT';
  end if;
  if lower(person.email)=lower(trim(p_new_email)) then return jsonb_build_object('id',person.id,'email',person.email,'verified',false); end if;
  return private.write_account_email(person.id,p_new_email,null,'registration_correction','Registrant corrected an unverified address');
end;
$$;
ALTER FUNCTION "public"."correct_registration_email"("p_email" "text", "p_new_email" "text", "p_password" "text", "p_audience" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."count_users_by_role"("role_filter" "text") RETURNS bigint
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  result bigint;
begin
  if not public.is_admin() then
    raise insufficient_privilege using message = 'Administrator role required';
  end if;

  select count(*) into result
  from auth.users
  where raw_app_meta_data ->> 'role' = role_filter;
  return result;
end;
$$;
ALTER FUNCTION "public"."count_users_by_role"("role_filter" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."create_booking_reminder"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
  booking_datetime TIMESTAMPTZ;
  reminder_time TIMESTAMPTZ;
BEGIN
  -- Only create reminder for confirmed bookings
  IF NEW.status IN ('pending', 'confirmed') THEN
    -- Combine date and time to get full timestamp (Kuwait timezone)
    booking_datetime := (NEW.date || ' ' || NEW.time)::TIMESTAMP AT TIME ZONE 'Asia/Kuwait';
    
    -- Schedule reminder 1 hour before
    reminder_time := booking_datetime - INTERVAL '1 hour';
    
    -- Only create reminder if it's in the future
    IF reminder_time > now() THEN
      INSERT INTO booking_reminders (booking_id, scheduled_at)
      VALUES (NEW.id, reminder_time)
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."create_booking_reminder"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."create_managed_barber"("p_shop" "uuid", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare b public.barbers%rowtype; ids uuid[]; profile_id uuid:=coalesce(nullif(p_data->>'id','')::uuid,gen_random_uuid());
begin
 if private.managed_barber_manager(p_shop) is not true then
  raise exception 'NOT_AUTHORIZED' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('managed-barber:'||profile_id::text,0));
 select * into b from public.barbers where id=profile_id;
 if b.id is not null then
  if b.branch_id<>p_shop or b.management_mode<>'managed' then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
  return to_jsonb(b);
 end if;
 if jsonb_typeof(p_data) is distinct from 'object' or length(trim(coalesce(p_data->>'name',''))) not between 2 and 120
  or length(coalesce(p_data->>'name_ar',''))>120 then raise exception 'INVALID_NAME';end if;
 if p_data ? 'service_ids' and jsonb_typeof(p_data->'service_ids')<>'array' then raise exception 'INVALID_SERVICE_ASSIGNMENT';end if;
 ids:=array(select jsonb_array_elements_text(coalesce(p_data->'service_ids','[]'))::uuid);
 if cardinality(ids)>200 or cardinality(ids)<>(select count(distinct id) from unnest(ids) id) or exists(
  select 1 from unnest(ids) x(id) left join public.services s on s.id=x.id where s.id is null or s.branch_id<>p_shop or s.status<>'active'
 ) then raise exception 'INVALID_SERVICE_ASSIGNMENT';end if;
 insert into public.barbers(id,branch_id,name,name_ar,country_code,phone,status,service_ids,management_mode,invite_status,availability,availability_approved_at)
 values(profile_id,p_shop,trim(p_data->>'name'),coalesce(p_data->>'name_ar',''),coalesce(p_data->>'country_code','+965'),nullif(trim(p_data->>'phone'),''),'inactive',ids,'managed','managed','{}',null)
 returning * into b;
 return to_jsonb(b);
end $$;
ALTER FUNCTION "public"."create_managed_barber"("p_shop" "uuid", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_account_api"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if p_action='email-reset-guard' then raise exception 'PASSWORD_PROOF_REQUIRED'; end if;
  return (
select case
    when p_action='bookings' then coalesce((
      select jsonb_agg(item || jsonb_build_object(
        'location_url', br.location_url,'package',case when b.package_offer_id is null then null else private.package_history_terms(b.id) end, 'shop_address',br.address,'person_name',b.person_name,'group_id',b.group_id,
        'cancellation_cutoff', case when item->>'status' in ('confirmed','pending')
          then ((b.date+b.time) at time zone 'Asia/Kuwait')-make_interval(mins=>b.cancel_notice_minutes) end,
        'reschedule_cutoff', case when item->>'status' in ('confirmed','pending')
          then ((b.date+b.time) at time zone 'Asia/Kuwait')-make_interval(mins=>b.reschedule_notice_minutes) end,
        'cancelled_at',case when b.status='cancelled' then coalesce(b.cancelled_at,
          case when b.staff_cancellation->>'at' ~ '^\d{4}-\d{2}-\d{2}T' then (b.staff_cancellation->>'at')::timestamptz end,b.updated_at,b.created_at) end,
        'staff_cancellation', case when item->>'status'='cancelled' and b.staff_cancellation is not null
          then b.staff_cancellation - 'user_id' end
      ) order by ordinal)
      from jsonb_array_elements(private.customer_booking_ratings_api(p_action,p_data)) with ordinality as history(item,ordinal)
      join public.bookings b on b.id=(item->>'id')::uuid
      left join public.branches br on br.id=(item->>'branch_id')::uuid
    ),'[]'::jsonb)
    when p_action='rate-booking' then private.customer_booking_ratings_api(p_action,p_data)
    when p_action in ('appointment-slots','reschedule-booking','cancel-booking') then private.customer_appointment_api(p_action,p_data)
    else private.customer_account_api(p_action,p_data)
  end
  );
end;
$$;
ALTER FUNCTION "public"."customer_account_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_android_live_push_api"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.android_live_push_api(p_action,p_data);$$;
ALTER FUNCTION "public"."customer_android_live_push_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_android_live_push_dispatch"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.android_live_push_dispatch(p_action,p_data);$$;
ALTER FUNCTION "public"."customer_android_live_push_dispatch"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_announcement_api"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select private.customer_announcement_api(p_action,p_data);$$;
ALTER FUNCTION "public"."customer_announcement_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_bookable_barbers"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$select coalesce(array_agg(id),'{}')from public.barbers b where private.billing_provider_available(b)and private.billing_shop_access(b.branch_id,false);$$;
ALTER FUNCTION "public"."customer_bookable_barbers"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_bookable_shops"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$select coalesce(array_agg(id),'{}')from public.branches where private.billing_shop_access(id,false);$$;
ALTER FUNCTION "public"."customer_bookable_shops"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_booking"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  v_barber public.barbers%rowtype;
  v_branch public.branches%rowtype;
  v_booking public.bookings%rowtype;
  v_services uuid[];
  v_date date;
  v_time time;
  v_today date := (current_timestamp at time zone 'Asia/Kuwait')::date;
  v_day text;
  v_schedule jsonb;
  v_hours jsonb;
  v_start time;
  v_end time;
  v_duration integer;
  v_price numeric;
  v_package jsonb;
  v_count integer;
  v_slots jsonb := '[]'::jsonb;
  v_customer uuid;
  v_id uuid;
  v_phone text;
  v_code text;
  v_name text;
  v_email text;
  v_email_guest boolean;
  v_email_account boolean := false;
begin
  if p_action not in ('slots', 'book', 'appointment-slots') or p_action is null then
    raise exception 'INVALID_REQUEST';
  end if;
  if p_action = 'book' then
    v_id := (p_data ->> 'id')::uuid;
    v_phone := nullif(p_data ->> 'phone','');
    v_email_guest := p_data->>'guest_contact'='email' and nullif(p_data->>'account_user_id','') is null;
    v_email := lower(btrim(p_data->>'email'));
    v_email_account := public.customer_checkout_policy()='email_only' and nullif(p_data->>'account_user_id','') is not null;
    if v_email_account then
      -- Live canonical ownership is mandatory, including for an idempotent retry.
      v_customer:=private.resolve_booking_customer((p_data->>'account_user_id')::uuid,(p_data->>'session_id')::uuid);
      v_email:=private.customer_checkout_email((p_data->>'account_user_id')::uuid,(p_data->>'session_id')::uuid);
      if v_email is null or length(v_email)>254 or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$' then raise exception 'EMAIL_REQUIRED';end if;
    end if;
    v_code := p_data ->> 'country_code';
    v_name := trim(p_data ->> 'name');
    if v_id is null or v_name is null or length(v_name) not between 2 and 120
       or v_code is null or v_code not in ('+965','+966','+971','+973','+974','+968')
       or (coalesce(v_email_guest,false) and (v_email is null or length(v_email)>254 or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$'))
       or (not coalesce(v_email_guest,false) and not v_email_account and v_phone is null)
       or (v_phone is not null and v_phone !~ '^[0-9]{8,9}$')
       or length(coalesce(p_data ->> 'notes', '')) > 500 then
      raise exception 'INVALID_REQUEST';
    end if;
    -- Serializes retries of the same verified booking, even across barbers.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_id::text, 0));
    select * into v_booking from public.bookings where id = v_id;
    if found then
      if not exists (select 1 from public.customers where id = v_booking.customer_id
        and country_code = v_code and (case when coalesce(v_email_guest,false)
          then coalesce(booking_contact_phone,phone) else phone end) is not distinct from v_phone
        and (not coalesce(v_email_guest,false) or lower(email)=v_email)) then
        raise exception 'INVALID_REQUEST';
      end if;
    end if;
  end if;
  if v_booking.id is null then
    select * into v_barber from public.barbers where id = (p_data ->> 'barber_id')::uuid
      and status = 'active' for share;
    select * into v_branch from public.branches where id = v_barber.branch_id and status = 'active' and (publication_state = 'published' or p_action='appointment-slots') for share;
    if p_action<>'appointment-slots' and v_branch.id is not null and(not private.billing_shop_access(v_branch.id,false)or not private.billing_provider_available(v_barber)) then raise exception 'BILLING_BOOKING_UNAVAILABLE';end if;
    if v_barber.id is null or v_branch.id is null
       or v_branch.id is distinct from (p_data ->> 'branch_id')::uuid then
      raise exception 'INVALID_SELECTION';
    end if;
    select array_agg(value::uuid) into v_services
      from jsonb_array_elements_text(p_data -> 'service_ids');
    if coalesce(cardinality(v_services), 0) not between 1 and 10
       or not v_services <@ coalesce(v_barber.service_ids, '{}'::uuid[])
       or cardinality(v_services) <> (select count(distinct x) from unnest(v_services) x) then
      raise exception 'INVALID_SELECTION';
    end if;
    select count(*), sum(private.service_duration(v_barber.id,id,duration)), sum(price) into v_count, v_duration, v_price
      from public.services where id = any(v_services) and branch_id = v_branch.id and status = 'active';
    if p_action='book' and p_data->>'expected_duration' is not null and (p_data->>'expected_duration')::integer is distinct from v_duration and nullif(p_data->>'package_offer_id','') is null then raise exception 'PRICE_CHANGED';end if;
 if v_count <> cardinality(v_services) or v_duration not between 5 and 480 or v_price < 0 then
      raise exception 'INVALID_SELECTION';
    end if;
    if nullif(p_data->>'package_offer_id','') is not null and p_action<>'appointment-slots' then
      v_package:=private.package_quote(v_branch.id,v_barber.id,(p_data->>'package_offer_id')::uuid,v_services,(p_data->>'date')::date);
      v_duration:=(v_package->>'duration')::integer;v_price:=(v_package->>'price')::numeric;
      if p_action='book' and ((p_data->'package_quote'->>'price')::numeric is distinct from v_price or (p_data->'package_quote'->>'duration')::integer is distinct from v_duration) then raise exception 'PACKAGE_CHANGED';end if;
    end if;
    -- Only the authenticated appointment manager supplies this internal action.
    if p_action='appointment-slots' then
      v_duration := (p_data->>'booked_duration')::integer;
      v_price := (p_data->>'booked_price')::numeric;
      if v_duration is null or v_duration not between 5 and 480 then
        raise exception 'INVALID_SELECTION';
      end if;
    end if;
    v_date := (p_data ->> 'date')::date;
    if v_date is null or v_date < v_today or v_date > v_today + v_barber.max_booking_days then
      raise exception 'INVALID_DATE';
    end if;
    v_day := lower(trim(to_char(v_date, 'Day')));
    v_schedule := v_barber.availability -> v_day;
    v_hours := v_branch.working_hours -> v_day;
    if coalesce((v_schedule ->> 'enabled')::boolean, (v_schedule ->> 'available')::boolean, false)
       and not coalesce((v_hours ->> 'closed')::boolean, false)
       and not exists (
         select 1 from jsonb_array_elements(coalesce(v_barber.vacations, '[]')) x
         where v_date between (x ->> 'startDate')::date and (x ->> 'endDate')::date
       ) then
      v_start := greatest((v_schedule ->> 'start')::time, (v_hours ->> 'open')::time);
      v_end := least((v_schedule ->> 'end')::time, (v_hours ->> 'close')::time);
      if v_start is not null and v_end is not null and v_end > v_start
         and v_hours ->> 'open' is not null and v_hours ->> 'close' is not null then
        select coalesce(jsonb_agg(to_char(v_date + w.start_time, 'HH24:MI') order by w.start_time), '[]'::jsonb) into v_slots
        from private.booking_start_windows(v_barber.id, v_date, '00:00'::time, '23:59'::time,
          case when p_action='appointment-slots' then (p_data->>'exclude_booking_id')::uuid else null end) w
        where w.free_minutes >= v_duration;
      end if;
    end if;
    if p_action in ('slots','appointment-slots') then
      return jsonb_build_object('slots', v_slots, 'duration', v_duration, 'price', v_price,
        'package',v_package->'package','package_quote',case when v_package is null then null else jsonb_build_object('price',v_price,'duration',v_duration) end,'today', v_today, 'last_date', v_today + v_barber.max_booking_days,
        'confirmation_required',not v_barber.auto_confirm_bookings,'booking_policy',public.shop_booking_policy(v_branch.id));
    end if;
    v_time := (p_data ->> 'time')::time;
    if v_time is null or not v_slots ? to_char(v_date + v_time, 'HH24:MI') then
      raise exception 'SLOT_UNAVAILABLE';
    end if;
    if nullif(p_data->>'account_user_id','') is not null then
      v_customer:=private.resolve_booking_customer((p_data->>'account_user_id')::uuid,(p_data->>'session_id')::uuid);
      if not exists(select 1 from public.customers where id=v_customer and phone is not distinct from v_phone and country_code=v_code) then raise exception 'INVALID_REQUEST'; end if;
    elsif coalesce(v_email_guest,false) then
      -- Unverified contact details never select or edit an existing person.
      insert into public.customers(name,country_code,booking_contact_phone,email,preferred_branch_id,preferred_barber_id,created_by_type)
        values(v_name,v_code,v_phone,v_email,v_branch.id,v_barber.id,'customer') returning id into v_customer;
    else
      -- Guests reuse a contact without editing it or acquiring its history.
      insert into public.customers(name,country_code,phone,preferred_branch_id,preferred_barber_id,created_by_type)
        values(v_name,v_code,v_phone,v_branch.id,v_barber.id,'customer') on conflict(country_code,phone) do nothing;
      select id into v_customer from public.customers where country_code=v_code and phone=v_phone and status='active';
      if v_customer is null then raise exception 'BOOKING_UNAVAILABLE'; end if;
    end if;
    insert into public.bookings (id, branch_id, barber_id, service_ids, customer_id, date, time,
      duration, price, status, notes, added_by_type,package_offer_id)
    values (v_id, v_branch.id, v_barber.id, v_services, v_customer, v_date, v_time,
      v_duration, v_price, case when v_barber.auto_confirm_bookings then 'confirmed' else 'pending' end, nullif(trim(p_data ->> 'notes'), ''), 'customer',nullif(p_data->>'package_offer_id','')::uuid) returning * into v_booking;
    if p_data ? 'booking_policy' and p_data->'booking_policy' is distinct from jsonb_build_object(
      'cancel_minutes',v_booking.cancel_notice_minutes,'reschedule_minutes',v_booking.reschedule_notice_minutes
    ) then raise exception 'BOOKING_POLICY_CHANGED'; end if;
  end if;
  if p_action='book' and (coalesce(v_email_guest,false) or nullif(p_data->>'account_user_id','') is not null) then
    insert into private.customer_booking_email_context(booking_id,customer_id,guest,language)
      values(v_booking.id,v_booking.customer_id,coalesce(v_email_guest,false),case when p_data->>'language'='ar' then 'ar' else 'en' end) on conflict(booking_id) do nothing;
  end if;
  if p_action = 'book' and nullif(p_data->>'account_user_id','') is not null then
    perform private.record_customer_booking_owner(v_booking.id, (p_data->>'account_user_id')::uuid, (p_data->>'session_id')::uuid);
  end if;
  return (
    select jsonb_build_object('id', b.id, 'reference', upper(left(replace(b.id::text, '-', ''), 10)),
      'date', b.date, 'time', to_char(b.date + b.time, 'HH24:MI'), 'duration', b.duration, 'price', b.price,
      'package',b.package_snapshot,'status', b.status, 'branch_name', br.name, 'branch_name_ar', br.name_ar,
      'barber_name', ba.name, 'barber_name_ar', ba.name_ar, 'address', br.address,
      'location_url', br.location_url, 'service_names', (select jsonb_agg(jsonb_build_object('name', x->>'name', 'name_ar', x->>'name_ar'))
        from jsonb_array_elements(b.service_snapshot) x))
    from public.bookings b join public.branches br on br.id = b.branch_id
      join public.barbers ba on ba.id = b.barber_id where b.id = v_booking.id
  );
end;
$_$;
ALTER FUNCTION "public"."customer_booking"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_booking_discovery"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$select private.customer_booking_discovery(p_action,p_data);$$;
ALTER FUNCTION "public"."customer_booking_discovery"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_booking_email_claim"("p_limit" integer DEFAULT 10) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare result jsonb;
begin
 update private.customer_booking_email_jobs set state='cancelled',leased_until=null where state in('pending','sending')and not private.customer_booking_email_allowed(id);
 update private.customer_booking_email_jobs set state='failed',last_error='AttemptsExhausted',leased_until=null where state='sending'and attempts>=6 and leased_until<now();
 with candidates as(
  select id from private.customer_booking_email_jobs where
   (state='pending'and available_at<=now()or state='sending'and leased_until<now())and attempts<6
   order by available_at for update skip locked limit greatest(1,least(p_limit,10))
 ),leased as(
  update private.customer_booking_email_jobs j set state='sending',attempts=attempts+1,lease_id=gen_random_uuid(),leased_until=now()+interval '2 minutes',
   first_attempt_at=coalesce(first_attempt_at,now()),message=coalesce(message,private.customer_booking_email_message(booking_id))
   from candidates c where c.id=j.id returning j.*
 )select coalesce(jsonb_agg(jsonb_build_object('id',id,'lease',lease_id,'kind',kind,'message',message)),'[]')into result from leased;
 return result;
end $$;
ALTER FUNCTION "public"."customer_booking_email_claim"("p_limit" integer) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_booking_email_configuration"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select jsonb_build_object('enabled',r.enabled,'apiUrl',r.api_url,'secret',
  (select decrypted_secret from vault.decrypted_secrets where name='customer_booking_email_dispatch'))
 from private.customer_booking_email_runtime r where singleton;
$$;
ALTER FUNCTION "public"."customer_booking_email_configuration"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_booking_email_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_provider_id" "text" DEFAULT ''::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare job private.customer_booking_email_jobs;
begin
 select * into job from private.customer_booking_email_jobs where id=p_id and lease_id=p_lease and state='sending'for update;
 if not found then return false;end if;
 if p_status=200 then
  update private.customer_booking_email_jobs set state='sent',sent_at=now(),provider_id=left(p_provider_id,100),last_error=null,leased_until=null where id=p_id;
 elsif p_status=410 then
  update private.customer_booking_email_jobs set state='cancelled',leased_until=null where id=p_id;
 else
  update private.customer_booking_email_jobs set state=case when job.attempts>=6 or p_status in(400,401,403,409,422)then 'failed'else 'pending'end,
   available_at=now()+make_interval(secs=>least(3600,30*power(2,job.attempts)::integer)),last_error='HTTP_'||p_status,leased_until=null where id=p_id;
 end if;
 return true;
end $$;
ALTER FUNCTION "public"."customer_booking_email_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_provider_id" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_booking_email_validate"("p_id" "uuid", "p_lease" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select exists(select 1 from private.customer_booking_email_jobs where id=p_id and lease_id=p_lease and state='sending'and leased_until>now()
  and private.customer_booking_email_allowed(id));
$$;
ALTER FUNCTION "public"."customer_booking_email_validate"("p_id" "uuid", "p_lease" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_booking_share"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
 b public.bookings%rowtype;
 alias private.booking_share_aliases%rowtype;
 owner_id uuid;profile jsonb;account_id uuid;receipt jsonb;public_id text;resolved_booking uuid;captured jsonb;
begin
 if p_action is null or p_action not in('create','revoke','view','receipt')then raise exception 'INVALID_REQUEST';end if;
 if p_action='view'then
  if coalesce(p_data->>'hash','')!~'^[0-9a-f]{64}$'then raise exception 'LINK_UNAVAILABLE';end if;
  select * into alias from private.booking_share_aliases where token_hash=p_data->>'hash';
  if found then
   -- Alias-first lookup: a recorded revocation can never fall through.
   if alias.revoked_at is not null then raise exception 'LINK_UNAVAILABLE';end if;
   resolved_booking:=alias.booking_id;
  else
   if coalesce(p_data->>'token','')!~'^[0-9a-f]{64}$'
    or encode(extensions.digest(p_data->>'token','sha256'),'hex')is distinct from p_data->>'hash'then raise exception 'LINK_UNAVAILABLE';end if;
   select l.booking_id into resolved_booking from private.booking_public_links l where l.public_id=p_data->>'token';
  end if;
  captured:=private.booking_share_live(resolved_booking);
  if captured is null then raise exception 'LINK_UNAVAILABLE';end if;
  return captured;
 end if;
 select * into b from public.bookings where id=(p_data->>'booking_id')::uuid;
 if not found then raise exception 'LINK_UNAVAILABLE';end if;
 if p_action<>'receipt'then
  -- Only the gateway can call this RPC. The internal receipt action is never an
  -- HTTP action: customer-booking invokes it AFTER a validated booking/recovery.
  if b.customer_id is null then raise exception 'LINK_UNAVAILABLE';end if;
  select account_user_id into owner_id from private.customer_booking_owners where booking_id=b.id;
 -- Identities and signed-receipt fields are supplied only by the authenticated gateway.
 if nullif(p_data->>'user_id','') is not null then
  profile:=private.customer_account_api('profile',jsonb_build_object('user_id',p_data->>'user_id','session_id',p_data->>'session_id'));
  account_id:=(profile->>'id')::uuid;
  if account_id is null or owner_id is distinct from account_id then raise exception 'LINK_UNAVAILABLE';end if;
 else
  receipt:=p_data->'receipt';
  if receipt is null or owner_id is not null or receipt->>'id' is distinct from b.id::text
    or b.created_at+interval '1 hour'<=clock_timestamp()
    or not exists(select 1 from public.customers c where c.id=b.customer_id and c.status='active' and (
      (receipt->>'guest_contact'='email' and lower(c.email)=receipt->>'email'
        and exists(select 1 from private.customer_booking_email_context ctx where ctx.booking_id=b.id and ctx.customer_id=b.customer_id and ctx.guest))
      or (receipt->>'guest_contact' is distinct from 'email' and c.phone is not null and c.phone=receipt->>'phone' and c.country_code=receipt->>'country_code')
    )) then raise exception 'LINK_UNAVAILABLE';end if;
 end if;

  if p_action='revoke'then raise exception 'PERMANENT_LINK';end if;
 end if;
 select l.public_id into public_id from private.booking_public_links l where l.booking_id=b.id;
 if public_id is null then raise exception 'LINK_UNAVAILABLE';end if;
 return jsonb_build_object('publicId',public_id,'permanent',true,'sharingVersion',2);
end$_$;
ALTER FUNCTION "public"."customer_booking_share"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."customer_booking_share"("p_action" "text", "p_data" "jsonb") IS 'Service-only permanent live booking sharing; URL lookup requires current ownership or sealed guest receipt. Internal receipt lookup is called only after validated booking/recovery. Legacy revoked aliases never resolve.';
CREATE OR REPLACE FUNCTION "public"."customer_catalog_ratings"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with votes as (
    select b.branch_id, b.barber_id,
      coalesce(a.customer_id, b.customer_id) as customer_id,
      r.shop_rating, r.barber_rating
    from private.customer_booking_ratings r
    join public.bookings b on b.id=r.booking_id
    left join private.customer_booking_owners o on o.booking_id=b.id
    left join private.customer_accounts a on a.user_id=o.account_user_id
    where b.status='completed'
      and coalesce(a.customer_id, b.customer_id) is not null
  ), per_customer as (
    -- Give each customer equal weight, even if they rated several visits.
    select target.kind, target.id, v.customer_id, avg(target.score) as average
    from votes v
    cross join lateral (values
      ('shop', v.branch_id, v.shop_rating),
      ('barber', v.barber_id, v.barber_rating)
    ) as target(kind, id, score)
    where target.id is not null
    group by target.kind, target.id, v.customer_id
  ), per_target as (
    select kind, id, round(avg(average), 1) as average, count(*) as count
    from per_customer
    group by kind, id
  )
  select jsonb_build_object(
    'shops', coalesce(jsonb_object_agg(id, jsonb_build_object('average', average, 'count', count))
      filter (where kind='shop'), '{}'::jsonb),
    'barbers', coalesce(jsonb_object_agg(id, jsonb_build_object('average', average, 'count', count))
      filter (where kind='barber'), '{}'::jsonb)
  )
  from per_target;
$$;
ALTER FUNCTION "public"."customer_catalog_ratings"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_checkout_phone"("p_customer" "uuid", "p_country" "text", "p_phone" "text", "p_verified" boolean) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  contact public.customers%rowtype;
begin
  select * into contact from public.customers where id = p_customer for update;
  if not found then return false; end if;
  if not p_verified then
    return contact.phone is not distinct from p_phone and contact.country_code is not distinct from p_country
      and exists (select 1 from private.customer_phone_verifications where customer_id = p_customer);
  end if;
  if nullif(contact.phone, '') is null then
    update public.customers set phone = p_phone, country_code = p_country, updated_at = now()
      where id = p_customer;
  elsif contact.phone is distinct from p_phone or contact.country_code is distinct from p_country then
    return false;
  end if;
  insert into private.customer_phone_verifications(customer_id) values (p_customer)
    on conflict (customer_id) do update set verified_at = excluded.verified_at;
  return true;
end;
$$;
ALTER FUNCTION "public"."customer_checkout_phone"("p_customer" "uuid", "p_country" "text", "p_phone" "text", "p_verified" boolean) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_checkout_policy"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select policy from private.customer_checkout_runtime where singleton;
$$;
ALTER FUNCTION "public"."customer_checkout_policy"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_claim_booking"("p_booking" "uuid", "p_account" "uuid", "p_session" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare profile uuid; old_profile uuid;
begin
 select customer_id into old_profile from public.bookings where id=p_booking for update;
 if not found then raise exception 'INVALID_REQUEST';end if;
 if exists(select 1 from private.customer_booking_email_context where booking_id=p_booking and guest) then
  profile:=private.resolve_booking_customer(p_account,p_session);
  if not private.guest_booking_email_matches(old_profile,p_account)
    or exists(select 1 from private.customer_booking_owners where booking_id=p_booking and account_user_id<>p_account)
    then raise exception 'INVALID_REQUEST';end if;
  update public.bookings set customer_id=profile where id=p_booking and customer_id is distinct from profile;
 end if;
 perform private.record_customer_booking_owner(p_booking,p_account,p_session);
 return jsonb_build_object('saved',true);
end $$;
ALTER FUNCTION "public"."customer_claim_booking"("p_booking" "uuid", "p_account" "uuid", "p_session" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_deletion_runtime_configuration"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role'then raise exception 'FORBIDDEN'using errcode='42501';end if;
 return(select jsonb_build_object('deploymentEnvironment',deployment_environment,'testMode',test_mode,'functionUrl',function_url)
   from private.customer_deletion_runtime where singleton);
end $$;
ALTER FUNCTION "public"."customer_deletion_runtime_configuration"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_deletion_service"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    SET "statement_timeout" TO '40s'
    AS $_$
declare result jsonb; actor jsonb; j private.customer_deletion_jobs%rowtype; u uuid; s uuid; v_subject text; kind text; a private.customer_apple_attempts%rowtype; task private.customer_apple_tasks%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role'then raise exception 'FORBIDDEN'using errcode='42501';end if;
  if p_action in('apple-subject','apple-reserve','apple-store')then
    u:=(p_data->>'user_id')::uuid;s:=(p_data->>'session_id')::uuid;kind:=p_data->>'platform';
    if kind not in('ios','web')or kind is null then raise exception 'INVALID_REQUEST';end if;
    -- Same serialization fence used when credentials are frozen for deletion.
    perform pg_advisory_xact_lock(hashtextextended('apple-credential:'||u::text,0));
    if not public.customer_session_is_live(u,s)or not exists(select 1 from auth.users where id=u and raw_app_meta_data->>'role'in('customer','manager','barber'))then raise exception 'AUTH_REQUIRED';end if;
    if exists(select 1 from private.customer_deletion_runtime where singleton and test_mode)and(
      not exists(select 1 from private.customer_deletion_runtime where singleton and u=any(allowed_test_users))
      or not exists(select 1 from auth.users where id=u and raw_app_meta_data->>'deletion_qa'='true'and email like'%@example.test')
    )then raise exception 'TEST_ACCOUNT_ONLY';end if;
    -- No profile-creation dependency; linked work/admin responsibilities still deny.
    perform private.deletion_actor(u,s);
    select coalesce(nullif(identity_data->>'sub',''),provider_id)into v_subject from auth.identities where user_id=u and provider='apple';
    if v_subject is null then raise exception 'APPLE_PROOF_INVALID';end if;
    if p_action='apple-subject'then
      return jsonb_build_object('subject',v_subject,'registered',exists(select 1 from private.customer_apple_credentials where user_id=u and platform=kind and customer_apple_credentials.subject=v_subject));
    elsif p_action='apple-reserve'then
      if coalesce(p_data->>'proof_hash','')!~'^[0-9a-f]{64}$'then raise exception 'INVALID_REQUEST';end if;
      delete from private.customer_apple_attempts where created_at<clock_timestamp()-interval'1 day';
      if(select count(*)from private.customer_apple_attempts where user_id=u and created_at>clock_timestamp()-interval'1 hour')>=5 then raise exception 'RATE_LIMITED';end if;
      if exists(select 1 from private.customer_apple_attempts where proof_hash=p_data->>'proof_hash')then raise exception 'APPLE_PROOF_INVALID';end if;
      insert into private.customer_apple_attempts(user_id,session_id,platform,proof_hash)values(u,s,kind,p_data->>'proof_hash')returning *into a;
      return jsonb_build_object('attempt',a.id);
    else
      select *into a from private.customer_apple_attempts where id=(p_data->>'attempt')::uuid for update;
      if not found or a.user_id<>u or a.session_id<>s or a.platform<>kind or a.consumed or a.created_at<clock_timestamp()-interval'2 minutes'then raise exception 'APPLE_PROOF_INVALID';end if;
      if p_data->>'subject'is distinct from v_subject then raise exception 'APPLE_PROOF_INVALID';end if;
      if length(coalesce(p_data->>'cipher',''))not between 32 and 16384 or p_data->>'key_id'is distinct from'v1'then raise exception 'INVALID_REQUEST';end if;
      insert into private.customer_apple_credentials(user_id,platform,subject,cipher,key_id)values(u,kind,v_subject,p_data->>'cipher',p_data->>'key_id')
        on conflict(user_id,platform)do update set subject=excluded.subject,cipher=excluded.cipher,key_id=excluded.key_id,updated_at=clock_timestamp();
      update private.customer_apple_attempts set consumed=true where id=a.id;
      return jsonb_build_object('registered',true);
    end if;
  end if;
  if p_action='apple-complete'then
    select *into j from private.customer_deletion_jobs where id=(p_data->>'id')::uuid for update;
    if not found or j.state<>'cleanup_pending'or j.lease_id is distinct from(p_data->>'lease')::uuid or j.leased_until<=clock_timestamp()then return 'false'::jsonb;end if;
    delete from private.customer_apple_tasks where id=(p_data->>'task')::uuid and job_id=j.id returning *into task;
    return to_jsonb(found);
  end if;
  if p_action='confirm'then
    -- Lock the job before the same account fences to serialize retries.
    select *into j from private.customer_deletion_jobs where id=(p_data->>'id')::uuid for update;
    for u in select x from unnest(j.user_ids)x order by x loop
      perform pg_advisory_xact_lock(hashtextextended('apple-credential:'||u::text,0));
    end loop;
  elsif p_action='finish'then
    select *into j from private.customer_deletion_jobs where id=(p_data->>'id')::uuid for update;
    if j.lease_id is not distinct from(p_data->>'lease')::uuid and exists(select 1 from private.customer_apple_tasks where job_id=j.id)then raise exception 'CLEANUP_PENDING';end if;
  end if;
  result:=private.customer_deletion_base_v1(p_action,p_data);
  if p_action='preview'then
    actor:=private.deletion_actor((p_data->>'user_id')::uuid,(p_data->>'session_id')::uuid);
    return result||jsonb_build_object('appleRevocation',case when exists(select 1 from auth.identities i where i.user_id in(select value::uuid from jsonb_array_elements_text(actor->'userIds'))and i.provider='apple')and not exists(select 1 from auth.identities i where i.user_id in(select value::uuid from jsonb_array_elements_text(actor->'userIds'))and i.provider='apple'and not exists(select 1 from private.customer_apple_credentials c where c.user_id=i.user_id and c.subject=coalesce(nullif(i.identity_data->>'sub',''),i.provider_id)))then'registered'else'manual_required'end);
  end if;
  if p_action='confirm'and result->>'state'='cleanup_pending'then
    select *into j from private.customer_deletion_jobs where id=(result->>'id')::uuid for update;
    if not j.apple_prepared then
      insert into private.customer_apple_tasks(job_id,user_id,platform,subject,cipher,key_id)
        select j.id,c.user_id,c.platform,c.subject,c.cipher,c.key_id from private.customer_apple_credentials c where c.user_id=any(j.user_ids);
      update private.customer_deletion_jobs set apple_prepared=true,
        apple_manual=exists(select 1 from auth.identities i where i.user_id=any(j.user_ids)and i.provider='apple'and not exists(select 1 from private.customer_apple_credentials c where c.user_id=i.user_id and c.subject=coalesce(nullif(i.identity_data->>'sub',''),i.provider_id))),
        apple_token_count=(select count(*)from private.customer_apple_tasks where job_id=j.id)where id=j.id;
      delete from private.customer_apple_credentials where user_id=any(j.user_ids);
      delete from private.customer_apple_attempts where user_id=any(j.user_ids);
    end if;
  elsif p_action='claim'and result<>'null'::jsonb then
    return result||jsonb_build_object('appleTasks',(select coalesce(jsonb_agg(to_jsonb(t)),'[]')from private.customer_apple_tasks t where job_id=(result->>'id')::uuid));
  elsif p_action='status'then
    select *into j from private.customer_deletion_jobs where id=(result->>'id')::uuid;
    if j.parent_id is not null then select *into j from private.customer_deletion_jobs where id=j.parent_id;end if;
    return result||jsonb_build_object('appleManualRevocation',case when j.apple_prepared then j.apple_manual else 'apple'=any(j.providers)end,
      'appleRevocation',case when not'Apple'=any(j.providers)and not'apple'=any(j.providers)then'not_applicable'
        when exists(select 1 from private.customer_apple_tasks where job_id=j.id)then'pending'
        when not j.apple_prepared or j.apple_manual then'manual_required'
        when j.apple_token_count>0 then'revoked'else'manual_required'end);
  end if;
  return result;
end $_$;
ALTER FUNCTION "public"."customer_deletion_service"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_favourites_api"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ select private.customer_favourites_api(p_action,p_data); $$;
ALTER FUNCTION "public"."customer_favourites_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_group_booking"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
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
$_$;
ALTER FUNCTION "public"."customer_group_booking"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_native_email_api"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare r private.customer_native_email_requests;person auth.users;rid uuid:=nullif(p_data->>'request_id','')::uuid;delivery uuid;op uuid;secs integer;
begin
 if p_action='start' then
  if p_data->>'client' is distinct from 'android' or rid is null
   or coalesce(p_data->>'email','')='' or coalesce(p_data->>'native_challenge','')!~'^[A-Za-z0-9_-]{43}$'
   or nullif(p_data->>'native_state','')is null or nullif(p_data->>'pending_handle','')is null then raise exception 'INVALID_REQUEST';end if;
  select * into person from auth.users where id=nullif(p_data->>'user_id','')::uuid;
  if person.id is not null and(lower(person.email)is distinct from p_data->>'email' or person.raw_app_meta_data->>'role' is distinct from 'customer'
   or person.email_confirmed_at is not null or person.deleted_at is not null or person.banned_until>now())then raise exception 'INVALID_REQUEST';end if;
  -- Only this transient protocol's expired rows; no account, booking or other proof is removed.
  delete from private.customer_native_email_requests where id in(select id from private.customer_native_email_requests where expires_at<now()-interval '24 hours' order by expires_at limit 500);
  insert into private.customer_native_email_requests(id,client,user_id,email,native_state,native_challenge,pending_hash)
   values(rid,'android',person.id,lower(p_data->>'email'),(p_data->>'native_state')::uuid,p_data->>'native_challenge',encode(extensions.digest((p_data->>'pending_handle')::uuid::text,'sha256'),'hex'));
  return jsonb_build_object('success',true);
 end if;
 select * into r from private.customer_native_email_requests where id=rid for update;
 if r.id is null or r.expires_at<=clock_timestamp() then raise exception 'INVALID_CODE';end if;
 if p_action='delivery-failed' then
  if r.state='pending' then update private.customer_native_email_requests set state='failed',token_hash=null,delivery_hash=null where id=r.id;end if;
  return jsonb_build_object('success',true);
 end if;
 select * into person from auth.users where id=r.user_id for update;
 if p_action='ready' then
  if r.state<>'pending' then raise exception 'INVALID_CODE';end if;
  if r.user_id is not null and(person.id is null or person.raw_app_meta_data->>'role' is distinct from 'customer'
   or lower(person.email)is distinct from r.email or person.email_confirmed_at is not null or person.deleted_at is not null or person.banned_until>now())then raise exception 'INVALID_CODE';end if;
  update private.customer_native_email_requests set state='ready',token_hash=nullif(person.confirmation_token,'')where id=r.id;
  return jsonb_build_object('success',true);
 end if;
 if p_data->>'client' is distinct from r.client or nullif(p_data->>'native_state','')::uuid is distinct from r.native_state then raise exception 'INVALID_CODE';end if;
 secs:=greatest(0,floor(extract(epoch from(r.expires_at-clock_timestamp())))::integer);
 if p_action in('status','resend')then
  if r.pending_hash is distinct from encode(extensions.digest((p_data->>'pending_handle')::uuid::text,'sha256'),'hex')
   or p_data->>'native_challenge' is distinct from r.native_challenge then raise exception 'INVALID_CODE';end if;
  if p_action='status' then return jsonb_build_object('status',r.state,'expiresIn',secs,'email',r.email);end if;
  if r.state not in('ready','failed')or r.resends>=5 then raise exception 'INVALID_CODE';end if;
  if r.user_id is not null and(person.raw_app_meta_data->>'role' is distinct from 'customer' or person.email_confirmed_at is not null
   or lower(person.email)is distinct from r.email or person.deleted_at is not null or person.banned_until>now())then raise exception 'INVALID_CODE';end if;
  update private.customer_native_email_requests set state='pending',resends=resends+1,token_hash=null,delivery_hash=null,operation=null where id=r.id;
  return jsonb_build_object('email',r.email,'deliver',r.user_id is not null,'expiresIn',secs);
 end if;
 if p_action in('invalid-code','uncertain','verified')then
  if r.state<>'verifying' or r.operation is distinct from nullif(p_data->>'operation','')::uuid then raise exception 'INVALID_CODE';end if;
  if p_action='verified' then
   if nullif(p_data->>'user_id','')::uuid is distinct from r.user_id or person.raw_app_meta_data->>'role' is distinct from 'customer'
    or lower(person.email)is distinct from r.email or person.email_confirmed_at is null or person.deleted_at is not null or person.banned_until>now()
    or not public.customer_session_is_live(r.user_id,nullif(p_data->>'session_id','')::uuid)
    or not exists(select 1 from auth.sessions s join auth.mfa_amr_claims a on a.session_id=s.id where s.id=nullif(p_data->>'session_id','')::uuid
     and s.user_id=r.user_id and s.created_at>=r.created_at-interval '5 seconds'and s.created_at>now()-interval '1 minute'
     and a.authentication_method in('otp','email','signup','magiclink'))then raise exception 'INVALID_CODE';end if;
   update private.customer_native_email_requests set state='verified',token_hash=null,delivery_hash=null,operation=null where id=r.id;
  else
   update private.customer_native_email_requests set state=case when p_action='uncertain'or attempts>=10 then'failed'else'ready'end,operation=null where id=r.id;
  end if;
  return jsonb_build_object('success',true);
 end if;
 if r.state<>'ready' or r.user_id is null or r.token_hash is null or r.token_hash is distinct from person.confirmation_token
  or person.raw_app_meta_data->>'role' is distinct from 'customer' or lower(person.email)is distinct from r.email
  or person.email_confirmed_at is not null or person.deleted_at is not null or person.banned_until>now()then raise exception 'INVALID_CODE';end if;
 if p_action='delivery' then
  if p_data->>'token_hash' is distinct from r.token_hash then raise exception 'INVALID_CODE';end if;
  delivery:=gen_random_uuid();update private.customer_native_email_requests set delivery_hash=encode(extensions.digest(delivery::text,'sha256'),'hex')where id=r.id;
  return jsonb_build_object('deliveryToken',delivery);
 elsif p_action='reserve' then
  if p_data->>'native_challenge' is distinct from r.native_challenge or r.attempts>=10
   or(p_data?'delivery_token'and(r.delivery_hash is null or r.delivery_hash is distinct from encode(extensions.digest((p_data->>'delivery_token')::uuid::text,'sha256'),'hex')))then raise exception 'INVALID_CODE';end if;
  op:=gen_random_uuid();update private.customer_native_email_requests set state='verifying',operation=op,attempts=attempts+1,delivery_hash=null where id=r.id;
  return jsonb_build_object('userId',r.user_id,'email',r.email,'tokenHash',r.token_hash,'operation',op);
 end if;
 raise exception 'INVALID_REQUEST';
end$_$;
ALTER FUNCTION "public"."customer_native_email_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."customer_native_email_api"("p_action" "text", "p_data" "jsonb") IS 'Service-only Android native signup binding. Environment-gated activation; device verifier and provider OTP are both required. No browser session handoff.';
CREATE OR REPLACE FUNCTION "public"."customer_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date" DEFAULT NULL::"date") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select case when exists(select 1 from public.branches where id=p_shop and status='active' and publication_state='published' and private.billing_shop_access(id,false)) then private.package_catalog(p_shop,p_barber,p_date) else '[]'::jsonb end;
$$;
ALTER FUNCTION "public"."customer_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_password_api"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  person auth.users%rowtype;
  request private.customer_password_requests%rowtype;
  proof private.customer_password_proofs%rowtype;
  uid uuid:=nullif(p_data->>'user_id','')::uuid;
  sid uuid:=nullif(p_data->>'session_id','')::uuid;
  request_id uuid:=nullif(p_data->>'request_id','')::uuid;
  candidate_email text;
  candidate_purpose text;
  reauth uuid;
  delivery uuid;
begin
  if p_action in ('operation-result','abort') then
    perform 1 from auth.users where id=uid for update;
    select * into proof from private.customer_password_proofs where id=(p_data->>'operation')::uuid for update;
    if proof.id is null or proof.user_id is distinct from uid or proof.session_id is distinct from sid then raise exception 'PASSWORD_PROOF_REQUIRED'; end if;
    if p_action='abort' and proof.state='prepared' then
      select * into person from auth.users where id=uid for update;
      if proof.password_fingerprint<>md5(coalesce(person.encrypted_password,'')) then raise exception 'PASSWORD_UPDATE_UNCERTAIN'; end if;
      delete from private.customer_password_reset_guards where id=proof.id and user_id=uid;
      update private.customer_password_proofs set state='failed' where id=proof.id;
    end if;
    return jsonb_build_object('applied',proof.state='applied');
  elsif p_action='invite-start' then
    select * into person from auth.users where confirmation_token=p_data->>'token_hash'
      and coalesce(confirmation_token,'')<>'' and invited_at is not null and email_confirmed_at is null
      and raw_app_meta_data->>'role'='barber' and deleted_at is null and (banned_until is null or banned_until<=now()) for update;
    if person.id is null or not exists(select 1 from public.barbers where user_id=person.id and invite_status in ('sent','pending')) then raise exception 'INVALID_CODE'; end if;
    delete from private.customer_password_reset_guards g using private.customer_password_proofs p
      where g.id=p.id and g.user_id=person.id and p.user_id=person.id and p.state='prepared' and p.expires_at<=now()
        and p.password_fingerprint=md5(coalesce(person.encrypted_password,''));
    if exists(select 1 from private.customer_password_reset_guards where user_id=person.id)
      or exists(select 1 from private.admin_password_reset_guards where target_id=person.id) then raise exception 'PASSWORD_CHANGE_IN_PROGRESS'; end if;
    request_id:=gen_random_uuid();
    insert into private.customer_password_requests(id,user_id,email,purpose,client,token_hash,state,expires_at)
      values(request_id,person.id,person.email,'invite','web',person.confirmation_token,'ready',now()+interval '1 minute');
    insert into private.customer_password_proofs(id,user_id,purpose,account_role,account_email,password_fingerprint,state,expires_at)
      values(request_id,person.id,'invite','barber',person.email,md5(coalesce(person.encrypted_password,'')),'prepared',now()+interval '1 minute');
    insert into private.customer_password_reset_guards(id,user_id) values(request_id,person.id);
    return jsonb_build_object('userId',person.id,'operation',request_id);
  elsif p_action='invite-verified' then
    select * into person from auth.users where id=uid for update;
    if not public.customer_session_is_live(uid,sid) or person.raw_app_meta_data->>'role'<>'barber'
      or person.invited_at is null or person.email_confirmed_at is null
      or not exists(select 1 from public.barbers where user_id=uid and invite_status in ('sent','pending'))
      or not exists(select 1 from auth.sessions s join auth.mfa_amr_claims a on a.session_id=s.id
        where s.id=sid and s.created_at>now()-interval '1 minute' and a.authentication_method in ('otp','invite')) then raise exception 'INVALID_CODE'; end if;
    insert into private.customer_password_proofs(user_id,session_id,purpose,account_role,account_email,password_fingerprint)
      values(uid,sid,'invite','barber',person.email,md5(coalesce(person.encrypted_password,''))) returning * into proof;
    return jsonb_build_object('proof',proof.id,'expiresIn',300);
  elsif p_action='request-start' then
    candidate_email:=lower(trim(p_data->>'email'));
    candidate_purpose:='recovery';
    if p_data->>'purpose'='set' then
      select * into person from auth.users where id=uid;
      if not public.customer_session_is_live(uid,sid) or person.email_confirmed_at is null then raise exception 'AUTH_REQUIRED'; end if;
      if coalesce(person.encrypted_password,'')<>'' then raise exception 'PASSWORD_ALREADY_SET'; end if;
      candidate_email:=lower(person.email);candidate_purpose:='set';
    else
      select * into person from auth.users where lower(email)=candidate_email and email_confirmed_at is not null
        and deleted_at is null and (banned_until is null or banned_until<=now())
        and (raw_app_meta_data->>'role' in ('customer','manager','barber')
          or (p_data->>'audience'='work' and raw_app_meta_data->>'role' in ('admin','agent')));
      if person.raw_app_meta_data->>'role' in ('admin','agent') then candidate_purpose:='legacy'; end if;
    end if;
    if request_id is null or coalesce(candidate_email,'')='' or p_data->>'client' not in ('web','ios','android') then raise exception 'INVALID_REQUEST'; end if;
    if p_data->>'client' in ('ios','android') and coalesce(p_data->>'native_challenge','') !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'INVALID_REQUEST'; end if;
    insert into private.customer_password_requests(id,user_id,email,purpose,client,native_state,native_challenge)
      values(request_id,person.id,candidate_email,candidate_purpose,p_data->>'client',nullif(p_data->>'native_state','')::uuid,p_data->>'native_challenge');
    return jsonb_build_object('requestId',request_id,'email',candidate_email,'deliver',person.id is not null);
  elsif p_action='request-ready' then
    select * into request from private.customer_password_requests where id=request_id for update;
    if request.id is null or request.state<>'pending' then raise exception 'INVALID_CODE'; end if;
    select * into person from auth.users where id=request.user_id;
    update private.customer_password_requests set token_hash=nullif(person.recovery_token,''),state='ready' where id=request.id;
    return jsonb_build_object('success',true);
  elsif p_action='request-delivery' then
    select * into request from private.customer_password_requests where id=request_id for update;
    select * into person from auth.users where id=request.user_id;
    if request.id is null or request.client not in ('ios','android') or request.client is distinct from coalesce(p_data->>'client','ios') or request.native_state is distinct from nullif(p_data->>'native_state','')::uuid
      or request.state<>'ready' or request.expires_at<=now() or request.token_hash is null
      or request.token_hash is distinct from p_data->>'token_hash' or request.token_hash is distinct from person.recovery_token then raise exception 'INVALID_CODE'; end if;
    delivery:=gen_random_uuid();
    update private.customer_password_requests set delivery_hash=encode(extensions.digest(delivery::text,'sha256'),'hex') where id=request.id;
    return jsonb_build_object('deliveryToken',delivery);
  elsif p_action in ('request-load','request-verified') then
    select * into request from private.customer_password_requests where id=request_id for update;
    if request.id is null or request.state<>'ready' or request.expires_at<=now() or request.user_id is null
      or coalesce(p_data->>'client','web') is distinct from request.client
      or (request.client in ('ios','android') and (p_data->>'client' is distinct from request.client
        or nullif(p_data->>'native_state','')::uuid is distinct from request.native_state
        or p_data->>'native_challenge' is distinct from request.native_challenge)) then raise exception 'INVALID_CODE'; end if;
    select * into person from auth.users where id=request.user_id for update;
    if person.deleted_at is not null or person.banned_until>now() or person.email_confirmed_at is null
      or lower(person.email) is distinct from request.email then raise exception 'INVALID_CODE'; end if;
    if p_action='request-load' then
      if request.token_hash is null or request.token_hash is distinct from person.recovery_token then raise exception 'INVALID_CODE'; end if;
      if p_data ? 'delivery_token' and (request.client not in ('ios','android') or request.delivery_hash is null
        or request.delivery_hash is distinct from encode(extensions.digest(p_data->>'delivery_token','sha256'),'hex')) then raise exception 'INVALID_CODE'; end if;
      return jsonb_build_object('userId',person.id,'email',request.email,'tokenHash',request.token_hash,'purpose',request.purpose);
    end if;
    if uid is distinct from person.id or not exists(select 1 from auth.sessions s join auth.mfa_amr_claims a on a.session_id=s.id
      where s.id=sid and s.user_id=uid and s.created_at>=request.created_at-interval '5 seconds'
        and s.created_at>now()-interval '1 minute' and a.authentication_method in ('otp','recovery')
        and (s.not_after is null or s.not_after>now())) then raise exception 'INVALID_CODE'; end if;
    update private.customer_password_requests set state='verified' where id=request.id;
    if request.purpose='legacy' then return jsonb_build_object('legacyRecovery',true); end if;
    if person.raw_app_meta_data->>'role' not in ('customer','manager','barber') then raise exception 'AUTH_REQUIRED'; end if;
    if request.purpose='set' and coalesce(person.encrypted_password,'')<>'' then raise exception 'PASSWORD_ALREADY_SET'; end if;
    insert into private.customer_password_proofs(user_id,session_id,purpose,account_role,account_email,password_fingerprint)
      values(uid,sid,request.purpose,person.raw_app_meta_data->>'role',person.email,md5(coalesce(person.encrypted_password,''))) returning * into proof;
    return jsonb_build_object('proof',proof.id,'expiresIn',300,'hasPassword',coalesce(person.encrypted_password,'')<>'');
  end if;

  select * into person from auth.users where id=uid for update;
  if person.id is null or not public.customer_session_is_live(uid,sid) then raise exception 'AUTH_REQUIRED'; end if;
  if p_action='status' then
    return jsonb_build_object('hasPassword',coalesce(person.encrypted_password,'')<>'',
      'providers',coalesce((select jsonb_agg(distinct provider) from auth.identities where user_id=uid),'[]'::jsonb),
      'email',person.email,'canVerifyEmail',person.email_confirmed_at is not null and coalesce(person.email,'')<>'');
  elsif p_action='current-begin' then
    if coalesce(person.encrypted_password,'')='' then raise exception 'PASSWORD_NOT_SET'; end if;
    reauth:=nullif(p_data->>'reauth_session_id','')::uuid;
    if reauth is null or reauth=sid or not exists(select 1 from auth.sessions s join auth.mfa_amr_claims a on a.session_id=s.id
      where s.id=reauth and s.user_id=uid and s.created_at>now()-interval '1 minute'
        and a.authentication_method='password' and a.created_at>now()-interval '1 minute'
        and (s.not_after is null or s.not_after>now())) then raise exception 'CURRENT_PASSWORD_REQUIRED'; end if;
    delete from auth.sessions where id=reauth and user_id=uid;
    insert into private.customer_password_proofs(user_id,session_id,purpose,account_role,account_email,password_fingerprint,state)
      values(uid,sid,'current',person.raw_app_meta_data->>'role',person.email,md5(person.encrypted_password),'prepared') returning * into proof;
  elsif p_action='prepare' then
    select * into proof from private.customer_password_proofs where id=(p_data->>'proof')::uuid for update;
    if proof.id is null or proof.user_id<>uid or proof.session_id is distinct from sid or proof.state<>'issued'
      or proof.expires_at<=now() or proof.password_fingerprint<>md5(coalesce(person.encrypted_password,''))
      or proof.account_role is distinct from person.raw_app_meta_data->>'role'
      or proof.account_email is distinct from person.email then raise exception 'PASSWORD_PROOF_REQUIRED'; end if;
    update private.customer_password_proofs set state='prepared' where id=proof.id;
  else raise exception 'INVALID_REQUEST';
  end if;
  -- An expired operation cannot pass the deferred Auth barrier. With the user
  -- locked, retire only its unchanged credential guard; never discard an
  -- in-flight, unexpired operation after an ambiguous network response.
  delete from private.customer_password_reset_guards g using private.customer_password_proofs p
    where g.id=p.id and g.user_id=uid and p.user_id=uid and p.state='prepared'
      and p.expires_at<=now() and p.password_fingerprint=md5(coalesce(person.encrypted_password,''));
  update private.customer_password_proofs set state='failed' where user_id=uid and state='prepared' and expires_at<=now()
    and password_fingerprint=md5(coalesce(person.encrypted_password,''));
  if exists(select 1 from private.customer_password_reset_guards where user_id=uid)
    or exists(select 1 from private.admin_password_reset_guards where target_id=uid) then raise exception 'PASSWORD_CHANGE_IN_PROGRESS'; end if;
  insert into private.customer_password_reset_guards(id,user_id) values(proof.id,uid);
  return jsonb_build_object('operation',proof.id);
end;
$_$;
ALTER FUNCTION "public"."customer_password_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_people_api"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ select private.customer_people_api(p_action,p_data); $$;
ALTER FUNCTION "public"."customer_people_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_push_api"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare d private.customer_push_devices; device uuid:=(p_data->>'deviceId')::uuid; account uuid; sid uuid;
  prefs jsonb; booking public.bookings; result jsonb; runtime private.customer_push_runtime;
begin
  select * into runtime from private.customer_push_runtime where singleton;
  if not found then raise exception 'PUSH_NOT_CONFIGURED';end if;
  if p_data->>'deviceSecret' is null or p_data->>'deviceSecret' !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_REQUEST'; end if;
  if p_data ? 'user_id' then
    account:=(p_data->>'user_id')::uuid; sid:=(p_data->>'session_id')::uuid;
    if not public.customer_session_is_live(account,sid) then raise exception 'AUTH_REQUIRED'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(device::text,714));
  select * into d from private.customer_push_devices where id=device for update;
  if found and d.secret_hash is distinct from extensions.digest(p_data->>'deviceSecret','sha256') then raise exception 'FORBIDDEN'; end if;
  if not found then
    if p_action not in ('push-register','push-detach') then raise exception 'DEVICE_REQUIRED'; end if;
    insert into private.customer_push_devices(id,secret_hash,environment,topic)
      values(device,extensions.digest(p_data->>'deviceSecret','sha256'),coalesce(p_data->>'environment',runtime.environments[1]),runtime.topic) returning * into d;
  end if;
  if p_action in ('push-register','push-detach') then
    if jsonb_typeof(p_data->'version') is distinct from 'number' or (p_data->>'version')::bigint<1 then raise exception 'INVALID_REQUEST'; end if;
    if (p_data->>'version')::bigint<=d.registration_version then
      return jsonb_build_object('success',true,'preferences',coalesce((select preferences from private.customer_push_preferences where account_id=account),d.preferences),'notificationsEnabled',coalesce((select notifications_enabled from private.customer_push_preferences where account_id=account),d.notifications_enabled));
    end if;
    update private.customer_push_devices set registration_version=(p_data->>'version')::bigint where id=device;
  end if;
  if p_action='push-register' then
    if not coalesce((p_data->>'environment')=any(runtime.environments),false) or p_data->>'token' !~ '^[0-9a-f]+$' or length(p_data->>'token') not between 32 and 512 or length(p_data->>'token')%2<>0
      or p_data->>'language' not in ('en','ar') or jsonb_typeof(p_data->'permission')<>'boolean' then raise exception 'INVALID_REQUEST'; end if;
    if account is not null and d.account_id is not null and d.account_id is distinct from account then
      delete from private.customer_push_guests where device_id=device;
    end if;
    -- A reinstallation can receive the same APNs token. Retire its former binding.
    update private.customer_push_devices set token=null,permission=false,enabled=false
      where token=p_data->>'token' and environment=p_data->>'environment' and topic=runtime.topic and id<>device;
    update private.customer_push_devices set token=p_data->>'token',environment=p_data->>'environment',topic=runtime.topic,language=p_data->>'language',
      permission=(p_data->>'permission')::boolean,enabled=true,updated_at=now(),
      account_id=case when account is not null then account else account_id end,
      session_id=case when account is not null then sid else session_id end
      where id=device returning * into d;
  elsif p_action='push-detach' then
    update private.customer_push_devices set account_id=null,session_id=null,token=null,permission=false,updated_at=now() where id=device returning * into d;
    delete from private.customer_push_guests where device_id=device;
    update private.customer_push_deliveries set state='cancelled' where device_id=device and state in ('pending','sending');
  elsif p_action='push-preferences' then
    prefs:=p_data->'preferences';
    if p_data ? 'notificationsEnabled' and jsonb_typeof(p_data->'notificationsEnabled') is distinct from 'boolean' then raise exception 'INVALID_REQUEST'; end if;
    if jsonb_typeof(prefs)<>'object' or prefs-array['updates','reminder24','reminder2','reviews']<>'{}'::jsonb
      or not(prefs ?& array['updates','reminder24','reminder2','reviews'])
      or exists(select 1 from jsonb_each(prefs) x where jsonb_typeof(x.value)<>'boolean') then raise exception 'INVALID_REQUEST'; end if;
    if account is not null then
      insert into private.customer_push_preferences as saved(account_id,preferences,notifications_enabled,preference_enabled_since)
        values(account,prefs,coalesce((p_data->>'notificationsEnabled')::boolean,d.notifications_enabled),
          private.customer_push_enabled_since(d.preferences||jsonb_build_object('enabled',d.notifications_enabled),
            prefs||jsonb_build_object('enabled',coalesce((p_data->>'notificationsEnabled')::boolean,d.notifications_enabled)),'{}'::jsonb))
        on conflict(account_id) do update set
          preference_enabled_since=private.customer_push_enabled_since(saved.preferences||jsonb_build_object('enabled',saved.notifications_enabled),
            excluded.preferences||jsonb_build_object('enabled',coalesce((p_data->>'notificationsEnabled')::boolean,saved.notifications_enabled)),saved.preference_enabled_since),
          preferences=excluded.preferences,notifications_enabled=coalesce((p_data->>'notificationsEnabled')::boolean,saved.notifications_enabled);
    else
      update private.customer_push_devices set
        preference_enabled_since=private.customer_push_enabled_since(preferences||jsonb_build_object('enabled',notifications_enabled),
          prefs||jsonb_build_object('enabled',coalesce((p_data->>'notificationsEnabled')::boolean,notifications_enabled)),preference_enabled_since),
        preferences=prefs,notifications_enabled=coalesce((p_data->>'notificationsEnabled')::boolean,notifications_enabled)
        where id=device;
    end if;
  elsif p_action in ('push-guest-subscribe','push-guest-receipt') then
    select * into booking from public.bookings where id=(p_data->>'bookingId')::uuid;
    if not found then raise exception 'FORBIDDEN'; end if;
    if p_action='push-guest-subscribe' then
      -- The handler supplied these fields only from a valid signed receipt.
      if p_data->>'receiptContact'='email' then
        if booking.created_at < clock_timestamp()-interval '1 hour'
          or not exists(select 1 from private.customer_booking_email_context ctx
            join public.customers c on c.id=ctx.customer_id
            where ctx.booking_id=booking.id and ctx.guest and ctx.customer_id=booking.customer_id
              and c.status='active' and lower(c.email)=p_data->>'receiptEmail') then raise exception 'FORBIDDEN';end if;
      elsif p_data ? 'receiptContact' then raise exception 'FORBIDDEN';
      elsif not exists(select 1 from public.customers c where c.id=booking.customer_id and c.phone=p_data->>'receiptPhone'
          and c.country_code=p_data->>'receiptCountry') then raise exception 'FORBIDDEN'; end if;
      if exists(select 1 from private.customer_booking_owners o where o.booking_id=booking.id and o.account_user_id is distinct from account)
        then raise exception 'FORBIDDEN'; end if;
      if (select count(*) from private.customer_push_guests where device_id=device and expires_at>now())>=100
        and not exists(select 1 from private.customer_push_guests where device_id=device and booking_id=booking.id) then raise exception 'SUBSCRIPTION_LIMIT'; end if;
      insert into private.customer_push_guests values(device,booking.id,greatest(now()+interval '1 day',((booking.date+booking.time) at time zone 'Asia/Kuwait')+interval '7 days'))
        on conflict(device_id,booking_id) do nothing;
    else
      if not exists(select 1 from private.customer_push_guests g where g.device_id=device and g.booking_id=booking.id and g.expires_at>now())
        or exists(select 1 from private.customer_booking_owners o where o.booking_id=booking.id and (o.account_user_id is distinct from account
          or not public.customer_session_is_live(account,sid))) then raise exception 'FORBIDDEN'; end if;
      select jsonb_build_object('id',booking.id,'reference',upper(left(replace(booking.id::text,'-',''),10)),
        'branch_name',s.name,'branch_name_ar',s.name_ar,'barber_name',barber.name,'barber_name_ar',barber.name_ar,
        'date',booking.date,'time',to_char(booking.time,'HH24:MI'),'price',booking.price,'duration',booking.duration,'status',booking.status,'cancelled_at',case when booking.status='cancelled' then coalesce(booking.cancelled_at,
          case when booking.staff_cancellation->>'at' ~ '^\d{4}-\d{2}-\d{2}T' then (booking.staff_cancellation->>'at')::timestamptz end,booking.updated_at,booking.created_at) end,
        'cancellationReason',case when booking.status='cancelled' then nullif(btrim(booking.staff_cancellation->>'reason'),'') end,
        'location_url',s.location_url,'service_names',case when jsonb_array_length(coalesce(booking.service_snapshot,'[]'))>0 then (select jsonb_agg(jsonb_build_object('name',line->>'name','name_ar',line->>'name_ar')) from jsonb_array_elements(booking.service_snapshot) line) else (select coalesce(jsonb_agg(jsonb_build_object('name',sv.name,'name_ar',sv.name_ar)),'[]') from public.services sv where sv.id=any(booking.service_ids)) end)
        into result from public.branches s join public.barbers barber on barber.id=booking.barber_id where s.id=booking.branch_id;
      return jsonb_build_object('receipt',result);
    end if;
  elsif p_action<>'push-status' then raise exception 'INVALID_REQUEST'; end if;
  perform private.kick_customer_push();
  select coalesce((select preferences from private.customer_push_preferences where account_id=account),
    (select preferences from private.customer_push_devices where id=device)) into prefs;
  return jsonb_build_object('success',true,'preferences',prefs,'notificationsEnabled',
    coalesce((select notifications_enabled from private.customer_push_preferences where account_id=account),
      (select notifications_enabled from private.customer_push_devices where id=device)));
end $_$;
ALTER FUNCTION "public"."customer_push_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_push_claim"("p_limit" integer DEFAULT 20) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare scheduled private.customer_push_schedules; result jsonb;
begin
  for scheduled in select * from private.customer_push_schedules where not consumed and due_at<=now() order by due_at for update skip locked limit 100 loop
    if scheduled.expires_at>now() then
      insert into private.customer_push_events(booking_id,revision,kind,dedupe_key,expires_at,occurred_at)
        values(scheduled.booking_id,scheduled.revision,scheduled.kind,'schedule:'||scheduled.id,scheduled.expires_at,scheduled.due_at) on conflict(dedupe_key) do nothing;
    end if;
    update private.customer_push_schedules set consumed=true where id=scheduled.id;
  end loop;
  insert into private.customer_push_deliveries(event_id,device_id)
    select recipient.event_id,recipient.device_id from (
      select e.id event_id,d.id device_id from private.customer_push_events e
        join private.customer_booking_owners o on o.booking_id=e.booking_id
        join private.customer_push_devices d on d.account_id=o.account_user_id
        where e.expires_at>now() and e.created_at>d.created_at-interval '15 minutes'
      union
      select e.id,g.device_id from private.customer_push_events e
        join private.customer_push_guests g on g.booking_id=e.booking_id and g.expires_at>now()
        where e.expires_at>now()
    ) recipient where private.customer_push_allowed(recipient.event_id,recipient.device_id)
    on conflict(event_id,device_id) do nothing;
  update private.customer_push_deliveries j set state='cancelled'
    where j.state in ('pending','sending') and not private.customer_push_allowed(j.event_id,j.device_id);
  update private.customer_push_deliveries set state='failed',last_error='LeaseExhausted'
    where state='sending' and attempts>=6 and leased_until<now();
  with candidates as (
    select j.id from private.customer_push_deliveries j where
      (j.state='pending' and j.available_at<=now() or j.state='sending' and j.leased_until<now()) and j.attempts<6
      order by j.available_at for update skip locked limit greatest(1,least(p_limit,20))
  ), leased as (
    update private.customer_push_deliveries j set state='sending',attempts=attempts+1,lease_id=gen_random_uuid(),leased_until=now()+interval '2 minutes',
      token_hash=(select extensions.digest(d.token,'sha256') from private.customer_push_devices d where d.id=j.device_id)
      from candidates c where c.id=j.id returning j.*
  ) select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'lease',j.lease_id,'eventId',e.id,'bookingId',b.id,'kind',e.kind,'actor',e.actor,
    'cancellationReason',case when e.kind='cancelled' and e.actor<>'customer' then nullif(btrim(b.staff_cancellation->>'reason'),'') end,
    'token',d.token,'environment',d.environment,'topic',d.topic,'language',d.language,'date',b.date,'time',to_char(b.time,'HH24:MI'),
    'shop',s.name,'shopAr',s.name_ar,'barber',barber.name,'barberAr',barber.name_ar,'expiresAt',extract(epoch from e.expires_at)::bigint)), '[]')
    into result from leased j join private.customer_push_events e on e.id=j.event_id join private.customer_push_devices d on d.id=j.device_id
      join public.bookings b on b.id=e.booking_id join public.branches s on s.id=b.branch_id join public.barbers barber on barber.id=b.barber_id;
  return result;
end $$;
ALTER FUNCTION "public"."customer_push_claim"("p_limit" integer) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_push_configuration"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select private.customer_push_configuration();
$$;
ALTER FUNCTION "public"."customer_push_configuration"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_push_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_reason" "text", "p_apns_id" "text") RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare j private.customer_push_deliveries;
begin
  select * into j from private.customer_push_deliveries where id=p_id and lease_id=p_lease and state='sending' for update;
  if not found then return false; end if;
  if p_reason='Cancelled' then
    update private.customer_push_deliveries set state=case when private.customer_push_allowed(j.event_id,j.device_id) then 'pending' else 'cancelled' end,
      available_at=now(),attempts=greatest(0,attempts-1),last_error=null,leased_until=null where id=j.id;
  elsif p_status=200 then
    update private.customer_push_deliveries set state='sent',sent_at=now(),apns_id=left(p_apns_id,100),last_error=null,leased_until=null where id=j.id;
  elsif p_status=410 or p_reason in ('BadDeviceToken','Unregistered','DeviceTokenNotForTopic') then
    update private.customer_push_devices set permission=false,token=null where id=j.device_id and extensions.digest(token,'sha256')=j.token_hash;
    update private.customer_push_deliveries set state='failed',last_error=left(p_reason,100),leased_until=null where id=j.id;
  else
    update private.customer_push_deliveries set state=case when j.attempts>=6 or p_status in (400,413) then 'failed' else 'pending' end,
      available_at=now()+make_interval(secs=>least(3600,15*power(2,j.attempts)::integer)),last_error=left(p_reason,100),leased_until=null where id=j.id;
  end if;
  return true;
end $$;
ALTER FUNCTION "public"."customer_push_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_reason" "text", "p_apns_id" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_push_validate"("p_id" "uuid", "p_lease" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select exists(select 1 from private.customer_push_deliveries j join private.customer_push_devices d on d.id=j.device_id
    where j.id=p_id and j.lease_id=p_lease and j.state='sending' and j.leased_until>now()
      and j.token_hash=extensions.digest(d.token,'sha256') and private.customer_push_allowed(j.event_id,j.device_id));
$$;
ALTER FUNCTION "public"."customer_push_validate"("p_id" "uuid", "p_lease" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."customer_session_is_live"("p_user" "uuid", "p_session" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where private.staff_session_factor_satisfied(p_user,p_session) and s.id=p_session and s.user_id=p_user and u.raw_app_meta_data->>'role' in ('customer','manager','barber')
      and (s.not_after is null or s.not_after>now()) and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
  )
$$;
ALTER FUNCTION "public"."customer_session_is_live"("p_user" "uuid", "p_session" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."detect_suspicious_booking_activity"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
  recent_bookings INTEGER;
  same_slot_bookings INTEGER;
BEGIN
  -- Count bookings made by same user/phone in last hour
  SELECT COUNT(*) INTO recent_bookings
  FROM bookings
  WHERE customer_id = NEW.customer_id
    AND created_at > now() - interval '1 hour';

  -- Flag if more than 10 bookings in an hour (potential spam)
  IF recent_bookings >= 10 THEN
    INSERT INTO suspicious_activities (
      activity_type,
      severity,
      description,
      metadata
    ) VALUES (
      'excessive_bookings',
      'medium',
      'Excessive booking attempts detected (' || recent_bookings || ' in 1 hour)',
      jsonb_build_object(
        'customer_id', NEW.customer_id,
        'booking_count', recent_bookings,
        'branch_id', NEW.branch_id,
        'latest_booking_id', NEW.id
      )
    );
  END IF;

  -- Check for duplicate time slot attempts
  SELECT COUNT(*) INTO same_slot_bookings
  FROM bookings
  WHERE barber_id = NEW.barber_id
    AND date = NEW.date
    AND time = NEW.time
    AND created_at > now() - interval '5 minutes'
    AND id != NEW.id;

  -- Flag potential race condition exploitation
  IF same_slot_bookings > 0 THEN
    INSERT INTO suspicious_activities (
      activity_type,
      severity,
      description,
      metadata
    ) VALUES (
      'duplicate_slot_booking',
      'low',
      'Multiple bookings for same time slot detected',
      jsonb_build_object(
        'barber_id', NEW.barber_id,
        'date', NEW.date,
        'time', NEW.time,
        'duplicate_count', same_slot_bookings + 1
      )
    );
  END IF;

  RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."detect_suspicious_booking_activity"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."detect_suspicious_login_activity"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare recent_failures integer;
begin
  if not new.server_verified or new.log_type <> 'auth' or new.action <> 'login_failure' or new.user_id is null then
    return new;
  end if;
  select count(*) into recent_failures from public.logs where user_id=new.user_id
    and server_verified and log_type='auth' and action='login_failure'
    and created_at>now()-interval '15 minutes';
  if recent_failures in (5,7,10) then
    insert into public.suspicious_activities(user_id,activity_type,severity,description,metadata)
      values(new.user_id,'multiple_failed_logins',
        case recent_failures when 10 then 'critical' when 7 then 'high' else 'medium' end,
        'Multiple failed login attempts detected (' || recent_failures || ' in 15 minutes)',
        jsonb_build_object('failure_count',recent_failures,'last_attempt',now()));
  end if;
  return new;
end
$$;
ALTER FUNCTION "public"."detect_suspicious_login_activity"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."enforce_account_session"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  current_session uuid;
begin
  if auth.jwt()->>'role' is distinct from 'authenticated' then return; end if;
  if public.staff_factor_satisfied() is not true then raise exception using errcode='42501', message=case
    when exists(select 1 from auth.users where id=auth.uid() and raw_app_meta_data->>'role' in('admin','agent'))
      then 'ADMIN_MFA_REQUIRED' else 'MFA_REQUIRED' end; end if; current_session := private.current_account_session();
  if current_session is null then raise sqlstate 'PT401' using message='SESSION_ENDED'; end if;
  if exists (
    select 1 from auth.users u where u.id=auth.uid() and u.raw_app_meta_data->>'role' in('admin','agent')
  ) and (auth.jwt()->>'aal' is distinct from 'aal2' or not exists (
    select 1 from auth.sessions s
    join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id
    where s.id=current_session and s.aal='aal2' and f.status='verified' and f.factor_type='totp'
  )) then
    raise exception 'ADMIN_MFA_REQUIRED' using errcode='42501';
  end if;
end;
$$;
ALTER FUNCTION "public"."enforce_account_session"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."enforce_password_session"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if to_regprocedure('public.enforce_account_session()') is not null then
    perform public.enforce_account_session();
  end if;
  if auth.jwt()->>'role'='authenticated' and auth.jwt()->'app_metadata'->>'role' in ('customer','manager','barber')
    and not public.customer_session_is_live(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid) then
    raise sqlstate 'PT401' using message='AUTH_REQUIRED';
  end if;
end;
$$;
ALTER FUNCTION "public"."enforce_password_session"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."finish_admin_password_reset"("p_guard" "uuid", "p_actor" "uuid", "p_target" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
 perform 1 from private.admin_password_reset_guards where id=p_guard and actor_id=p_actor and target_id=p_target for update;
 if not found then raise exception 'Password reset guard not found';end if;
 if exists(select 1 from auth.users where id=p_target and raw_app_meta_data->>'role'='agent')then
  insert into private.account_revoked_sessions(session_id,user_id)select id,user_id from auth.sessions where user_id=p_target on conflict(session_id)do nothing;
  delete from auth.sessions where user_id=p_target;
 end if;
 insert into public.audit_logs(admin_user_id,target_user_id,action_type,target_entity_type,target_entity_id,metadata)
  values(p_actor,p_target,'password_reset_completed','user',p_target,'{"source":"admin_password_reset"}');
 delete from private.admin_password_reset_guards where id=p_guard;
 return true;
end $$;
ALTER FUNCTION "public"."finish_admin_password_reset"("p_guard" "uuid", "p_actor" "uuid", "p_target" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."get_barber_branch_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select branch_id from public.barbers where user_id = auth.uid() and not manager_chair limit 1
$$;
ALTER FUNCTION "public"."get_barber_branch_id"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."get_manager_by_id"("manager_id" "uuid") RETURNS TABLE("id" "uuid", "email" "text", "name" "text", "phone" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not public.is_admin() then
    raise insufficient_privilege using message = 'Administrator role required';
  end if;

  return query
  select
    users.id,
    users.email::text,
    coalesce(users.raw_user_meta_data ->> 'name', pg_catalog.split_part(users.email::text, '@', 1))::text,
    (users.raw_user_meta_data ->> 'phone')::text,
    users.created_at
  from auth.users
  where users.id = manager_id
    and users.raw_app_meta_data ->> 'role' = 'manager';
end;
$$;
ALTER FUNCTION "public"."get_manager_by_id"("manager_id" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."get_managers"() RETURNS TABLE("id" "uuid", "email" "text", "name" "text", "phone" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not public.is_admin() then
    raise insufficient_privilege using message = 'Administrator role required';
  end if;

  return query
  select
    users.id,
    users.email::text,
    coalesce(users.raw_user_meta_data ->> 'name', pg_catalog.split_part(users.email::text, '@', 1))::text,
    (users.raw_user_meta_data ->> 'phone')::text,
    users.created_at
  from auth.users
  where users.raw_app_meta_data ->> 'role' = 'manager';
end;
$$;
ALTER FUNCTION "public"."get_managers"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."get_user_branch_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select b.id from public.branches b where b.manager_id=auth.uid() and private.live_staff_role()='manager';
$$;
ALTER FUNCTION "public"."get_user_branch_ids"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."increment_customer_booking_count"("p_customer_id" "uuid", "p_booking_date" "date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE customers
  SET 
    total_bookings = COALESCE(total_bookings, 0) + 1,
    last_booking_date = p_booking_date,
    updated_at = NOW()
  WHERE id = p_customer_id;
END;
$$;
ALTER FUNCTION "public"."increment_customer_booking_count"("p_customer_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$select coalesce(private.live_staff_role()='admin',false);$$;
ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."is_agent"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select public.is_admin()and exists(select 1 from auth.users where id=auth.uid()and raw_app_meta_data->>'role'='agent');$$;
ALTER FUNCTION "public"."is_agent"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."is_barber"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.barbers where user_id = auth.uid() and not manager_chair
  )
$$;
ALTER FUNCTION "public"."is_barber"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."is_manager"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'manager';
$$;
ALTER FUNCTION "public"."is_manager"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."is_super_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select public.is_admin()and exists(select 1 from auth.users where id=auth.uid()and raw_app_meta_data->>'role'='admin');$$;
ALTER FUNCTION "public"."is_super_admin"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."manage_administrators"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare actor uuid:=auth.uid();target auth.users%rowtype;inv private.admin_invitations%rowtype;
 page_number integer;rows jsonb;more boolean;address text;full_name text;result jsonb;job private.admin_deletions%rowtype;
begin
 perform public.enforce_account_session();
 if not public.is_super_admin()then raise exception 'SUPER_ADMIN_REQUIRED'using errcode='42501';end if;
 if p_action='list'then
  page_number:=coalesce((p_data->>'page')::integer,1);
  if page_number<1 or page_number>10000 then raise exception 'INVALID_REQUEST';end if;
  with directory as(
   select u.id,u.email,coalesce(u.raw_user_meta_data->>'name','')as name,
    case when u.raw_app_meta_data->>'role'='admin'then 'super_admin'else 'admin'end as role,
    coalesce(u.banned_until<=now(),true)as enabled,u.created_at,'account'::text as kind,
    case when d.state='pending'then 'deleting'when u.banned_until>now()then 'inactive'else 'active'end as status
   from auth.users u left join private.admin_deletions d on d.user_id=u.id
   where u.deleted_at is null and u.raw_app_meta_data->>'role'in('admin','agent')
   union all
   select i.id,i.email,i.name,'admin',false,i.created_at,'invitation',
    case when i.expires_at<=now()then 'expired'when i.state='processing'and i.lease_until>now()then 'processing'
     when i.delivery='failed'then 'failed'else 'invited'end
   from private.admin_invitations i where i.state in('pending','processing')
  ),candidates as(select *from directory order by created_at desc,id limit 26 offset(page_number-1)*25),
  page as(select *from candidates order by created_at desc,id limit 25)
  select coalesce(jsonb_agg(to_jsonb(page)order by created_at desc,id),'[]'),(select count(*)>25 from candidates)
   into rows,more from page;
  return jsonb_build_object('users',rows,'hasMore',more);
 end if;
 if p_action='add'then raise exception 'DIRECT_INVITATION_REQUIRED';end if;
 if p_action='invite'then
  address:=lower(trim(p_data->>'email'));full_name:=trim(p_data->>'name');
  if address is null or length(address)>254 or address!~'^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$'
   or full_name is null or length(full_name)not between 2 and 120
   or coalesce(p_data->>'tokenHash','')!~'^[0-9a-f]{64}$'then raise exception 'INVALID_DETAILS';end if;
  perform pg_advisory_xact_lock(hashtextextended('admin-invite:'||address,0));
  select *into target from auth.users where deleted_at is null and lower(email)=address for update;
  if(target.id is not null and(target.raw_app_meta_data->>'role'is distinct from 'admin_invited' or target.email_confirmed_at is not null
   or not exists(select 1 from private.admin_invitations prior where prior.id::text=target.raw_app_meta_data->>'admin_invitation_id' and prior.state='cancelled'and prior.email=address)))
   or exists(select 1 from auth.identities where lower(identity_data->>'email')=address and user_id is distinct from target.id)then raise exception 'EMAIL_IN_USE';end if;
  if exists(select 1 from private.admin_invitations where lower(email)=address and state in('pending','processing'))then raise exception 'INVITE_EXISTS';end if;
  if(select count(*)from private.admin_invitations where created_by=actor and created_at>now()-interval'1 hour')>=20 then raise exception 'RATE_LIMITED';end if;
  insert into private.admin_invitations(email,name,token_hash,created_by)values(address,full_name,p_data->>'tokenHash',actor)returning *into inv;
  if target.id is not null then update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('admin_invitation_id',inv.id)where id=target.id;end if;
  insert into public.audit_logs(admin_user_id,action_type,target_entity_type,target_entity_id,metadata)
   values(actor,'user_updated','admin_invitation',inv.id,'{"event":"invited"}');
  return jsonb_build_object('id',inv.id,'email',inv.email,'name',inv.name);
 end if;
 if p_action in('resend','cancel')then
  select *into inv from private.admin_invitations where id=(p_data->>'id')::uuid for update;
  if inv.id is null or inv.state not in('pending','processing')then raise exception 'INVITE_INVALID';end if;
  if inv.state='processing'and inv.lease_until>now()then raise exception 'INVITE_PROCESSING';end if;
  if p_action='cancel'then
   update private.admin_invitations set state='cancelled',operation=null,lease_until=null where id=inv.id;
  else
   if coalesce(p_data->>'tokenHash','')!~'^[0-9a-f]{64}$'then raise exception 'INVALID_REQUEST';end if;
   if inv.sends>=10 or(inv.last_sent_at>now()-interval'60 seconds'and inv.delivery<>'failed')then raise exception 'RATE_LIMITED';end if;
   update private.admin_invitations set token_hash=p_data->>'tokenHash',state='pending',operation=null,lease_until=null,
    last_sent_at=now(),expires_at=now()+interval'7 days',delivery='pending',sends=sends+1,created_by=actor where id=inv.id;
  end if;
  insert into public.audit_logs(admin_user_id,action_type,target_entity_type,target_entity_id,metadata)
   values(actor,'user_updated','admin_invitation',inv.id,jsonb_build_object('event',p_action));
  return jsonb_build_object('id',inv.id,'email',inv.email,'name',inv.name);
 end if;
 if p_action='delete-prepare'then
  select *into job from private.admin_deletions where user_id=(p_data->>'userId')::uuid;
  if job.user_id is not null and exists(select 1 from auth.users where id=job.user_id and deleted_at is not null)then
   return jsonb_build_object('operation',job.operation,'userId',job.user_id,'finished',job.state='done','authDeleted',true);
  end if;
 end if;
 select *into target from auth.users where id=(p_data->>'userId')::uuid for update;
 if target.id is null or target.id=actor or target.raw_app_meta_data->>'role'is distinct from 'agent'
  or(target.deleted_at is not null and p_action<>'delete-prepare')then raise exception 'PROTECTED_ADMIN_ACCOUNT';end if;
 select *into job from private.admin_deletions where user_id=target.id;
 if p_action='delete-prepare'then
  if target.deleted_at is not null and job.user_id is null then raise exception 'PROTECTED_ADMIN_ACCOUNT';end if;
  if job.user_id is null then
   insert into private.admin_deletions(user_id,actor)values(target.id,actor)returning *into job;
   insert into public.audit_logs(admin_user_id,target_user_id,action_type,target_entity_type,target_entity_id,metadata)
    values(actor,target.id,'security_event','user',target.id,'{"source":"admin_account_management","event":"deletion_requested"}');
   update auth.users set banned_until=now()+interval'100 years',updated_at=now()where id=target.id;
  end if;
  insert into private.account_revoked_sessions(session_id,user_id)select id,user_id from auth.sessions where user_id=target.id on conflict(session_id)do nothing;
  update auth.sessions set not_after=now()where user_id=target.id;
  return jsonb_build_object('operation',job.operation,'userId',target.id,'finished',job.state='done');
 end if;
 if job.state='pending'then raise exception 'ADMIN_DELETION_PENDING';end if;
 if p_action='edit'then
  full_name:=trim(p_data->>'name');address:=lower(trim(p_data->>'email'));
  if full_name is null or length(full_name)not between 2 and 120 or address is null
   or length(address)>254 or address!~'^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$'then raise exception 'INVALID_DETAILS';end if;
  if lower(target.email)is distinct from lower(p_data->>'expectedEmail')then raise exception 'EMAIL_CHANGED_REFRESH';end if;
  if address<>lower(target.email)then
   result:=private.write_account_email(target.id,address,actor,'admin_change','Super Admin updated administrative account');
  end if;
  update auth.users set raw_user_meta_data=coalesce(raw_user_meta_data,'{}')||jsonb_build_object('name',full_name),updated_at=now()where id=target.id;
  insert into public.audit_logs(admin_user_id,target_user_id,action_type,target_entity_type,target_entity_id,new_values)
   values(actor,target.id,'user_updated','user',target.id,jsonb_build_object('name',full_name,'email',address));
 elsif p_action in('disable','enable')then
  update auth.users set banned_until=case when p_action='enable'then null else now()+interval'100 years'end,updated_at=now()where id=target.id;
  insert into public.audit_logs(admin_user_id,target_user_id,action_type,target_entity_type,target_entity_id,new_values)
   values(actor,target.id,case when p_action='enable'then 'user_enabled'else 'user_disabled'end,'user',target.id,jsonb_build_object('enabled',p_action='enable'));
  if p_action='disable'then
   insert into private.account_revoked_sessions(session_id,user_id)select id,user_id from auth.sessions where user_id=target.id on conflict(session_id)do nothing;
   update auth.sessions set not_after=now()where user_id=target.id;
  end if;
 else raise exception 'INVALID_REQUEST';end if;
 return jsonb_build_object('success',true);
end $_$;
ALTER FUNCTION "public"."manage_administrators"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."manage_booking_policy"("p_branch" "uuid", "p_changes" "jsonb" DEFAULT NULL::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  cancel_value integer;
  reschedule_value integer;
  staff_role text;
begin
  perform public.enforce_account_session();
  staff_role := private.live_staff_role();
  if staff_role is distinct from 'admin' and (staff_role is distinct from 'manager' or p_branch is null or not exists(
    select 1 from public.get_user_branch_ids() shop(id) where shop.id=p_branch
  )) then raise exception 'BOOKING_POLICY_FORBIDDEN' using errcode='42501'; end if;
  if p_changes is null then return private.booking_policy(p_branch); end if;
  if jsonb_typeof(p_changes) is distinct from 'object'
    or (p_changes->>'cancel_minutes' is not null and p_changes->>'cancel_minutes' !~ '^[0-9]{1,6}$')
    or (p_changes->>'reschedule_minutes' is not null and p_changes->>'reschedule_minutes' !~ '^[0-9]{1,6}$')
  then raise exception 'INVALID_BOOKING_POLICY'; end if;
  cancel_value := (p_changes->>'cancel_minutes')::integer;
  reschedule_value := (p_changes->>'reschedule_minutes')::integer;
  if cancel_value>525600 or reschedule_value>525600 then raise exception 'INVALID_BOOKING_POLICY'; end if;
  if p_branch is null then
    if cancel_value is null or reschedule_value is null then raise exception 'INVALID_BOOKING_POLICY'; end if;
    insert into public.admin_settings(setting_key,setting_value,description,category,updated_by) values
      ('customer_cancel_notice_minutes',to_jsonb(cancel_value),'Default customer cancellation notice in minutes','booking_rules',auth.uid()),
      ('customer_reschedule_notice_minutes',to_jsonb(reschedule_value),'Default customer rescheduling notice in minutes','booking_rules',auth.uid())
    on conflict (setting_key) do update set setting_value=excluded.setting_value,updated_by=excluded.updated_by,updated_at=now();
  else
    if jsonb_typeof(p_changes->'barber_can_cancel') is distinct from 'boolean' then raise exception 'INVALID_BOOKING_POLICY'; end if;
    insert into private.shop_booking_policies(branch_id,cancel_minutes,reschedule_minutes,barber_can_cancel)
    values(p_branch,cancel_value,reschedule_value,(p_changes->>'barber_can_cancel')::boolean)
    on conflict(branch_id) do update set cancel_minutes=excluded.cancel_minutes,reschedule_minutes=excluded.reschedule_minutes,barber_can_cancel=excluded.barber_can_cancel;
  end if;
  return private.booking_policy(p_branch);
end
$_$;
ALTER FUNCTION "public"."manage_booking_policy"("p_branch" "uuid", "p_changes" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."manage_service_packages"("p_action" "text", "p_shop" "uuid", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor text:=private.live_staff_role(); p private.service_packages%rowtype;o private.package_offers%rowtype;ids uuid[];starts date;ends date;amount numeric;today date:=(clock_timestamp() at time zone 'Asia/Kuwait')::date;regular numeric;minutes integer;
begin
 if actor is null or not(actor='admin' or actor='manager' and exists(select 1 from public.branches where id=p_shop and manager_id=auth.uid())) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_action='list' then return jsonb_build_object('total',(select count(*) from private.service_packages where branch_id=p_shop and position(lower(trim(coalesce(p_data->>'search',''))) in lower(name||' '||name_ar))>0),
 'items',coalesce((select jsonb_agg(to_jsonb(x)) from(select pkg.*,
  array(select service_id from private.package_services where package_id=pkg.id order by service_id) service_ids,
  coalesce((select jsonb_agg(to_jsonb(ofr)||jsonb_build_object('duration',(select sum(duration) from public.services where id=any(ofr.service_ids)),
   'regular_price',(select sum(price) from public.services where id=any(ofr.service_ids)),
   'state',case when pkg.archived then 'archived' when ofr.paused then 'paused' when today<ofr.starts_on then 'scheduled' when today>ofr.ends_on then 'expired' else 'available' end) order by ofr.starts_on desc,ofr.id) from private.package_offers ofr where ofr.package_id=pkg.id),'[]') offers
 from private.service_packages pkg where pkg.branch_id=p_shop and position(lower(trim(coalesce(p_data->>'search',''))) in lower(pkg.name||' '||pkg.name_ar))>0
 order by pkg.name,pkg.id limit 20 offset greatest(0,least(coalesce((p_data->>'page')::integer,0),100000))*20)x),'[]'));
 end if;
 if p_action not in('save','republish','extend','pause','resume','archive') or p_action is null then raise exception 'INVALID_REQUEST';end if;
 if nullif(p_data->>'id','') is not null then
  perform pg_advisory_xact_lock(hashtextextended('service-package:'||(p_data->>'id'),0));
  select * into p from private.service_packages where id=(p_data->>'id')::uuid and branch_id=p_shop for update;
  if p.id is null then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 elsif p_action<>'save' then raise exception 'INVALID_REQUEST';end if;
 if p_action='archive' then update private.service_packages set archived=true,updated_at=now() where id=p.id;update private.package_offers set paused=true,updated_at=now() where package_id=p.id;return jsonb_build_object('id',p.id);end if;
 if nullif(p_data->>'offer_id','') is not null then
  select * into o from private.package_offers where id=(p_data->>'offer_id')::uuid and package_id=p.id for update;
  if o.id is null then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 end if;
 if p_action in('pause','resume','extend') then
  if o.id is null then raise exception 'INVALID_REQUEST';end if;
  if p_action='extend' then
   ends:=(p_data->>'ends_on')::date;
   if ends is null or ends<=o.ends_on then raise exception 'PACKAGE_EXTENSION_INVALID';end if;
   if exists(select 1 from private.package_offers where package_id=p.id and id<>o.id and starts_on<=ends and ends_on>=o.starts_on) then raise exception 'PACKAGE_PERIOD_OVERLAP';end if;
   update private.package_offers set ends_on=ends,updated_at=now() where id=o.id;
  else update private.package_offers set paused=(p_action='pause'),updated_at=now() where id=o.id;end if;
  return jsonb_build_object('id',p.id,'offer_id',o.id);
 end if;
 starts:=(p_data->>'starts_on')::date;ends:=(p_data->>'ends_on')::date;amount:=(p_data->>'price')::numeric;
 ids:=array(select jsonb_array_elements_text(p_data->'service_ids')::uuid);
 if length(trim(coalesce(p_data->>'name',''))) not between 1 and 120 or length(coalesce(p_data->>'name_ar',''))>120
 or cardinality(ids) not between 2 and 10 or cardinality(ids)<>(select count(distinct x) from unnest(ids)x)
 or starts is null or ends is null or ends<starts or (o.id is null and starts<today) or amount is null or amount<=0 or amount>10000 or amount<>round(amount,3) then raise exception 'INVALID_PACKAGE';end if;
 perform id from public.services where id=any(ids) order by id for share;
 select sum(price),sum(duration) into regular,minutes from public.services where id=any(ids) and branch_id=p_shop and status='active';
 if (select count(*) from public.services where id=any(ids) and branch_id=p_shop and status='active')<>cardinality(ids) or minutes>480 or amount>regular then raise exception 'INVALID_PACKAGE';end if;
 if p.id is null then insert into private.service_packages(branch_id,name,name_ar) values(p_shop,trim(p_data->>'name'),coalesce(p_data->>'name_ar','')) returning * into p;
 else update private.service_packages set name=trim(p_data->>'name'),name_ar=coalesce(p_data->>'name_ar',''),archived=false,updated_at=now() where id=p.id;end if;
 if p_action='republish' then o.id:=null;end if;
 if exists(select 1 from private.package_offers where package_id=p.id and id is distinct from o.id and starts_on<=ends and ends_on>=starts) then raise exception 'PACKAGE_PERIOD_OVERLAP';end if;
 if o.id is not null and exists(select 1 from public.bookings where package_offer_id=o.id and date not between starts and ends) then raise exception 'PACKAGE_HAS_BOOKINGS';end if;
 delete from private.package_services where package_id=p.id;
 insert into private.package_services(package_id,service_id) select p.id,unnest(ids);
 if o.id is null then insert into private.package_offers(package_id,name,name_ar,service_ids,price,starts_on,ends_on)
  values(p.id,trim(p_data->>'name'),coalesce(p_data->>'name_ar',''),ids,amount,starts,ends) returning * into o;
 else update private.package_offers set name=trim(p_data->>'name'),name_ar=coalesce(p_data->>'name_ar',''),service_ids=ids,price=amount,starts_on=starts,ends_on=ends,updated_at=now() where id=o.id;end if;
 return jsonb_build_object('id',p.id,'offer_id',o.id);
end $$;
ALTER FUNCTION "public"."manage_service_packages"("p_action" "text", "p_shop" "uuid", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."manage_shop_publication"("p_branch" "uuid", "p_action" "text" DEFAULT 'get'::"text", "p_expected" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select shop_publishing.manage_shop_publication(p_branch,p_action,p_expected);$$;
ALTER FUNCTION "public"."manage_shop_publication"("p_branch" "uuid", "p_action" "text", "p_expected" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."manager_can_create_shop"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$ select private.live_staff_role()='manager'; $$;
ALTER FUNCTION "public"."manager_can_create_shop"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."manager_finances"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    SET "statement_timeout" TO '25s'
    AS $_$
#variable_conflict use_column
declare
 actor uuid:=auth.uid(); shops uuid[]; shop uuid; request_id uuid; v_result jsonb; cached private.shop_finance_requests%rowtype;
 b public.bookings%rowtype; expense private.shop_finance_expenses%rowtype; entry private.shop_finance_entries%rowtype;
 run private.shop_finance_runs%rowtype; amount bigint; paid bigint; desired bigint; rid uuid;
 first_day date;last_day date;today date:=(clock_timestamp()at time zone'Asia/Kuwait')::date;
 method text;kind text;day date;reason text;after_id bigint; row_limit int; n bigint;
begin
 if actor is null or private.live_staff_role() is distinct from 'manager' or nullif(auth.jwt()->>'session_id','') is null then
  raise exception 'FINANCE_FORBIDDEN' using errcode='42501';end if;
 if jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>8192 then raise exception 'FINANCE_INVALID';end if;
 if p_action='options' then
  return jsonb_build_object('shops',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'nameAr',name_ar)order by name,id),'[]')from public.branches where manager_id=actor));
 end if;
 if p_action in('get','rows') then
  select *into run from private.shop_finance_runs where id=(p_data->>'id')::uuid and owner_id=actor;
  if run.id is null or exists(select 1 from unnest(run.shop_ids)x where not exists(select 1 from public.branches s where s.id=x and s.manager_id=actor))then raise exception 'FINANCE_FORBIDDEN'using errcode='42501';end if;
  if run.expires_at<=clock_timestamp()then raise exception 'FINANCE_EXPIRED';end if;
  if p_action='get'then return run.result;end if;
  after_id:=coalesce((p_data->>'after')::bigint,0);row_limit:=least(500,greatest(1,coalesce((p_data->>'limit')::int,25)));
  return jsonb_build_object('rows',(select coalesce(jsonb_agg(payload||jsonb_build_object('ordinal',ordinal)order by ordinal),'[]')from(select *from private.shop_finance_rows where run_id=run.id and ordinal>after_id order by ordinal limit row_limit+1)q));
 end if;
 if p_data->'shopIds' is null or p_data->'shopIds'='[]'::jsonb then
  select coalesce(array_agg(id),'{}')into shops from public.branches where manager_id=actor;
 else select array_agg(distinct value::uuid)into shops from jsonb_array_elements_text(p_data->'shopIds');end if;
 if coalesce(cardinality(shops),0)=0 then raise exception 'FINANCE_NO_SHOPS';end if;
 if cardinality(shops)>500 or exists(select 1 from unnest(shops)x where not exists(select 1 from public.branches s where s.id=x and s.manager_id=actor))then raise exception 'FINANCE_FORBIDDEN'using errcode='42501';end if;
 if p_action in('record','expense','void','reverse') then
  -- Serialize records and ownership transfer at the shop; retries are exact and safe.
  shop:=(p_data->>'shopId')::uuid;
  if shop is null or not(shop=any(shops))then raise exception 'FINANCE_FORBIDDEN'using errcode='42501';end if;
  perform 1 from public.branches where id=shop and manager_id=actor for update;
  if not found then raise exception 'FINANCE_FORBIDDEN'using errcode='42501';end if;
  request_id:=(p_data->>'requestId')::uuid;
  if request_id is null then raise exception 'FINANCE_INVALID';end if;
  perform pg_advisory_xact_lock(hashtextextended('finance-request:'||request_id::text,0));
  select *into cached from private.shop_finance_requests where id=request_id;
  if found then
   if cached.actor_id<>actor or (case when cached.request ? '_deletedCustomerHash' then cached.request->>'_deletedCustomerHash'<>encode(extensions.digest(jsonb_build_object('action',p_action,'data',p_data)::text,'sha256'),'hex') else cached.request<>jsonb_build_object('action',p_action,'data',p_data) end)then raise exception 'FINANCE_DUPLICATE';end if;
   return cached.result;
  end if;
  reason:=btrim(coalesce(p_data->>'reason',''));
  day:=coalesce((p_data->>'date')::date,today);
  if day>today or day<date'2000-01-01' or length(reason)>240 then raise exception 'FINANCE_INVALID';end if;
  if p_action='expense'then
   if coalesce(p_data->>'amountFils','')!~'^[0-9]{1,10}$'then raise exception 'FINANCE_INVALID_AMOUNT';end if;
   amount:=(p_data->>'amountFils')::bigint;
   if amount not between 1 and 1000000000 or coalesce(p_data->>'category','')not in('rent','supplies','utilities','wages','maintenance','other')or length(btrim(coalesce(p_data->>'description','')))not between 1 and 160 then raise exception 'FINANCE_INVALID';end if;
   insert into private.shop_finance_expenses(shop_id,incurred_on,category,description,amount_fils,created_by)
    values(shop,day,p_data->>'category',btrim(p_data->>'description'),amount,actor)returning id into rid;
  elsif p_action='void'then
   select *into expense from private.shop_finance_expenses where id=(p_data->>'expenseId')::uuid and shop_id=shop for update;
   if expense.id is null or expense.voided_at is not null then raise exception 'FINANCE_NOT_FOUND';end if;
   select coalesce(sum(signed_fils),0)into paid from private.shop_finance_entries where expense_id=expense.id;
   if paid<>0 then raise exception 'FINANCE_EXPENSE_PAID';end if;
   if length(reason)<3 then raise exception 'FINANCE_REASON_REQUIRED';end if;
   update private.shop_finance_expenses set voided_at=clock_timestamp(),voided_by=actor,void_reason=reason where id=expense.id;
   rid:=expense.id;
  else
   method:=coalesce(p_data->>'method','cash');kind:=p_data->>'kind';
   if method not in('cash','card','transfer','other')or length(coalesce(p_data->>'reference',''))>100 then raise exception 'FINANCE_INVALID';end if;
   if p_action='reverse'then
    select *into entry from private.shop_finance_entries where id=(p_data->>'entryId')::uuid and shop_id=shop;
    if entry.id is null or entry.kind='reversal'or exists(select 1 from private.shop_finance_entries where reverses_id=entry.id)then raise exception 'FINANCE_NOT_FOUND';end if;
    if length(reason)<3 then raise exception 'FINANCE_REASON_REQUIRED';end if;
    amount:=entry.amount_fils;desired:=-entry.signed_fils;kind:='reversal';method:=entry.method;
    if day<entry.occurred_on then raise exception 'FINANCE_INVALID';end if;
   else
    if coalesce(p_data->>'amountFils','')!~'^[0-9]{1,10}$'then raise exception 'FINANCE_INVALID_AMOUNT';end if;
    amount:=(p_data->>'amountFils')::bigint;
    if amount not between 1 and 1000000000 or kind not in('receipt','refund','expense_payment')or kind is null then raise exception 'FINANCE_INVALID_AMOUNT';end if;
    desired:=case when kind='refund'then-amount else amount end;
   end if;
   if (case when p_action='reverse'then entry.booking_id else(p_data->>'bookingId')::uuid end)is not null and kind<>'expense_payment'then
    select *into b from public.bookings where id=(case when p_action='reverse'then entry.booking_id else(p_data->>'bookingId')::uuid end) and branch_id=shop for update;
    if b.id is null then raise exception 'FINANCE_NOT_FOUND';end if;
    select coalesce(sum(signed_fils),0)into paid from private.shop_finance_entries where booking_id=b.id;
    if paid+desired<0 then raise exception 'FINANCE_REFUND_LIMIT';end if;
    if kind='receipt'and (b.status not in('pending','confirmed','completed')or paid+amount>round(b.price*1000)::bigint)then raise exception 'FINANCE_PAYMENT_LIMIT';end if;
    if kind='refund'and length(reason)<3 then raise exception 'FINANCE_REASON_REQUIRED';end if;
    insert into private.shop_finance_entries(id,shop_id,booking_id,kind,amount_fils,signed_fils,occurred_on,method,reference,reason,reverses_id,created_by)
     values(request_id,shop,b.id,kind,amount,desired,day,method,coalesce(p_data->>'reference',''),reason,entry.id,actor)returning id into rid;
   else
    select *into expense from private.shop_finance_expenses where id=(case when p_action='reverse'then entry.expense_id else(p_data->>'expenseId')::uuid end)and shop_id=shop for update;
    if expense.id is null or expense.voided_at is not null then raise exception 'FINANCE_NOT_FOUND';end if;
    select coalesce(sum(signed_fils),0)into paid from private.shop_finance_entries where expense_id=expense.id;
    if paid+desired<0 or paid+desired>expense.amount_fils then raise exception 'FINANCE_PAYMENT_LIMIT';end if;
    if day<expense.incurred_on then raise exception 'FINANCE_INVALID';end if;
    insert into private.shop_finance_entries(id,shop_id,expense_id,kind,amount_fils,signed_fils,occurred_on,method,reference,reason,reverses_id,created_by)
     values(request_id,shop,expense.id,kind,amount,desired,day,method,coalesce(p_data->>'reference',''),reason,entry.id,actor)returning id into rid;
   end if;
  end if;
  v_result:=jsonb_build_object('id',rid);
  insert into private.shop_finance_requests(id,actor_id,request,result)values(request_id,actor,jsonb_build_object('action',p_action,'data',p_data),v_result);
  return v_result;
 end if;
 if p_action in('bookings','expenses')and coalesce((p_data->>'offset')::int,0)not between 0 and 100000 then raise exception 'FINANCE_TOO_LARGE';end if;
 if p_action='bookings'then
  return jsonb_build_object('rows',(select coalesce(jsonb_agg(item order by date desc,time desc,id),'[]')from(
   select b.date,b.time,b.id,jsonb_build_object('id',b.id,'shopId',b.branch_id,'shopName',s.name,'customer',coalesce(c.name,''),'barber',r.name,'date',b.date,'time',b.time,'status',b.status,
    'priceFils',round(b.price*1000)::bigint::text,'paidFils',coalesce(p.paid,0)::text,'dueFils',greatest(0,case when b.status in('cancelled','no_show')then 0 else round(b.price*1000)::bigint end-coalesce(p.paid,0))::text,
    'creditFils',greatest(0,coalesce(p.paid,0)-case when b.status in('cancelled','no_show')then 0 else round(b.price*1000)::bigint end)::text)item
   from public.bookings b join public.branches s on s.id=b.branch_id join public.barbers r on r.id=b.barber_id left join public.customers c on c.id=b.customer_id
   left join lateral(select sum(signed_fils)paid from private.shop_finance_entries where booking_id=b.id)p on true
   where b.branch_id=any(shops)and (coalesce(p_data->>'search','')=''or c.name ilike '%'||left(p_data->>'search',100)||'%'or b.id::text= p_data->>'search')
   and(coalesce(p_data->>'status','')=''or b.status=p_data->>'status')
   order by b.date desc,b.time desc,b.id limit 26 offset least(100000,greatest(0,coalesce((p_data->>'offset')::int,0))))q));
 elsif p_action='expenses'then
  return jsonb_build_object('rows',(select coalesce(jsonb_agg(item order by incurred_on desc,id),'[]')from(
   select e.incurred_on,e.id,jsonb_build_object('id',e.id,'shopId',e.shop_id,'shopName',s.name,'date',e.incurred_on,'category',e.category,'description',e.description,'amountFils',e.amount_fils::text,'paidFils',coalesce(p.paid,0)::text,'voided',e.voided_at is not null)item
   from private.shop_finance_expenses e join public.branches s on s.id=e.shop_id left join lateral(select sum(signed_fils)paid from private.shop_finance_entries where expense_id=e.id)p on true
   where e.shop_id=any(shops)order by e.incurred_on desc,e.id limit 26 offset least(100000,greatest(0,coalesce((p_data->>'offset')::int,0))))q));
 elsif p_action='history'then
  if not exists(select 1 from public.bookings where id=(p_data->>'bookingId')::uuid and branch_id=any(shops))and not exists(select 1 from private.shop_finance_expenses where id=(p_data->>'expenseId')::uuid and shop_id=any(shops))then raise exception 'FINANCE_NOT_FOUND';end if;
  return jsonb_build_object('rows',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'shopId',e.shop_id,'date',e.occurred_on,'kind',e.kind,'amountFils',e.amount_fils::text,'signedFils',e.signed_fils::text,'method',e.method,'reference',e.reference,'reason',e.reason,'reversed',exists(select 1 from private.shop_finance_entries x where x.reverses_id=e.id),'createdAt',e.created_at)order by e.created_at desc),'[]')from private.shop_finance_entries e where e.shop_id=any(shops)and(e.booking_id=(p_data->>'bookingId')::uuid or e.expense_id=(p_data->>'expenseId')::uuid)));
 elsif p_action='generate'then
  first_day:=(p_data->>'from')::date;last_day:=(p_data->>'to')::date;
  if first_day is null or last_day is null or last_day<first_day or last_day-first_day>365 or last_day>today or first_day<date'2000-01-01'then raise exception 'FINANCE_INVALID_RANGE';end if;
  perform pg_advisory_xact_lock(hashtextextended('finance-report:'||actor::text,0));
  delete from private.shop_finance_runs where owner_id=actor and expires_at<=clock_timestamp();
  if(select count(*)from private.shop_finance_runs where owner_id=actor and created_at>clock_timestamp()-interval'1 hour')>=30 then raise exception 'FINANCE_RATE_LIMIT';end if;
  insert into private.shop_finance_runs(owner_id,shop_ids,from_date,to_date)values(actor,shops,first_day,last_day)returning *into run;
  -- A single statement freezes sales, movements, expenses and live balances together.
  -- Export never reads mutable operational tables; no customer contact data is stored.
  insert into private.shop_finance_rows
  with bp as materialized(select booking_id,sum(signed_fils)paid from private.shop_finance_entries where shop_id=any(shops)and booking_id is not null group by booking_id),
  ep as materialized(select expense_id,sum(signed_fils)paid from private.shop_finance_entries where shop_id=any(shops)and expense_id is not null group by expense_id),
  data as(
   select b.branch_id shop_id,b.date as report_day,'sale'kind,b.id reference,round(b.price*1000)::bigint amount,0::bigint cash,0::bigint receivable,0::bigint credit,0::bigint payable,''category
   from public.bookings b where b.branch_id=any(shops)and b.status='completed'and b.date between first_day and last_day
   union all select e.shop_id,e.incurred_on,'expense',e.id,e.amount_fils,0,0,0,0,e.category from private.shop_finance_expenses e where e.shop_id=any(shops)and e.voided_at is null and e.incurred_on between first_day and last_day
   union all select e.shop_id,e.occurred_on,e.kind,e.id,e.signed_fils,case when e.booking_id is not null then e.signed_fils else-e.signed_fils end,0,0,0,case when e.booking_id is null then'expense'else'booking'end from private.shop_finance_entries e where e.shop_id=any(shops)and e.occurred_on between first_day and last_day
   union all select b.branch_id,today,'booking_balance',b.id,0,0,greatest(0,case when b.status in('cancelled','no_show')then 0 else round(b.price*1000)::bigint end-coalesce(bp.paid,0)),greatest(0,coalesce(bp.paid,0)-case when b.status in('cancelled','no_show')then 0 else round(b.price*1000)::bigint end),0,'' from public.bookings b left join bp on bp.booking_id=b.id where b.branch_id=any(shops)
   union all select e.shop_id,today,'expense_balance',e.id,0,0,0,0,e.amount_fils-coalesce(ep.paid,0),e.category from private.shop_finance_expenses e left join ep on ep.expense_id=e.id where e.shop_id=any(shops)and e.voided_at is null
  )select run.id,row_number()over(order by d.report_day,d.kind,d.reference),jsonb_build_object('shopId',d.shop_id,'shopName',s.name,'shopNameAr',s.name_ar,'date',d.report_day,'kind',d.kind,'reference',d.reference,'amountFils',amount::text,'cashFils',cash::text,'dueFils',receivable::text,'creditFils',credit::text,'payableFils',payable::text,'category',d.category,'method',movement.method,'paymentReference',movement.reference,'description',coalesce(ex.description,''),'reason',movement.reason,'targetId',coalesce(movement.booking_id,movement.expense_id),'reversesId',movement.reverses_id)
   from data d join public.branches s on s.id=d.shop_id
   left join private.shop_finance_entries movement on movement.id=d.reference and d.kind in('receipt','refund','expense_payment','reversal')
   left join private.shop_finance_expenses ex on ex.id=coalesce(movement.expense_id,case when d.kind in('expense','expense_balance')then d.reference end) limit 100001;
  get diagnostics n=row_count;
  if n>100000 then raise exception 'FINANCE_TOO_LARGE';end if;
  with grouped as(select payload->>'shopId'id,max(payload->>'shopName')name,max(payload->>'shopNameAr')name_ar,
   coalesce(sum((payload->>'amountFils')::bigint)filter(where payload->>'kind'='sale'),0)sales,
   coalesce(sum((payload->>'amountFils')::bigint)filter(where payload->>'kind'='expense'),0)expenses,
   coalesce(sum((payload->>'cashFils')::bigint)filter(where payload->>'category'='booking'),0)receipts,
   -coalesce(sum((payload->>'cashFils')::bigint)filter(where payload->>'category'='expense'),0)paid,
   coalesce(sum((payload->>'dueFils')::bigint),0)due,coalesce(sum((payload->>'creditFils')::bigint),0)credit,coalesce(sum((payload->>'payableFils')::bigint),0)payable
   from private.shop_finance_rows where run_id=run.id group by payload->>'shopId'),
  scoped as(select s.id,s.name,s.name_ar,coalesce(g.sales,0)sales,coalesce(g.expenses,0)expenses,coalesce(g.receipts,0)receipts,coalesce(g.paid,0)paid,coalesce(g.due,0)due,coalesce(g.credit,0)credit,coalesce(g.payable,0)payable
   from public.branches s left join grouped g on g.id=s.id::text where s.id=any(shops))
  select jsonb_build_object('id',run.id,'from',first_day,'to',last_day,'createdAt',run.created_at,'expiresAt',run.expires_at,'total',n,
   'summary',jsonb_build_object('salesFils',sum(sales)::text,'expenseFils',sum(expenses)::text,'netReceiptsFils',sum(receipts)::text,'expensePaidFils',sum(paid)::text,'operatingFils',sum(sales-expenses)::text,'cashFlowFils',sum(receipts-paid)::text,'dueFils',sum(due)::text,'creditFils',sum(credit)::text,'payableFils',sum(payable)::text),
   'shops',coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'nameAr',name_ar,'salesFils',sales::text,'expenseFils',expenses::text,'operatingFils',(sales-expenses)::text,'cashFlowFils',(receipts-paid)::text)order by name,id),'[]'))into v_result from scoped;
  -- Empty reports still return numeric zeroes and the selected scope.
  v_result:=jsonb_set(v_result,'{summary}',(select jsonb_object_agg(key,case when value='null'::jsonb then '"0"'::jsonb else value end)from jsonb_each(v_result->'summary')));
  if exists(select 1 from jsonb_each_text(v_result->'summary')where abs(value::numeric)>9007199254740991)then raise exception 'FINANCE_TOO_LARGE';end if;
  update private.shop_finance_runs set result=v_result where id=run.id;
  return v_result;
 end if;
 raise exception 'FINANCE_INVALID';
exception when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then raise exception 'FINANCE_INVALID';
end $_$;
ALTER FUNCTION "public"."manager_finances"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."native_close_booking_attempt"("p_booking" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if p_booking is null then raise exception 'INVALID_REQUEST'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_booking::text,0));
  if exists(select 1 from public.bookings where id=p_booking) then
    return jsonb_build_object('found',true,'closed',false);
  end if;
  insert into private.native_booking_closures(booking_id) values(p_booking) on conflict do nothing;
  return jsonb_build_object('found',false,'closed',true);
end;
$$;
ALTER FUNCTION "public"."native_close_booking_attempt"("p_booking" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."native_customer_booking"("p_action" "text", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare receipt jsonb;
begin
  if p_action is distinct from 'book' or p_data->>'id' is null then raise exception 'INVALID_REQUEST'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended((p_data->>'id')::uuid::text,0));
  if exists(select 1 from public.bookings where id=(p_data->>'id')::uuid) then
    return public.customer_booking(p_action,p_data);
  end if;
  if exists(select 1 from private.native_booking_closures where booking_id=(p_data->>'id')::uuid) then
    raise exception 'ATTEMPT_CLOSED';
  end if;
  receipt:=public.customer_booking(p_action,p_data);
  if p_data ? 'expected_price' or p_data ? 'expected_duration' then
    if p_data->>'expected_price' is null or p_data->>'expected_duration' is null
      or (receipt->>'price')::numeric is distinct from (p_data->>'expected_price')::numeric
      or (receipt->>'duration')::integer is distinct from (p_data->>'expected_duration')::integer then
      raise exception 'PRICE_CHANGED';
    end if;
  end if;
  return receipt;
end $$;
ALTER FUNCTION "public"."native_customer_booking"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."platform_settlement_reconciliation"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select settlement_api.reconciliation(p_action,p_data);$$;
ALTER FUNCTION "public"."platform_settlement_reconciliation"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."platform_settlements"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select settlement_api.dispatch(p_action,p_data,true);$$;
ALTER FUNCTION "public"."platform_settlements"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."record_server_login_failure"("p_email" "text") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  insert into public.logs(user_id,level,log_type,action,message,server_verified)
  select id,'warning','auth','login_failure','Password sign-in rejected',true
  from auth.users where lower(email)=lower(p_email) and deleted_at is null
    and (banned_until is null or banned_until<=now());
$$;
ALTER FUNCTION "public"."record_server_login_failure"("p_email" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."reset_auth_rate_limit"("p_identifier" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
  DELETE FROM auth_rate_limits WHERE identifier = p_identifier;
END;
$$;
ALTER FUNCTION "public"."reset_auth_rate_limit"("p_identifier" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."save_customer_profile"("p_id" "uuid", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare c public.customers%rowtype; details public.customer_staff_details%rowtype;
begin
  if not (public.is_agent() or public.is_admin()) then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
  if p_id is null then
    insert into public.customers(name,name_ar,country_code,phone,email,preferred_barber_id,preferred_branch_id,status,created_by_type,created_by_user_id)
    values(p_data->>'name',p_data->>'name_ar',coalesce(p_data->>'country_code','+965'),p_data->>'phone',nullif(p_data->>'email',''),nullif(p_data->>'preferred_barber_id','')::uuid,nullif(p_data->>'preferred_branch_id','')::uuid,coalesce(p_data->>'status','active'),p_data->>'created_by_type',auth.uid()) returning * into c;
  else
    select * into c from public.customers where id=p_id for update;
    if c.id is null then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
    c:=jsonb_populate_record(c,p_data-array['id','notes','tags','created_at','updated_at','created_by_user_id','created_by_type','total_bookings','last_booking_date']);
    update public.customers set name=c.name,name_ar=c.name_ar,country_code=c.country_code,phone=c.phone,email=c.email,preferred_barber_id=c.preferred_barber_id,preferred_branch_id=c.preferred_branch_id,status=c.status,updated_at=now() where id=p_id returning * into c;
  end if;
  if p_data ? 'notes' or p_data ? 'tags' then
    insert into public.customer_staff_details as d(customer_id,notes,tags)
    values(c.id,p_data->>'notes',coalesce(array(select jsonb_array_elements_text(p_data->'tags')),'{}'))
    on conflict(customer_id) do update set notes=case when p_data ? 'notes' then excluded.notes else d.notes end,tags=case when p_data ? 'tags' then excluded.tags else d.tags end;
  end if;
  select * into details from public.customer_staff_details where customer_id=c.id;
  return to_jsonb(c)||jsonb_build_object('staff_details',to_jsonb(details));
end $$;
ALTER FUNCTION "public"."save_customer_profile"("p_id" "uuid", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."save_work_profile"("p_name" "text", "p_country_code" "text", "p_phone" "text", "p_avatar_url" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare person auth.users%rowtype; e164 text; object_name text;
begin
 if private.live_staff_role() not in ('manager','barber') or private.live_staff_role() is null then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
 if p_name is null or length(trim(p_name)) not between 2 and 120 then raise exception 'INVALID_CUSTOMER_NAME'; end if;
 e164:=private.canonical_phone(p_phone,p_country_code);
 if e164 is null or e164 !~ '^\+(965[569][0-9]{7}|9665[0-9]{8}|9715[0-9]{8}|973[0-9]{8}|974[3567][0-9]{7}|968[79][0-9]{7})$' then raise exception 'INVALID_PHONE'; end if;
 if p_avatar_url is not null then
  object_name:=substring(p_avatar_url from '/storage/v1/object/public/avatars/(.*)$');
  if object_name is null or object_name !~ ('^profiles/'||auth.uid()::text||'-[0-9]+\.(jpg|jpeg|png|webp|gif)$')
    or not exists(select 1 from storage.objects where bucket_id='avatars' and name=object_name) then raise exception 'INVALID_PROFILE_IMAGE'; end if;
 end if;
 update auth.users set raw_user_meta_data=coalesce(raw_user_meta_data,'{}')||jsonb_build_object('name',trim(p_name),'phone',e164,'countryCode',p_country_code)
  ||case when p_avatar_url is null then '{}'::jsonb else jsonb_build_object('avatar_url',p_avatar_url) end
  where id=auth.uid() returning * into person;
 return person.raw_user_meta_data;
end $_$;
ALTER FUNCTION "public"."save_work_profile"("p_name" "text", "p_country_code" "text", "p_phone" "text", "p_avatar_url" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."set_barber_auto_confirm"("p_barber_id" "uuid", "p_enabled" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare b public.barbers%rowtype; actor text:=private.live_staff_role();
begin
 if p_enabled is null then raise exception 'INVALID_REQUEST';end if;
 select * into b from public.barbers where id=p_barber_id for update;
 if actor is null or (
  b.management_mode='managed' and private.managed_barber_manager(b.branch_id)
  or b.management_mode='account' and b.user_id=auth.uid() and (actor='barber' and not b.manager_chair
   or actor='manager' and b.manager_chair and exists(select 1 from public.branches where id=b.branch_id and manager_id=auth.uid()))
 ) is not true then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 update public.barbers set auto_confirm_bookings=p_enabled where id=b.id;
 return jsonb_build_object('auto_confirm_bookings',p_enabled);
end $$;
ALTER FUNCTION "public"."set_barber_auto_confirm"("p_barber_id" "uuid", "p_enabled" boolean) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."set_barber_service_duration"("p_barber" "uuid", "p_service" "uuid", "p_duration" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare b public.barbers%rowtype;actor text:=private.live_staff_role();
begin
 select * into b from public.barbers where id=p_barber for update;
 if actor is null or b.id is null or not coalesce((actor='manager' and exists(select 1 from public.branches where id=b.branch_id and manager_id=auth.uid()) or actor='barber' and b.user_id=auth.uid() and not b.manager_chair),false) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_service is null or not coalesce(p_service=any(b.service_ids),false) or not exists(select 1 from public.services where id=p_service and branch_id=b.branch_id and status='active') then raise exception 'INVALID_SERVICE_ASSIGNMENT';end if;
 if p_duration is not null and p_duration not between 5 and 480 then raise exception 'INVALID_SERVICE_DURATION';end if;
 update public.barbers set service_durations=case when p_duration is null then service_durations-p_service::text else jsonb_set(service_durations,array[p_service::text],to_jsonb(p_duration)) end where id=b.id returning * into b;
 return b.service_durations;
end $$;
ALTER FUNCTION "public"."set_barber_service_duration"("p_barber" "uuid", "p_service" "uuid", "p_duration" integer) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."set_manager_account_enabled"("manager" "uuid", "enabled" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform public.enforce_account_session();
  if private.live_staff_role() is distinct from 'admin' then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
  if enabled is null then raise exception 'INVALID_REQUEST'; end if;
  update auth.users set banned_until=case when enabled then null else now()+interval '100 years' end,
    updated_at=now()
    where id=manager and raw_app_meta_data->>'role'='manager' and deleted_at is null;
  if not found then raise exception 'MANAGER_NOT_FOUND'; end if;
  if not enabled then
    insert into private.account_revoked_sessions(session_id,user_id)
      select id,user_id from auth.sessions where user_id=manager
      on conflict(session_id) do nothing;
    update auth.sessions set not_after=now() where user_id=manager;
  end if;
  insert into public.audit_logs(admin_user_id,action_type,target_user_id,new_values)
    values(auth.uid(),case when enabled then 'manager_enabled' else 'manager_disabled' end,manager,jsonb_build_object('is_active',enabled));
end $$;
ALTER FUNCTION "public"."set_manager_account_enabled"("manager" "uuid", "enabled" boolean) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."shop_barber_invitation_api"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
 actor uuid:=nullif(p_data->>'actor','')::uuid; sid uuid:=nullif(p_data->>'session','')::uuid;
 shop_id uuid:=nullif(p_data->>'branch_id','')::uuid; invite_id uuid:=nullif(p_data->>'id','')::uuid;
 mail text:=lower(trim(p_data->>'email')); person auth.users%rowtype; shop public.branches%rowtype;
 inv private.shop_barber_invitations%rowtype; profile public.customers%rowtype;
 target public.barbers%rowtype; target_id uuid:=nullif(p_data->>'managed_barber_id','')::uuid;
 chair public.barbers%rowtype; uid uuid; label text; full_phone text; dial text; skip_count integer;
 actual_hash text:=p_data->>'token_hash'; password text:=p_data->>'password';
begin
 if p_action in('check','send','resend','cancel','list') then
  if not private.invitation_live(actor,sid,'manager') then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
  if invite_id is not null then
   select * into inv from private.shop_barber_invitations where id=invite_id for update;
   if inv.id is null or inv.manager_id<>actor then raise exception 'FORBIDDEN' using errcode='42501';end if;
   shop_id:=inv.branch_id;target_id:=inv.managed_barber_id;
  end if;
  select * into shop from public.branches where id=shop_id and manager_id=actor for share;
  if shop.id is null then raise exception 'FORBIDDEN' using errcode='42501';end if;
  if target_id is not null then
   select * into target from public.barbers where id=target_id and branch_id=shop.id and management_mode='managed' and user_id is null and not manager_chair for update;
   if target.id is null then raise exception 'MANAGED_BARBER_UNAVAILABLE';end if;
  end if;
  if p_action='list' then
   skip_count:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),10000));
   return jsonb_build_object('invitations',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
    select id,email,status,delivery,generation,expires_at,created_at,sent_at,accepted_at,barber_id,managed_barber_id
    from private.shop_barber_invitations where branch_id=shop.id and manager_id=actor
    order by created_at desc,id desc limit 11 offset skip_count) x));
  end if;
  if p_action='cancel' then
   if inv.status<>'pending' then raise exception 'INVITE_USED';end if;
   update private.shop_barber_invitations set status='cancelled' where id=inv.id;
   return jsonb_build_object('success',true);
  end if;
  if p_action='resend' then
   if inv.status<>'pending' then raise exception 'INVITE_USED';end if;
   if inv.sent_at>clock_timestamp()-interval '1 minute' and inv.delivery<>'failed' then raise exception 'RATE_LIMITED';end if;
   mail:=inv.email;
  end if;
  if mail is null or length(mail)>254 or mail !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' then raise exception 'INVALID_EMAIL';end if;
  perform pg_advisory_xact_lock(hashtextextended('shop-invitation:'||mail,0));
  select * into person from auth.users where lower(email)=mail and deleted_at is null;
  if person.id is not null then
   if person.raw_app_meta_data->>'role'<>'customer' or person.raw_app_meta_data->>'role' is null
    or (person.banned_until is not null and person.banned_until>now()) then raise exception 'EMAIL_UNAVAILABLE';end if;
   if private.invitation_setup_identity(person.id) then
    if p_action='check' then return jsonb_build_object('kind','new');end if;
   else
    if p_action='check' then return jsonb_build_object('kind','customer');end if;
    if p_action='send' and coalesce((p_data->>'confirm_customer')::boolean,false) is not true then raise exception 'CUSTOMER_CONFIRMATION_REQUIRED';end if;
   end if;
  elsif p_action='check' then return jsonb_build_object('kind','new');end if;
  if actual_hash is null or actual_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_REQUEST';end if;
  if p_action='send' then
   update private.shop_barber_invitations set status='cancelled' where branch_id=shop.id and email=mail and status='pending' and manager_id<>actor;
   if exists(select 1 from private.shop_barber_invitations where branch_id=shop.id and email=mail and status='pending') then raise exception 'INVITE_EXISTS';end if;
   if (select count(*) from private.shop_barber_invitations where manager_id=actor and created_at>now()-interval '1 hour')>=30 then raise exception 'RATE_LIMITED';end if;
   if target_id is not null and exists(select 1 from private.shop_barber_invitations where managed_barber_id=target_id and status='pending') then raise exception 'INVITE_EXISTS';end if;
   insert into private.shop_barber_invitations(branch_id,manager_id,email,token_hash,managed_barber_id) values(shop.id,actor,mail,actual_hash,target_id) returning * into inv;
  else
   if inv.generation>=20 then raise exception 'RATE_LIMITED';end if;
   update private.shop_barber_invitations set token_hash=actual_hash,delivery='sending',generation=generation+1,expires_at=clock_timestamp()+interval '7 days',sent_at=clock_timestamp() where id=inv.id returning * into inv;
  end if;
  insert into public.logs(level,log_type,user_id,user_role,action,entity_type,entity_id,message) values('info','action',actor,'manager','invite','barber',inv.id,'Barber invitation issued');
  return jsonb_build_object('id',inv.id,'email',inv.email,'shop',shop.name,'expires_at',inv.expires_at,'generation',inv.generation);
 elsif p_action='delivery' then
  if p_data->>'delivery' not in('sent','failed') then raise exception 'INVALID_REQUEST';end if;
  update private.shop_barber_invitations set delivery=p_data->>'delivery' where id=invite_id and token_hash=actual_hash and status='pending';
  return jsonb_build_object('success',true);
 elsif p_action not in('resolve','accept') then raise exception 'INVALID_REQUEST';
 end if;
 if actual_hash is null or actual_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVITE_INVALID';end if;
 select * into inv from private.shop_barber_invitations where id=invite_id for update;
 if inv.id is null or inv.token_hash<>actual_hash then raise exception 'INVITE_INVALID';end if;
 select * into shop from public.branches where id=inv.branch_id and manager_id=inv.manager_id for share;
 if shop.id is null then raise exception 'INVITE_INVALID';end if;
 if inv.status='accepted' then raise exception 'INVITE_USED';end if;
 if inv.status='cancelled' then raise exception 'INVITE_CANCELLED';end if;
 if inv.expires_at<=clock_timestamp() then raise exception 'INVITE_EXPIRED';end if;
 target_id:=inv.managed_barber_id;
 if target_id is not null then
  select * into target from public.barbers where id=target_id and branch_id=inv.branch_id and management_mode='managed' and user_id is null and not manager_chair for update;
  if target.id is null then raise exception 'MANAGED_BARBER_UNAVAILABLE';end if;
 end if;
 select * into person from auth.users where lower(email)=inv.email and deleted_at is null;
 if person.id is not null and (person.raw_app_meta_data->>'role' is distinct from 'customer' or (person.banned_until is not null and person.banned_until>now())) then raise exception 'EMAIL_UNAVAILABLE';end if;
 if p_action='resolve' then
  if person.id is null and p_data ? 'phone' and not private.managed_invitation_phone_available(target_id,private.canonical_phone(p_data->>'phone',p_data->>'country_code')) then raise exception 'PHONE_IN_USE';end if;
  if person.id is not null and private.invitation_live(actor,sid,'customer') and actor=person.id then
   select c.* into profile from public.customers c join private.customer_accounts a on a.customer_id=c.id where a.user_id=person.id;
  end if;
  return jsonb_build_object('id',inv.id,'email',inv.email,'shop',shop.name,'expires_at',inv.expires_at,
   'kind',case when person.id is null or private.invitation_setup_identity(person.id) then 'new' else 'customer' end,
   'setup_user',case when private.invitation_setup_identity(person.id) then person.id else null end,
   'signed_in',coalesce(actor=person.id and private.invitation_live(actor,sid,'customer'),false),'name',profile.name,'phone',profile.phone,'country_code',profile.country_code);
 end if;

 -- Match the canonical contact write lock order: customer first, then Auth.
 if person.id is not null then
  select c.* into profile from public.customers c join private.customer_accounts a on a.customer_id=c.id where a.user_id=person.id for update of c;
  select * into person from auth.users where id=person.id and deleted_at is null for update;
  if person.id is null or lower(person.email)<>inv.email or person.raw_app_meta_data->>'role' is distinct from 'customer' or (person.banned_until is not null and person.banned_until>now()) then raise exception 'ACCOUNT_CHANGED';end if;
 end if;
 uid:=nullif(p_data->>'new_user','')::uuid;
 if person.id is null then raise exception 'AUTH_REQUIRED';end if;
 if uid is not null then
  if person.id<>uid or person.email_confirmed_at is not null or not private.invitation_setup_identity(person.id) then raise exception 'ACCOUNT_CHANGED';end if;
  if password is null or length(password)<8 or octet_length(password)>72 or person.encrypted_password='' or extensions.crypt(password,person.encrypted_password) is distinct from person.encrypted_password then raise exception 'INVALID_LOGIN';end if;
 else
  if actor is distinct from person.id or not private.invitation_live(actor,sid,'customer') then raise exception 'AUTH_REQUIRED';end if;
  select c.* into profile from public.customers c join private.customer_accounts a on a.customer_id=c.id where a.user_id=person.id for update of c;
 end if;
 if exists(select 1 from public.barbers where user_id=person.id) then raise exception 'EMAIL_UNAVAILABLE';end if;
 label:=coalesce(nullif(trim(profile.name),''),nullif(trim(p_data->>'name'),''));
 full_phone:=coalesce(private.canonical_phone(profile.phone,profile.country_code),private.canonical_phone(p_data->>'phone',p_data->>'country_code'));
 if length(coalesce(label,'')) not between 2 and 120 then raise exception 'INVALID_NAME';end if;
 if full_phone is null or full_phone !~ '^\+(965[569][0-9]{7}|9665[0-9]{8}|9715[0-9]{8}|973[0-9]{8}|974[3567][0-9]{7}|968[79][0-9]{7})$' then raise exception 'INVALID_PHONE';end if;

 dial:='+'||substring(full_phone from 2 for 3);
 -- Email invitation plus accepting account authorizes reclassifying only the
 -- exact target profile's optional number; it never matches unrelated contacts.
 if target.id is not null then
  perform pg_advisory_xact_lock(hashtextextended('barber-phone:'||full_phone,0));
  update private.phone_numbers set owner_key='user:'||person.id::text,customer_user_id=person.id
   where phone=full_phone and owner_key='barber:'||target.id::text and customer_user_id is null and customer_record_id is null;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('barber-phone:'||full_phone,0));
 -- Reclassify only the same canonical person. No number matching can attach
 -- another customer record, and uniqueness guards remain enabled throughout.
 update private.phone_numbers set owner_key='user:'||person.id::text,customer_user_id=person.id
 where phone=full_phone and owner_key='customer'
 and (customer_user_id=person.id or customer_record_id=profile.id);
 if profile.id is not null and profile.phone is null then update public.customers set phone=substring(full_phone from 5),country_code=dial where id=profile.id;end if;
 -- Email-token possession plus the new password authorize confirmation. Existing
 -- accounts require their own live session. No account is deleted or merged.
 update auth.users set raw_app_meta_data=(raw_app_meta_data-'invitation_setup')||jsonb_build_object('role','barber'),
  raw_user_meta_data=raw_user_meta_data||jsonb_build_object('name',label,'phone',full_phone),
  email_confirmed_at=coalesce(email_confirmed_at,clock_timestamp()),confirmation_token='',updated_at=clock_timestamp() where id=person.id;
 if target.id is not null then
  update public.barbers set management_mode='account',user_id=person.id,email=inv.email,country_code=dial,phone=substring(full_phone from 5),
   invite_status='accepted',invite_sent_at=inv.sent_at,invite_accepted_at=clock_timestamp() where id=target.id returning * into chair;
 else
 insert into public.barbers(user_id,branch_id,name,email,country_code,phone,status,service_ids,availability,time_offs,vacations,invite_status,invite_sent_at,invite_accepted_at,availability_approved_at)
 values(person.id,inv.branch_id,label,inv.email,dial,substring(full_phone from 5),'inactive','{}','{}','[]','[]','accepted',inv.sent_at,clock_timestamp(),null) returning * into chair;
 end if;
 update private.shop_barber_invitations set status='accepted',accepted_at=clock_timestamp(),accepted_user_id=person.id,barber_id=chair.id where id=inv.id;
 insert into public.logs(level,log_type,user_id,user_role,action,entity_type,entity_id,message) values('info','action',person.id,'barber','accept_invite','barber',chair.id,'Barber invitation accepted');
 perform private.deliver_dashboard_notification(inv.id,inv.manager_id,inv.branch_id,'manager','barber_invite_accepted',chair.id,'barber',jsonb_build_object('barberId',chair.id,'barberName',label));
 return jsonb_build_object('accepted',true,'barber_id',chair.id);
end $_$;
ALTER FUNCTION "public"."shop_barber_invitation_api"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."shop_booking_policy"("p_branch" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object('cancel_minutes',p->'cancel_minutes','reschedule_minutes',p->'reschedule_minutes')
  from (select private.booking_policy(p_branch) p) policy
  where exists(select 1 from public.branches where id=p_branch and status='active')
$$;
ALTER FUNCTION "public"."shop_booking_policy"("p_branch" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."shop_reviews"("p_page" integer DEFAULT 1) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  viewer uuid := auth.uid();
  viewer_role text;
begin
  perform public.enforce_account_session();
  if private.current_account_session() is null then raise sqlstate 'PT401' using message='SESSION_ENDED'; end if;
  select private.live_staff_role() into viewer_role;
  if viewer_role is null then select raw_app_meta_data->>'role' into viewer_role from auth.users where id=viewer; end if;
  if viewer_role not in ('admin','manager','barber') or viewer_role is null then
    raise exception 'REVIEWS_FORBIDDEN' using errcode='42501';
  end if;
  if p_page is null or p_page<1 or p_page>1000000 then raise exception 'INVALID_PAGE'; end if;
  -- Written reviews remain a separate, unreleased capability.
  if pg_catalog.to_regclass('private.customer_booking_reviews') is null then
    return jsonb_build_object('total',0,'rows','[]'::jsonb);
  end if;

  return (
    with accessible as (
      select v.booking_id,v.body,v.updated_at,r.shop_rating,r.barber_rating,
        b.branch_id,b.barber_id,b.customer_id
      from private.customer_booking_reviews v
      join private.customer_booking_ratings r on r.booking_id=v.booking_id
      join public.bookings b on b.id=v.booking_id
      where b.status='completed' and (
        viewer_role='admin' or
        (viewer_role='manager' and b.branch_id in (select public.get_user_branch_ids())) or
        (viewer_role='barber' and b.barber_id in (select id from public.barbers where user_id=viewer and status='active'))
      )
    ), page as (
      select * from accessible order by updated_at desc,booking_id limit 25 offset (p_page-1)*25
    )
    select jsonb_build_object('total',(select count(*) from accessible),'rows',
      coalesce((select jsonb_agg(jsonb_build_object(
        'id',p.booking_id,'review',p.body,'updated_at',p.updated_at,
        'shop_rating',p.shop_rating,'barber_rating',p.barber_rating,
        'shop',br.name,'shop_ar',br.name_ar,'barber',ba.name,'barber_ar',ba.name_ar,
        'reference',upper(left(replace(p.booking_id::text,'-',''),10))
      ) order by p.updated_at desc,p.booking_id)
      from page p join public.branches br on br.id=p.branch_id join public.barbers ba on ba.id=p.barber_id),'[]'::jsonb)
    )
  );
end;
$$;
ALTER FUNCTION "public"."shop_reviews"("p_page" integer) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."shop_settlements"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select settlement_api.dispatch(p_action,p_data,false);$$;
ALTER FUNCTION "public"."shop_settlements"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_booking_completion"("p_action" "text", "p_booking_id" "uuid", "p_method" "text" DEFAULT NULL::"text", "p_expected_due" bigint DEFAULT NULL::bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    SET "statement_timeout" TO '15s'
    AS $$
declare actor uuid:=auth.uid(); staff text:=private.live_staff_role(); b public.bookings%rowtype;
 shop uuid; paid bigint; due bigint; online_paid boolean; chosen text; received bigint:=0;
 last_method text;
begin
 if actor is null or staff is null or staff not in('manager','barber') or nullif(auth.jwt()->>'session_id','') is null then
  raise exception 'COMPLETION_FORBIDDEN' using errcode='42501';end if;
 if p_action is null or p_action not in('read','complete') then raise exception 'COMPLETION_INVALID';end if;
 select b0.branch_id into shop from public.bookings b0 where b0.id=p_booking_id and
  (staff='manager' and exists(select 1 from public.branches s where s.id=b0.branch_id and s.manager_id=actor)
   or staff='barber' and exists(select 1 from public.barbers r where r.id=b0.barber_id and r.branch_id=b0.branch_id and r.user_id=actor));
 if not found then raise exception 'COMPLETION_FORBIDDEN' using errcode='42501';end if;
 -- Same lock order as manager_finances: shop, then appointment.
 perform 1 from public.branches where id=shop for update;
 select * into b from public.bookings where id=p_booking_id for update;
 if b.id is null or not(staff='manager' and exists(select 1 from public.branches s where s.id=b.branch_id and s.manager_id=actor)
  or staff='barber' and exists(select 1 from public.barbers r where r.id=b.barber_id and r.branch_id=b.branch_id and r.user_id=actor)) then
  raise exception 'COMPLETION_FORBIDDEN' using errcode='42501';end if;
 if b.status not in('confirmed','completed') then raise exception 'COMPLETION_NOT_CONFIRMED';end if;
 if b.date+b.time+b.duration*interval'1 minute'>clock_timestamp() at time zone'Asia/Kuwait' then raise exception 'BOOKING_NOT_FINISHED';end if;
 if coalesce(to_jsonb(b)->>'online_payment_state','') in('pending_approval','awaiting_payment') then raise exception 'COMPLETION_NOT_CONFIRMED';end if;
 select coalesce(sum(e.signed_fils),0) into paid from private.shop_finance_entries e where e.booking_id=b.id;
 online_paid:=coalesce(to_jsonb(b)->>'online_payment_state','')='paid' or
  (b.price>0 and coalesce((select sum(r.amount_fils) from private.settlement_receipts r where r.booking_id=b.id),0)>=round(b.price*1000)::bigint);
 due:=case when online_paid then 0 else greatest(0,round(b.price*1000)::bigint-paid) end;
 select method into last_method from private.booking_completion_payments where booking_id=b.id order by completed_at desc,id limit 1;
 if p_action='read' then return jsonb_build_object('status',b.status,'onlinePaid',online_paid,'dueFils',due::text,
  'paidFils',case when online_paid then round(b.price*1000)::bigint else paid end::text,'method',last_method);end if;
 -- Retried/concurrent completion is harmless, including a lost HTTP response.
 if b.status='completed' then return jsonb_build_object('id',b.id);end if;
 if p_expected_due is distinct from due then raise exception 'COMPLETION_PAYMENT_CHANGED';end if;
 if due>0 and (p_method is null or p_method not in('cash','card','transfer','other','unpaid')) then raise exception 'COMPLETION_METHOD_REQUIRED';end if;
 chosen:=case when online_paid then 'online' when b.price=0 then 'free' when due=0 then 'recorded' else p_method end;
 if due>0 and chosen<>'unpaid' then
  received:=due;
  insert into private.shop_finance_entries(id,shop_id,booking_id,kind,amount_fils,signed_fils,occurred_on,method,reference,created_by)
   values(gen_random_uuid(),b.branch_id,b.id,'receipt',due,due,(clock_timestamp() at time zone'Asia/Kuwait')::date,chosen,'Booking completion',actor);
 end if;
 insert into private.booking_completion_payments(booking_id,method,received_fils,completed_by) values(b.id,chosen,received,actor);
 update public.bookings set status='completed',modified_by_type=staff,modified_by_user_id=actor where id=b.id;
 return jsonb_build_object('id',b.id);
end $$;
ALTER FUNCTION "public"."staff_booking_completion"("p_action" "text", "p_booking_id" "uuid", "p_method" "text", "p_expected_due" bigint) OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_can_read_customer"("p_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select case when private.live_staff_role() in ('admin','agent') then true
    when private.live_staff_role()='manager' then exists(select 1 from public.bookings b
      join public.branches s on s.id=b.branch_id where b.customer_id=p_id and s.manager_id=auth.uid())
    when private.live_staff_role()='barber' then exists(select 1 from public.bookings b
      join public.barbers r on r.id=b.barber_id where b.customer_id=p_id and r.user_id=auth.uid() and not r.manager_chair)
    else false end;
$$;
ALTER FUNCTION "public"."staff_can_read_customer"("p_id" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare role_name text:=private.live_staff_role(); shop_ids uuid[];
begin
  if role_name is null then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
  if role_name='manager' then
    shop_ids:=array(select distinct id from public.branches where manager_id=auth.uid() limit 2);
  elsif role_name='barber' then
    shop_ids:=array(select distinct branch_id from public.barbers where user_id=auth.uid() and not manager_chair limit 2);
  else
    shop_ids:=array(select id from public.branches order by id limit 1);
  end if;
  if cardinality(shop_ids)=1 then
    return public.staff_customer_lookup(p_country_code,p_phone,shop_ids[1]);
  end if;
  return null;
end
$$;
ALTER FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text", "p_branch_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare role_name text:=private.live_staff_role(); e164 text; contact public.customers%rowtype;
begin
  if role_name is null or p_branch_id is null or not (
    role_name in ('admin','agent')
    or (role_name='manager' and exists(select 1 from public.branches where id=p_branch_id and manager_id=auth.uid()))
    or (role_name='barber' and exists(select 1 from public.barbers where branch_id=p_branch_id and user_id=auth.uid() and not manager_chair))
  ) then raise exception 'NOT_AUTHORIZED' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('staff-contact-rate:'||auth.uid(),0));
  if (select count(*) from public.logs where user_id=auth.uid() and action='customer_lookup' and created_at>now()-interval '1 minute')>=30
  then raise exception 'RATE_LIMITED'; end if;
  e164:=private.canonical_phone(p_phone,p_country_code);
  if e164 is null or e164 !~ '^\+(965[569][0-9]{7}|9665[0-9]{8}|9715[0-9]{8}|973[0-9]{8}|974[3567][0-9]{7}|968[79][0-9]{7})$'
  then raise exception 'INVALID_PHONE'; end if;
  insert into public.logs(user_id,user_role,level,log_type,action,entity_type,message)
    values(auth.uid(),role_name,'info','action','customer_lookup','customer','Exact contact lookup');
  select c.* into contact from public.customers c
  where c.country_code=p_country_code and c.phone=substring(e164 from length(p_country_code)+1)
    and (role_name in ('admin','agent') or exists(
      select 1 from public.bookings b where b.customer_id=c.id and b.branch_id=p_branch_id
      and (role_name='manager' or exists(select 1 from public.barbers r where r.id=b.barber_id and r.user_id=auth.uid() and not r.manager_chair))
    ));
  if contact.id is null then return null; end if;
  if contact.status<>'active' then raise exception 'CUSTOMER_UNAVAILABLE'; end if;
  return jsonb_build_object('id',contact.id,'name',contact.name,'country_code',contact.country_code,'phone',contact.phone);
end
$_$;
ALTER FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text", "p_branch_id" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_factor_satisfied"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select (
 not exists(select 1 from auth.users u where u.id=auth.uid()and u.raw_app_meta_data->>'role' in('admin','agent'))
 and not exists(select 1 from auth.users u join auth.mfa_factors f on f.user_id=u.id where u.id=auth.uid()and u.raw_app_meta_data->>'role' in('manager','barber')and f.status='verified')
 ) or(auth.jwt()->>'aal'='aal2'and exists(select 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id
 where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=auth.uid()and s.aal='aal2'and f.status='verified'and f.factor_type='totp'and(s.not_after is null or s.not_after>now())));
$$;
ALTER FUNCTION "public"."staff_factor_satisfied"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date" DEFAULT NULL::"date") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare r text:=private.live_staff_role();
begin
 if r is null or not(r in('admin','agent') or r='manager' and exists(select 1 from public.branches where id=p_shop and manager_id=auth.uid())
 or r='barber' and exists(select 1 from public.barbers where id=p_barber and branch_id=p_shop and user_id=auth.uid() and not manager_chair)) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 return private.package_catalog(p_shop,p_barber,p_date);
end $$;
ALTER FUNCTION "public"."staff_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_package_terms"("p_booking" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare b public.bookings%rowtype;actor text:=private.live_staff_role();o private.package_offers%rowtype;
begin
 select * into b from public.bookings where id=p_booking;
 if actor is null or b.id is null or not(actor in('admin','agent') or actor='manager' and exists(select 1 from public.branches where id=b.branch_id and manager_id=auth.uid())
 or actor='barber' and exists(select 1 from public.barbers where id=b.barber_id and user_id=auth.uid() and not manager_chair)) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if b.package_offer_id is null then return null;end if;
 select * into o from private.package_offers where id=b.package_offer_id;
 return b.package_snapshot||jsonb_build_object('id',b.package_offer_id,'starts_on',o.starts_on,'ends_on',o.ends_on,
  'duration',(select sum((x->>'duration')::integer) from jsonb_array_elements(b.service_snapshot)x where (x->>'id')::uuid=any(array(select jsonb_array_elements_text(b.package_snapshot->'service_ids')::uuid))),
  'regular_price',(select sum((x->>'price')::numeric) from jsonb_array_elements(b.service_snapshot)x where (x->>'id')::uuid=any(array(select jsonb_array_elements_text(b.package_snapshot->'service_ids')::uuid))));
end $$;
ALTER FUNCTION "public"."staff_package_terms"("p_booking" "uuid") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_reports"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    SET "statement_timeout" TO '45s'
    AS $$
declare
 actor uuid:=auth.uid(); role_name text:=private.live_staff_role(); j private.staff_report_runs%rowtype;
 shops uuid[]; chairs uuid[]; own boolean; typ text; first_day date; last_day date;
 at_time timestamptz:=clock_timestamp(); today date:=(clock_timestamp()at time zone'Asia/Kuwait')::date;
 lower_at timestamptz; upper_at timestamptz; prev_lower timestamptz; prev_upper timestamptz;
 n integer; report_result jsonb; grouping text; rows jsonb; lines jsonb; demand jsonb; trend jsonb; options jsonb;
begin
 if actor is null or role_name is null or role_name not in('manager','barber')
 or nullif(auth.jwt()->>'session_id','') is null then raise exception 'REPORT_FORBIDDEN' using errcode='42501';end if;
 if p_action='options' then
  return jsonb_build_object('role',role_name,'shops',case when role_name='manager' then
   (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'nameAr',name_ar)order by name,id),'[]')from public.branches where manager_id=actor)else '[]'::jsonb end,
   'hasChair',exists(select 1 from public.barbers where user_id=actor));
 end if;
 if p_action='create' then
  perform pg_advisory_xact_lock(hashtextextended('staff-report:'||actor::text,0));
  -- Delete only expired report artifacts, never business records.
  delete from private.staff_report_runs where owner_id=actor and expires_at<=at_time;
  if (select count(*) from private.staff_report_runs where owner_id=actor and created_at>at_time-interval'1 hour')>=30
   then raise exception 'REPORT_RATE_LIMIT';end if;
  own:=role_name='barber' or coalesce((p_data->>'personal')::boolean,false);
  typ:=coalesce(p_data->>'type','overview');
  if typ not in('overview','shops','barbers','services','bookings','customers','demand','ratings') or own and typ in('shops','barbers') then raise exception 'REPORT_INVALID_FILTER';end if;
  if own then
   select array_agg(id)into chairs from public.barbers where user_id=actor;
   if cardinality(coalesce(chairs,'{}'))=0 then raise exception 'REPORT_NO_CHAIR';end if;
  end if;
  if role_name='manager' then
   if p_data->'shopIds' is null or p_data->'shopIds'='[]'::jsonb then
    select coalesce(array_agg(id),'{}')into shops from public.branches where manager_id=actor;
   else
    select array_agg(distinct value::uuid)into shops from jsonb_array_elements_text(p_data->'shopIds');
   end if;
   if cardinality(coalesce(shops,'{}'))=0 then raise exception 'REPORT_NO_SHOPS';end if;
   if cardinality(shops)>500 or exists(select 1 from unnest(shops)x where not exists(select 1 from public.branches b where b.id=x and b.manager_id=actor))
    then raise exception 'REPORT_FORBIDDEN' using errcode='42501';end if;
  else
   if p_data->'shopIds' is not null and p_data->'shopIds'<>'[]'::jsonb then raise exception 'REPORT_FORBIDDEN'using errcode='42501';end if;
   -- Personal history follows the existing linked barber ID, including old shops.
   select coalesce(array_agg(distinct id),'{}')into shops from (
    select branch_id id from public.barbers where id=any(chairs)
    union select branch_id from public.bookings where barber_id=any(chairs)) s;
  end if;
  first_day:=(p_data->>'from')::date;last_day:=(p_data->>'to')::date;
  if p_data->>'preset'='month' then first_day:=date_trunc('month',today)::date;last_day:=today;
  elsif p_data->>'preset'='lastMonth' then first_day:=(date_trunc('month',today)-interval'1 month')::date;last_day:=date_trunc('month',today)::date-1;end if;
  if first_day is null or last_day is null or last_day<first_day or last_day-first_day>365 or first_day<date'2000-01-01' or last_day>today+366 then raise exception 'REPORT_INVALID_RANGE';end if;
  lower_at:=first_day::timestamp at time zone'Asia/Kuwait';
  upper_at:=case when p_data->>'preset'='month' then at_time else (last_day+1)::timestamp at time zone'Asia/Kuwait' end;
  if p_data->>'preset'='month' or first_day=date_trunc('month',first_day)::date and last_day=(first_day+interval'1 month')::date-1 then
   prev_lower:=(first_day-interval'1 month')at time zone'Asia/Kuwait';
   prev_upper:=case when p_data->>'preset'='month' then least(lower_at,prev_lower+(upper_at-lower_at)) else lower_at end;
  else prev_upper:=lower_at;prev_lower:=lower_at-(upper_at-lower_at);end if;
  insert into private.staff_report_runs(owner_id,actor_role,personal,shop_ids,barber_ids,report_type,from_date,to_date,current_from,current_until,previous_from,previous_until,created_at)
   values(actor,role_name,own,shops,chairs,typ,first_day,last_day,lower_at,upper_at,prev_lower,prev_upper,at_time)returning *into j;
  return jsonb_build_object('id',j.id,'state',j.state);
 end if;
 select *into j from private.staff_report_runs where id=(p_data->>'id')::uuid and owner_id=actor;
 if j.id is null then raise exception 'REPORT_NOT_FOUND'using errcode='42501';end if;
 if j.expires_at<=at_time then raise exception 'REPORT_EXPIRED';end if;
 if j.actor_role<>role_name or role_name='manager'and exists(select 1 from unnest(j.shop_ids)x where not exists(select 1 from public.branches b where b.id=x and b.manager_id=actor))
 or j.personal and exists(select 1 from unnest(j.barber_ids)x where not exists(select 1 from public.barbers b where b.id=x and b.user_id=actor))
 then raise exception 'REPORT_FORBIDDEN'using errcode='42501';end if;
 if p_action='fail' then
  update private.staff_report_runs set state='failed',error_code='REPORT_FAILED'where id=j.id and state='queued';return '{}'::jsonb;
 end if;
 if p_action='build' then
  select *into j from private.staff_report_runs where id=j.id for update;
  if j.state<>'queued' then return jsonb_build_object('id',j.id,'state',j.state);end if;
  begin
   -- Capture both periods, identity, ratings, prices and customer classification
   -- in ONE statement snapshot. All subsequent aggregates use only these rows.
   insert into private.staff_report_rows(run_id,booking_id,ordinal,period,branch_id,barber_id,customer_id,day,starts_at,ends_at,minutes,amount,status,is_returning,shop_rating,barber_rating,payload)
   select j.id,b.id,row_number()over(order by b.date desc,b.time desc,b.id),
    case when (b.date+b.time)at time zone'Asia/Kuwait'>=j.current_from then 'current'else'previous'end,
    b.branch_id,b.barber_id,b.customer_id,b.date,(b.date+b.time)at time zone'Asia/Kuwait',
    (b.date+b.time+b.duration*interval'1 minute')at time zone'Asia/Kuwait',b.duration,b.price,b.status,
    exists(select 1 from public.bookings old where old.customer_id=b.customer_id and old.status='completed'and old.branch_id=any(j.shop_ids)
      and(not j.personal or old.barber_id=any(j.barber_ids))and old.date<case when (b.date+b.time)at time zone'Asia/Kuwait'>=j.current_from then j.from_date else(j.previous_from at time zone'Asia/Kuwait')::date end),
    rating.shop_rating,rating.barber_rating,
    jsonb_build_object('id',b.id,'shopId',b.branch_id,'barberId',b.barber_id,'customerId',b.customer_id,
     'shopName',shop.name,'shopNameAr',shop.name_ar,'barberName',barber.name,'barberNameAr',barber.name_ar,
     'customerName',customer.name,'customerNameAr',customer.name_ar,'date',b.date,'time',b.time,'duration',b.duration,
     'salesFils',round(b.price*1000)::bigint::text,'status',b.status,'shopRating',rating.shop_rating,'barberRating',rating.barber_rating,'services',b.service_snapshot,'package',b.package_snapshot)
   from public.bookings b join public.branches shop on shop.id=b.branch_id join public.barbers barber on barber.id=b.barber_id
   left join public.customers customer on customer.id=b.customer_id left join private.customer_booking_ratings rating on rating.booking_id=b.id
   where b.branch_id=any(j.shop_ids)and(not j.personal or b.barber_id=any(j.barber_ids))
    and b.date between (j.previous_from at time zone'Asia/Kuwait')::date and j.to_date
    and ((b.date+b.time)at time zone'Asia/Kuwait'>=j.current_from and(b.date+b.time)at time zone'Asia/Kuwait'<j.current_until
      or(b.date+b.time)at time zone'Asia/Kuwait'>=j.previous_from and(b.date+b.time)at time zone'Asia/Kuwait'<j.previous_until)
   order by b.date desc,b.time desc,b.id limit 200001;
   get diagnostics n=row_count;
   if n>200000 or(select count(*)from private.staff_report_rows where run_id=j.id and period='current')>100000 then raise exception 'REPORT_TOO_LARGE';end if;

   select coalesce(jsonb_agg(jsonb_build_object('date',day,'salesFils',sales::text,'completed',completed)order by day),'[]')into trend from(
    select day,coalesce(round(sum(amount)filter(where status='completed')*1000),0)::bigint sales,count(*)filter(where status='completed')completed
    from private.staff_report_rows where run_id=j.id and period='current'group by day)t;
   select coalesce(jsonb_agg(jsonb_build_object('dayOfWeek',dow,'hour',start_hour,'completed',completed,'minutes',minutes)order by dow,start_hour),'[]')into demand from(
    select extract(isodow from day)::integer dow,extract(hour from starts_at at time zone'Asia/Kuwait')::integer start_hour,
    count(*)filter(where status='completed') completed,coalesce(sum(minutes)filter(where status='completed'),0)minutes
    from private.staff_report_rows where run_id=j.id and period='current'group by 1,2)d;

   -- Package price once, standalone/add-on historical prices once; included
   -- services are usage-only. Any mismatch has a visible reconciliation bucket.
   with selected as(select *from private.staff_report_rows where run_id=j.id and period='current'and status='completed'),
   item as(
    select booking_id,'package:'||(payload->'package'->>'id') key,'package' kind,payload->'package'->>'name' name,payload->'package'->>'name_ar'name_ar,
     private.report_number(payload->'package'->>'price')amount from selected where private.report_number(payload->'package'->>'price')is not null
    union all
    select r.booking_id,case when coalesce(r.payload->'package'->'service_ids','[]')? (x->>'id')then'included:'else'service:'end||(x->>'id'),
     case when coalesce(r.payload->'package'->'service_ids','[]')?(x->>'id')then'included'else'service'end,x->>'name',x->>'name_ar',
     case when coalesce(r.payload->'package'->'service_ids','[]')?(x->>'id')then null else private.report_number(x->>'price')*coalesce(private.report_number(x->>'quantity'),1)end
    from selected r cross join lateral jsonb_array_elements(coalesce(r.payload->'services','[]'))x
   ), allocations as(select booking_id,sum(amount)amount from item group by booking_id), reconciled as(
    select *from item union all select r.booking_id,'unallocated','unallocated','Unallocated',null,r.amount-coalesce(a.amount,0)
     from selected r left join allocations a on a.booking_id=r.booking_id where r.amount<>coalesce(a.amount,0)
   )select coalesce(jsonb_agg(jsonb_build_object('id',key,'kind',kind,'name',name,'nameAr',name_ar,'completed',visits,'salesFils',case when amount is null then null else round(amount*1000)::bigint::text end)order by amount desc nulls last,key),'[]')into lines from(
    select key,kind,max(name)name,max(name_ar)name_ar,count(distinct booking_id)visits,sum(amount)amount from reconciled group by key,kind)l;

   grouping:=case when j.report_type='overview' then case when j.personal then 'services'when cardinality(j.shop_ids)=1 then'barbers'else'shops'end
    when j.report_type in('ratings','demand','bookings') then case when j.personal then'services'else'barbers'end else j.report_type end;
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'nameAr',name_ar)order by name,id),'[]')into options from public.branches where id=any(j.shop_ids);
   if grouping='services'then
    insert into private.staff_report_groups select j.id,ord,item from jsonb_array_elements(lines)with ordinality x(item,ord);
   else
    insert into private.staff_report_groups select j.id,ord,item from private.report_breakdown(j.id,grouping)with ordinality x(item,ord);
   end if;
   report_result:=jsonb_build_object('summary',private.report_totals(j.id,'current'),'previous',private.report_totals(j.id,'previous'),
    'grouping',grouping,'breakdown',(select coalesce(jsonb_agg(payload order by ordinal),'[]')from(select payload,ordinal from private.staff_report_groups where run_id=j.id order by ordinal limit 20)g),
    'breakdownTotal',(select count(*)from private.staff_report_groups where run_id=j.id),
    'trend',trend,'demand',demand,'shops',options,
    'coverage',jsonb_build_object('occupancy',false,'rescheduleEvents',false));
   select count(*)into n from private.staff_report_rows where run_id=j.id and period='current';
   update private.staff_report_runs set state='ready',result=report_result,row_count=n where id=j.id;
  exception when others then
   update private.staff_report_runs set state='failed',error_code=case when sqlerrm='REPORT_TOO_LARGE'then'REPORT_TOO_LARGE'else'REPORT_FAILED'end where id=j.id;
  end;
 end if;
 select *into j from private.staff_report_runs where id=j.id;
 if j.state='queued'and j.created_at<at_time-interval'3 minutes'then
  update private.staff_report_runs set state='failed',error_code='REPORT_FAILED'where id=j.id returning *into j;
 end if;
 if p_action in('rows','groups') then
  if j.state<>'ready'then raise exception 'REPORT_NOT_READY';end if;
  n:=least(500,greatest(1,coalesce((p_data->>'limit')::integer,25)));
  if p_action='groups'then
   select coalesce(jsonb_agg(payload||jsonb_build_object('ordinal',ordinal)order by ordinal),'[]')into rows from(
    select payload,ordinal from private.staff_report_groups where run_id=j.id and ordinal>greatest(0,coalesce((p_data->>'after')::bigint,0))order by ordinal limit n+1)g;
   return jsonb_build_object('rows',rows,'total',j.result->'breakdownTotal');
  end if;
  select coalesce(jsonb_agg(payload||jsonb_build_object('ordinal',ordinal)order by ordinal),'[]')into rows from(
   select payload,ordinal from private.staff_report_rows where run_id=j.id and period='current'and ordinal>greatest(0,coalesce((p_data->>'after')::bigint,0))
    and(coalesce(p_data->>'status','')=''or case when p_data->>'status'='needs_status'then status in('pending','confirmed')and ends_at<=j.created_at else status=p_data->>'status'end)
    and(coalesce(p_data->>'search','')=''or payload->>'customerName'ilike'%'||left(p_data->>'search',100)||'%'or payload->>'customerNameAr'ilike'%'||left(p_data->>'search',100)||'%')
   order by ordinal limit n+1)page;
  return jsonb_build_object('rows',rows,'total',j.row_count);
 end if;
 if p_action not in('get','build')then raise exception 'REPORT_INVALID_ACTION';end if;
 return jsonb_build_object('id',j.id,'state',j.state,'error',j.error_code,'type',j.report_type,'personal',j.personal,
  'from',j.from_date,'to',j.to_date,'currentUntil',j.current_until,'previousFrom',j.previous_from,'previousUntil',j.previous_until,
  'createdAt',j.created_at,'expiresAt',j.expires_at,'total',j.row_count,'result',j.result);
end $$;
ALTER FUNCTION "public"."staff_reports"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_save_booking"("p_id" "uuid", "p_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$ select private.staff_save_booking(p_id,p_data); $$;
ALTER FUNCTION "public"."staff_save_booking"("p_id" "uuid", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."staff_token_factor_satisfied"("p_user" "uuid", "p_session" "uuid", "p_aal" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.staff_session_factor_satisfied(p_user,p_session) and (
    p_aal='aal2' or not exists(select 1 from auth.users u join auth.mfa_factors f on f.user_id=u.id
      where u.id=p_user and u.raw_app_meta_data->>'role' in ('admin','manager','barber','agent') and f.status='verified'));
$$;
ALTER FUNCTION "public"."staff_token_factor_satisfied"("p_user" "uuid", "p_session" "uuid", "p_aal" "text") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."subscription_billing"("p_action" "text", "p_data" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$select subscription_billing.billing_api(p_action,p_data);$$;
ALTER FUNCTION "public"."subscription_billing"("p_action" "text", "p_data" "jsonb") OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."update_customer_booking_stats"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Update total_bookings and last_booking_date for the customer
  IF NEW.customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET 
      total_bookings = (
        SELECT COUNT(*) FROM public.bookings 
        WHERE customer_id = NEW.customer_id 
        AND status NOT IN ('cancelled', 'no_show')
      ),
      last_booking_date = (
        SELECT MAX(date) FROM public.bookings 
        WHERE customer_id = NEW.customer_id
        AND status NOT IN ('cancelled', 'no_show')
      ),
      updated_at = NOW()
    WHERE id = NEW.customer_id;
  END IF;
  
  -- Also update old customer if customer_id changed
  IF TG_OP = 'UPDATE' AND OLD.customer_id IS DISTINCT FROM NEW.customer_id AND OLD.customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET 
      total_bookings = (
        SELECT COUNT(*) FROM public.bookings 
        WHERE customer_id = OLD.customer_id 
        AND status NOT IN ('cancelled', 'no_show')
      ),
      last_booking_date = (
        SELECT MAX(date) FROM public.bookings 
        WHERE customer_id = OLD.customer_id
        AND status NOT IN ('cancelled', 'no_show')
      ),
      updated_at = NOW()
    WHERE id = OLD.customer_id;
  END IF;
  
  RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."update_customer_booking_stats"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."update_notification_preferences_timestamp"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
    -- Update the timestamp based on which column changed
    IF OLD.new_bookings IS DISTINCT FROM NEW.new_bookings THEN
        NEW.new_bookings_enabled_at = CASE WHEN NEW.new_bookings THEN NOW() ELSE NULL END;
    END IF;
    IF OLD.booking_updates IS DISTINCT FROM NEW.booking_updates THEN
        NEW.booking_updates_enabled_at = CASE WHEN NEW.booking_updates THEN NOW() ELSE NULL END;
    END IF;
    IF OLD.cancellations IS DISTINCT FROM NEW.cancellations THEN
        NEW.cancellations_enabled_at = CASE WHEN NEW.cancellations THEN NOW() ELSE NULL END;
    END IF;
    IF OLD.system_alerts IS DISTINCT FROM NEW.system_alerts THEN
        NEW.system_alerts_enabled_at = CASE WHEN NEW.system_alerts THEN NOW() ELSE NULL END;
    END IF;
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."update_notification_preferences_timestamp"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."update_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."update_updated_at"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."update_whatsapp_conversation_timestamp"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
ALTER FUNCTION "public"."update_whatsapp_conversation_timestamp"() OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."customers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(255) NOT NULL,
    "name_ar" character varying(255),
    "country_code" character varying(10) DEFAULT '+965'::character varying NOT NULL,
    "phone" character varying(20),
    "email" character varying(255),
    "preferred_barber_id" "uuid",
    "preferred_branch_id" "uuid",
    "status" character varying(20) DEFAULT 'active'::character varying NOT NULL,
    "total_bookings" integer DEFAULT 0,
    "last_booking_date" "date",
    "created_by_type" character varying(50),
    "created_by_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "account_deleted_at" timestamp with time zone,
    "booking_contact_phone" "text",
    CONSTRAINT "customers_status_check" CHECK ((("status")::"text" = ANY (ARRAY[('active'::character varying)::"text", ('inactive'::character varying)::"text", ('blocked'::character varying)::"text"])))
);
ALTER TABLE "public"."customers" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."admin_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "setting_key" character varying(100) NOT NULL,
    "setting_value" "jsonb" NOT NULL,
    "description" "text",
    "category" character varying(50) NOT NULL,
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "admin_settings_category_check" CHECK ((("category")::"text" = ANY (ARRAY[('general'::character varying)::"text", ('notifications'::character varying)::"text", ('security'::character varying)::"text", ('branding'::character varying)::"text", ('limits'::character varying)::"text", ('business_defaults'::character varying)::"text", ('booking_rules'::character varying)::"text", ('financial'::character varying)::"text", ('features'::character varying)::"text"]))),
    CONSTRAINT "admin_settings_group_booking_max_people" CHECK (((("setting_key")::"text" <> 'customer_group_booking_max_people'::"text") OR (("jsonb_typeof"("setting_value") = 'number'::"text") AND (("setting_value")::"text" ~ '^[0-9]{1,2}$'::"text") AND (((("setting_value")::"text")::integer >= 2) AND ((("setting_value")::"text")::integer <= 10))))),
    CONSTRAINT "admin_settings_saved_people_limit" CHECK (((("setting_key")::"text" <> 'customer_saved_people_limit'::"text") OR (("jsonb_typeof"("setting_value") = 'number'::"text") AND (("setting_value")::"text" ~ '^[0-9]{1,2}$'::"text") AND (((("setting_value")::"text")::integer >= 1) AND ((("setting_value")::"text")::integer <= 20)))))
);
ALTER TABLE "public"."admin_settings" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."areas" (
    "id" integer NOT NULL,
    "governorate_id" integer NOT NULL,
    "name_en" "text" NOT NULL,
    "name_ar" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);
ALTER TABLE "public"."areas" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "admin_user_id" "uuid" NOT NULL,
    "action_type" character varying(50) NOT NULL,
    "target_user_id" "uuid",
    "target_entity_type" character varying(50),
    "target_entity_id" "uuid",
    "old_values" "jsonb",
    "new_values" "jsonb",
    "ip_address" "inet",
    "user_agent" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "audit_logs_action_type_check" CHECK ((("action_type")::"text" = ANY (ARRAY[('user_created'::character varying)::"text", ('user_updated'::character varying)::"text", ('user_disabled'::character varying)::"text", ('user_enabled'::character varying)::"text", ('user_deleted'::character varying)::"text", ('settings_changed'::character varying)::"text", ('role_assigned'::character varying)::"text", ('branch_modified'::character varying)::"text", ('barber_modified'::character varying)::"text", ('service_modified'::character varying)::"text", ('booking_modified'::character varying)::"text", ('data_export'::character varying)::"text", ('security_event'::character varying)::"text", ('system_config'::character varying)::"text", ('location_modified'::character varying)::"text", ('login_success'::character varying)::"text", ('login_failure'::character varying)::"text", ('logout'::character varying)::"text", ('password_reset_requested'::character varying)::"text", ('password_reset_completed'::character varying)::"text", ('permission_denied'::character varying)::"text", ('suspicious_activity'::character varying)::"text", ('session_expired'::character varying)::"text", ('account_locked'::character varying)::"text", ('account_unlocked'::character varying)::"text", ('manager_enabled'::character varying)::"text", ('manager_disabled'::character varying)::"text", ('barber_enabled'::character varying)::"text", ('barber_disabled'::character varying)::"text", ('template_updated'::character varying)::"text", ('bulk_operation'::character varying)::"text", ('import_data'::character varying)::"text"])))
);
ALTER TABLE "public"."audit_logs" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."booking_reminders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "booking_id" "uuid",
    "reminder_type" "text" DEFAULT '1_hour'::"text" NOT NULL,
    "scheduled_at" timestamp with time zone NOT NULL,
    "sent_at" timestamp with time zone,
    "status" "text" DEFAULT 'pending'::"text",
    "error_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "booking_reminders_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'sent'::"text", 'failed'::"text", 'cancelled'::"text"])))
);
ALTER TABLE "public"."booking_reminders" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."customer_staff_details" (
    "customer_id" "uuid" NOT NULL,
    "notes" "text",
    "tags" "text"[] DEFAULT '{}'::"text"[] NOT NULL
);
ALTER TABLE "public"."customer_staff_details" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."governorates" (
    "id" integer NOT NULL,
    "name_en" "text" NOT NULL,
    "name_ar" "text" NOT NULL,
    "code" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);
ALTER TABLE "public"."governorates" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "level" character varying(10) NOT NULL,
    "log_type" character varying(20) NOT NULL,
    "user_id" "uuid",
    "user_role" character varying(20),
    "branch_id" "uuid",
    "barber_id" "uuid",
    "entity_type" character varying(50),
    "entity_id" "uuid",
    "action" character varying(50),
    "message" "text" NOT NULL,
    "stack_trace" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "user_agent" "text",
    "page_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "session_id" "uuid",
    "request_id" "uuid" DEFAULT "gen_random_uuid"(),
    "client_ip_hash" "text",
    "server_verified" boolean DEFAULT false NOT NULL,
    CONSTRAINT "logs_level_check" CHECK ((("level")::"text" = ANY (ARRAY[('error'::character varying)::"text", ('warning'::character varying)::"text", ('info'::character varying)::"text", ('debug'::character varying)::"text"]))),
    CONSTRAINT "logs_log_type_check" CHECK ((("log_type")::"text" = ANY (ARRAY[('error'::character varying)::"text", ('action'::character varying)::"text", ('navigation'::character varying)::"text", ('system'::character varying)::"text", ('auth'::character varying)::"text"])))
);
ALTER TABLE "public"."logs" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."notification_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "template_key" character varying(100) NOT NULL,
    "title_en" character varying(255) NOT NULL,
    "title_ar" character varying(255),
    "message_en" "text" NOT NULL,
    "message_ar" "text",
    "variables" "jsonb" DEFAULT '[]'::"jsonb",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);
ALTER TABLE "public"."notification_templates" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "recipient_user_id" "uuid",
    "recipient_branch_id" "uuid",
    "recipient_role" character varying(20),
    "type" character varying(50) NOT NULL,
    "title" character varying(255) NOT NULL,
    "message" "text" NOT NULL,
    "entity_type" character varying(50),
    "entity_id" "uuid",
    "is_read" boolean DEFAULT false,
    "read_at" timestamp with time zone,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "event_id" "uuid",
    CONSTRAINT "notifications_recipient_role_check" CHECK ((("recipient_role")::"text" = ANY (ARRAY[('manager'::character varying)::"text", ('barber'::character varying)::"text"]))),
    CONSTRAINT "notifications_type_check" CHECK ((("type")::"text" = ANY ((ARRAY['booking_created'::character varying, 'booking_cancelled'::character varying, 'booking_completed'::character varying, 'booking_status_changed'::character varying, 'booking_updated'::character varying, 'booking_reassigned'::character varying, 'booking_reminder'::character varying, 'barber_invite_accepted'::character varying, 'barber_availability_updated'::character varying, 'barber_profile_updated'::character varying, 'low_availability_warning'::character varying, 'system_alert'::character varying])::"text"[])))
);
ALTER TABLE "public"."notifications" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."rate_limits" (
    "phone_number" character varying(20) NOT NULL,
    "minute_count" integer DEFAULT 0,
    "minute_window_start" bigint NOT NULL,
    "hour_count" integer DEFAULT 0,
    "hour_window_start" bigint NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"()
);
ALTER TABLE "public"."rate_limits" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."services" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "branch_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "duration" integer DEFAULT 30 NOT NULL,
    "price" numeric(12,3) NOT NULL,
    "status" "text" DEFAULT 'active'::"text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "name_ar" "text",
    CONSTRAINT "services_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'inactive'::"text"])))
);
ALTER TABLE "public"."services" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."suspicious_activities" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "activity_type" "text" NOT NULL,
    "severity" "text" DEFAULT 'medium'::"text" NOT NULL,
    "description" "text" NOT NULL,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "source_ip" "text",
    "resolved" boolean DEFAULT false,
    "resolved_at" timestamp with time zone,
    "resolved_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"()
);
ALTER TABLE "public"."suspicious_activities" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."user_notification_preferences" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "new_bookings" boolean DEFAULT true NOT NULL,
    "booking_updates" boolean DEFAULT true NOT NULL,
    "cancellations" boolean DEFAULT true NOT NULL,
    "barber_updates" boolean DEFAULT true NOT NULL,
    "team_invites" boolean DEFAULT true NOT NULL,
    "system_alerts" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "new_bookings_enabled_at" timestamp with time zone DEFAULT "now"(),
    "booking_updates_enabled_at" timestamp with time zone DEFAULT "now"(),
    "cancellations_enabled_at" timestamp with time zone DEFAULT "now"(),
    "system_alerts_enabled_at" timestamp with time zone DEFAULT "now"()
);
ALTER TABLE "public"."user_notification_preferences" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."user_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "theme" character varying(10) DEFAULT 'dark'::character varying,
    "language" character varying(5) DEFAULT 'en'::character varying,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "user_settings_language_check" CHECK ((("language")::"text" = ANY (ARRAY[('en'::character varying)::"text", ('ar'::character varying)::"text"]))),
    CONSTRAINT "user_settings_theme_check" CHECK ((("theme")::"text" = ANY (ARRAY[('dark'::character varying)::"text", ('light'::character varying)::"text", ('system'::character varying)::"text"])))
);
ALTER TABLE "public"."user_settings" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."whatsapp_conversations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "phone_number" "text" NOT NULL,
    "phone_country_code" "text" DEFAULT '+965'::"text",
    "customer_name" "text",
    "current_state" "text" DEFAULT 'greeting'::"text",
    "context" "jsonb" DEFAULT '{}'::"jsonb",
    "language" "text" DEFAULT 'ar'::"text",
    "last_message_at" timestamp with time zone DEFAULT "now"(),
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "current_session_id" "uuid" DEFAULT "gen_random_uuid"()
);
ALTER TABLE "public"."whatsapp_conversations" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."whatsapp_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "conversation_id" "uuid",
    "phone_number" "text",
    "log_level" "text" NOT NULL,
    "event_type" "text" NOT NULL,
    "message" "text" NOT NULL,
    "inbound_message" "text",
    "outbound_message" "text",
    "tool_name" "text",
    "tool_input" "jsonb",
    "tool_output" "jsonb",
    "error_code" "text",
    "error_message" "text",
    "stack_trace" "text",
    "context_snapshot" "jsonb",
    "execution_time_ms" integer,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "whatsapp_logs_log_level_check" CHECK (("log_level" = ANY (ARRAY['debug'::"text", 'info'::"text", 'warn'::"text", 'error'::"text"])))
);
ALTER TABLE "public"."whatsapp_logs" OWNER TO "postgres";
CREATE TABLE IF NOT EXISTS "public"."whatsapp_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "conversation_id" "uuid",
    "whatsapp_message_id" "text",
    "direction" "text" NOT NULL,
    "message_type" "text" DEFAULT 'text'::"text",
    "content" "text" NOT NULL,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "status" "text" DEFAULT 'sent'::"text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "session_id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    CONSTRAINT "whatsapp_messages_direction_check" CHECK (("direction" = ANY (ARRAY['inbound'::"text", 'outbound'::"text"]))),
    CONSTRAINT "whatsapp_messages_status_check" CHECK (("status" = ANY (ARRAY['sent'::"text", 'delivered'::"text", 'read'::"text", 'failed'::"text"])))
);
ALTER TABLE "public"."whatsapp_messages" OWNER TO "postgres";
ALTER TABLE ONLY "public"."admin_settings"
    ADD CONSTRAINT "admin_settings_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."admin_settings"
    ADD CONSTRAINT "admin_settings_setting_key_key" UNIQUE ("setting_key");
ALTER TABLE ONLY "public"."areas"
    ADD CONSTRAINT "areas_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."barbers"
    ADD CONSTRAINT "barbers_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."booking_reminders"
    ADD CONSTRAINT "booking_reminders_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."branches"
    ADD CONSTRAINT "branches_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."customer_staff_details"
    ADD CONSTRAINT "customer_staff_details_pkey" PRIMARY KEY ("customer_id");
ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_phone_unique" UNIQUE ("country_code", "phone");
ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."governorates"
    ADD CONSTRAINT "governorates_code_key" UNIQUE ("code");
ALTER TABLE ONLY "public"."governorates"
    ADD CONSTRAINT "governorates_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."logs"
    ADD CONSTRAINT "logs_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."notification_templates"
    ADD CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."notification_templates"
    ADD CONSTRAINT "notification_templates_template_key_key" UNIQUE ("template_key");
ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."rate_limits"
    ADD CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("phone_number");
ALTER TABLE ONLY "public"."services"
    ADD CONSTRAINT "services_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."suspicious_activities"
    ADD CONSTRAINT "suspicious_activities_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."user_notification_preferences"
    ADD CONSTRAINT "unique_user_preferences" UNIQUE ("user_id");
ALTER TABLE ONLY "public"."user_notification_preferences"
    ADD CONSTRAINT "user_notification_preferences_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_user_id_key" UNIQUE ("user_id");
ALTER TABLE ONLY "public"."whatsapp_conversations"
    ADD CONSTRAINT "whatsapp_conversations_phone_number_phone_country_code_key" UNIQUE ("phone_number", "phone_country_code");
ALTER TABLE ONLY "public"."whatsapp_conversations"
    ADD CONSTRAINT "whatsapp_conversations_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."whatsapp_logs"
    ADD CONSTRAINT "whatsapp_logs_pkey" PRIMARY KEY ("id");
ALTER TABLE ONLY "public"."whatsapp_messages"
    ADD CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id");
CREATE INDEX "barbers_billing_active_capacity" ON "public"."barbers" USING "btree" ("branch_id", COALESCE("user_id", "id")) WHERE (("status" = 'active'::"text") AND (("management_mode" = 'managed'::"text") OR "manager_chair" OR (("user_id" IS NOT NULL) AND ((COALESCE("invite_status", 'accepted'::character varying))::"text" = 'accepted'::"text"))));
CREATE INDEX "barbers_discovery_name" ON "public"."barbers" USING "gin" ("lower"((("name" || ' '::"text") || COALESCE("name_ar", ''::"text"))) "extensions"."gin_trgm_ops") WHERE ("status" = 'active'::"text");
CREATE INDEX "barbers_discovery_order" ON "public"."barbers" USING "btree" ("lower"("name"), "id") WHERE ("status" = 'active'::"text");
CREATE UNIQUE INDEX "barbers_one_manager_chair" ON "public"."barbers" USING "btree" ("user_id") WHERE "manager_chair";
CREATE INDEX "bookings_active_schedule_gist" ON "public"."bookings" USING "gist" ("barber_id", "tsrange"(("date" + "time"), (("date" + "time") + (("duration")::double precision * '00:01:00'::interval)), '[)'::"text")) WHERE ("status" <> ALL (ARRAY['cancelled'::"text", 'no_show'::"text"]));
CREATE INDEX "bookings_group_id_idx" ON "public"."bookings" USING "btree" ("group_id") WHERE ("group_id" IS NOT NULL);
CREATE INDEX "bookings_package_offer" ON "public"."bookings" USING "btree" ("package_offer_id") WHERE ("package_offer_id" IS NOT NULL);
CREATE INDEX "bookings_report_barber_date" ON "public"."bookings" USING "btree" ("barber_id", "date", "id");
CREATE INDEX "bookings_report_customer_completed" ON "public"."bookings" USING "btree" ("customer_id", "branch_id", "date") WHERE ("status" = 'completed'::"text");
CREATE INDEX "bookings_report_shop_date" ON "public"."bookings" USING "btree" ("branch_id", "date", "id");
CREATE INDEX "branches_discovery_city" ON "public"."branches" USING "btree" ("city", "name", "id") WHERE (("status" = 'active'::"text") AND ("publication_state" = 'published'::"text"));
CREATE INDEX "branches_discovery_name" ON "public"."branches" USING "gin" ("lower"((((("name" || ' '::"text") || COALESCE("name_ar", ''::"text")) || ' '::"text") || COALESCE("city", ''::"text"))) "extensions"."gin_trgm_ops") WHERE (("status" = 'active'::"text") AND ("publication_state" = 'published'::"text"));
CREATE INDEX "idx_admin_settings_category" ON "public"."admin_settings" USING "btree" ("category");
CREATE INDEX "idx_admin_settings_key" ON "public"."admin_settings" USING "btree" ("setting_key");
CREATE INDEX "idx_areas_governorate" ON "public"."areas" USING "btree" ("governorate_id");
CREATE INDEX "idx_audit_logs_action_type" ON "public"."audit_logs" USING "btree" ("action_type");
CREATE INDEX "idx_audit_logs_admin_user" ON "public"."audit_logs" USING "btree" ("admin_user_id");
CREATE INDEX "idx_audit_logs_created_at" ON "public"."audit_logs" USING "btree" ("created_at" DESC);
CREATE INDEX "idx_audit_logs_target_entity" ON "public"."audit_logs" USING "btree" ("target_entity_type", "target_entity_id") WHERE ("target_entity_id" IS NOT NULL);
CREATE INDEX "idx_audit_logs_target_user" ON "public"."audit_logs" USING "btree" ("target_user_id") WHERE ("target_user_id" IS NOT NULL);
CREATE INDEX "idx_barbers_branch_id" ON "public"."barbers" USING "btree" ("branch_id");
CREATE INDEX "idx_barbers_user_id" ON "public"."barbers" USING "btree" ("user_id");
CREATE INDEX "idx_bookings_added_by_type" ON "public"."bookings" USING "btree" ("added_by_type");
CREATE INDEX "idx_bookings_barber_id" ON "public"."bookings" USING "btree" ("barber_id");
CREATE INDEX "idx_bookings_branch_id" ON "public"."bookings" USING "btree" ("branch_id");
CREATE INDEX "idx_bookings_conflict_check" ON "public"."bookings" USING "btree" ("barber_id", "date", "time") WHERE ("status" <> ALL (ARRAY['cancelled'::"text", 'no_show'::"text"]));
CREATE INDEX "idx_bookings_customer_id" ON "public"."bookings" USING "btree" ("customer_id");
CREATE INDEX "idx_bookings_date" ON "public"."bookings" USING "btree" ("date");
CREATE INDEX "idx_bookings_modified_by_type" ON "public"."bookings" USING "btree" ("modified_by_type");
CREATE INDEX "idx_bookings_status" ON "public"."bookings" USING "btree" ("status");
CREATE INDEX "idx_branches_area" ON "public"."branches" USING "btree" ("area_id");
CREATE INDEX "idx_branches_governorate" ON "public"."branches" USING "btree" ("governorate_id");
CREATE INDEX "idx_branches_manager_id" ON "public"."branches" USING "btree" ("manager_id");
CREATE INDEX "idx_conversations_last_message" ON "public"."whatsapp_conversations" USING "btree" ("last_message_at" DESC);
CREATE INDEX "idx_conversations_phone" ON "public"."whatsapp_conversations" USING "btree" ("phone_number", "phone_country_code");
CREATE INDEX "idx_customers_country_phone" ON "public"."customers" USING "btree" ("country_code", "phone");
CREATE INDEX "idx_customers_created_at" ON "public"."customers" USING "btree" ("created_at" DESC);
CREATE INDEX "idx_customers_last_booking" ON "public"."customers" USING "btree" ("last_booking_date" DESC NULLS LAST);
CREATE INDEX "idx_customers_name" ON "public"."customers" USING "btree" ("name");
CREATE INDEX "idx_customers_phone" ON "public"."customers" USING "btree" ("phone");
CREATE INDEX "idx_customers_status" ON "public"."customers" USING "btree" ("status");
CREATE INDEX "idx_logs_barber_id" ON "public"."logs" USING "btree" ("barber_id");
CREATE INDEX "idx_logs_branch_id" ON "public"."logs" USING "btree" ("branch_id");
CREATE INDEX "idx_logs_created_at" ON "public"."logs" USING "btree" ("created_at" DESC);
CREATE INDEX "idx_logs_level" ON "public"."logs" USING "btree" ("level");
CREATE INDEX "idx_logs_log_type" ON "public"."logs" USING "btree" ("log_type");
CREATE INDEX "idx_logs_request_id" ON "public"."logs" USING "btree" ("request_id");
CREATE INDEX "idx_logs_session_id" ON "public"."logs" USING "btree" ("session_id") WHERE ("session_id" IS NOT NULL);
CREATE INDEX "idx_logs_user_created" ON "public"."logs" USING "btree" ("user_id", "created_at" DESC) WHERE ("user_id" IS NOT NULL);
CREATE INDEX "idx_logs_user_id" ON "public"."logs" USING "btree" ("user_id");
CREATE INDEX "idx_messages_conversation" ON "public"."whatsapp_messages" USING "btree" ("conversation_id");
CREATE INDEX "idx_messages_created" ON "public"."whatsapp_messages" USING "btree" ("created_at" DESC);
CREATE INDEX "idx_messages_whatsapp_id" ON "public"."whatsapp_messages" USING "btree" ("whatsapp_message_id") WHERE ("whatsapp_message_id" IS NOT NULL);
CREATE INDEX "idx_notification_templates_active" ON "public"."notification_templates" USING "btree" ("is_active") WHERE ("is_active" = true);
CREATE INDEX "idx_notification_templates_key" ON "public"."notification_templates" USING "btree" ("template_key");
CREATE INDEX "idx_notifications_created_at" ON "public"."notifications" USING "btree" ("created_at" DESC);
CREATE INDEX "idx_notifications_entity" ON "public"."notifications" USING "btree" ("entity_type", "entity_id") WHERE ("entity_id" IS NOT NULL);
CREATE INDEX "idx_notifications_is_read" ON "public"."notifications" USING "btree" ("is_read");
CREATE INDEX "idx_notifications_recipient_branch" ON "public"."notifications" USING "btree" ("recipient_branch_id") WHERE ("recipient_branch_id" IS NOT NULL);
CREATE INDEX "idx_notifications_recipient_user" ON "public"."notifications" USING "btree" ("recipient_user_id") WHERE ("recipient_user_id" IS NOT NULL);
CREATE INDEX "idx_notifications_unread" ON "public"."notifications" USING "btree" ("recipient_user_id", "is_read", "created_at" DESC) WHERE (("recipient_user_id" IS NOT NULL) AND ("is_read" = false));
CREATE INDEX "idx_rate_limits_updated" ON "public"."rate_limits" USING "btree" ("updated_at");
CREATE INDEX "idx_reminders_booking" ON "public"."booking_reminders" USING "btree" ("booking_id");
CREATE INDEX "idx_reminders_scheduled" ON "public"."booking_reminders" USING "btree" ("scheduled_at") WHERE ("status" = 'pending'::"text");
CREATE INDEX "idx_services_branch_id" ON "public"."services" USING "btree" ("branch_id");
CREATE INDEX "idx_suspicious_activities_unresolved" ON "public"."suspicious_activities" USING "btree" ("resolved", "severity", "created_at" DESC) WHERE ("resolved" = false);
CREATE INDEX "idx_suspicious_activities_user" ON "public"."suspicious_activities" USING "btree" ("user_id", "created_at" DESC) WHERE ("user_id" IS NOT NULL);
CREATE INDEX "idx_user_notification_preferences_user_id" ON "public"."user_notification_preferences" USING "btree" ("user_id");
CREATE INDEX "idx_whatsapp_logs_conversation" ON "public"."whatsapp_logs" USING "btree" ("conversation_id");
CREATE INDEX "idx_whatsapp_logs_created" ON "public"."whatsapp_logs" USING "btree" ("created_at" DESC);
CREATE INDEX "idx_whatsapp_logs_event" ON "public"."whatsapp_logs" USING "btree" ("event_type");
CREATE INDEX "idx_whatsapp_logs_level" ON "public"."whatsapp_logs" USING "btree" ("log_level");
CREATE INDEX "idx_whatsapp_logs_phone" ON "public"."whatsapp_logs" USING "btree" ("phone_number");
CREATE INDEX "idx_whatsapp_messages_session" ON "public"."whatsapp_messages" USING "btree" ("conversation_id", "session_id", "created_at" DESC);
CREATE UNIQUE INDEX "notifications_event_recipient_unique" ON "public"."notifications" USING "btree" ("event_id", "recipient_user_id") WHERE ("event_id" IS NOT NULL);
CREATE INDEX "services_discovery_active" ON "public"."services" USING "btree" ("branch_id", "id") INCLUDE ("duration") WHERE ("status" = 'active'::"text");
CREATE UNIQUE INDEX "unique_whatsapp_message_id" ON "public"."whatsapp_messages" USING "btree" ("whatsapp_message_id") WHERE ("whatsapp_message_id" IS NOT NULL);
CREATE OR REPLACE TRIGGER "a0_managed_barber" BEFORE INSERT OR DELETE OR UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_managed_barber"();
CREATE OR REPLACE TRIGGER "a0_managed_booking_access" BEFORE INSERT OR DELETE OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_managed_booking_access"();
CREATE OR REPLACE TRIGGER "a_availability_workflow" BEFORE INSERT OR UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_availability_write"();
CREATE OR REPLACE TRIGGER "a_barber_confirmation_preference" BEFORE UPDATE OF "auto_confirm_bookings" ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_barber_confirmation_preference"();
CREATE OR REPLACE TRIGGER "a_deleted_customer" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_deleted_customer"();
CREATE OR REPLACE TRIGGER "a_deleted_customer" BEFORE UPDATE ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_deleted_customer"();
CREATE OR REPLACE TRIGGER "a_shop_booking_access" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_shop_booking_access"();
CREATE OR REPLACE TRIGGER "ab_billing_booking" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."billing_guard_booking"();
CREATE OR REPLACE TRIGGER "apply_booking_group" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."apply_booking_group"();
CREATE OR REPLACE TRIGGER "barbers_updated_at" BEFORE UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();
CREATE OR REPLACE TRIGGER "billing_shop_foundation" AFTER INSERT OR UPDATE OF "publication_state" ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."billing_register_shop"();
CREATE OR REPLACE TRIGGER "booking_customer_stats_trigger" AFTER INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."update_customer_booking_stats"();
CREATE OR REPLACE TRIGGER "bookings_updated_at" BEFORE UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();
CREATE OR REPLACE TRIGGER "branches_updated_at" BEFORE UPDATE ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();
CREATE OR REPLACE TRIGGER "capture_barber_schedule_activity" AFTER UPDATE OF "availability", "time_offs", "vacations" ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."capture_account_activity"();
CREATE OR REPLACE TRIGGER "capture_booking_activity" AFTER INSERT OR UPDATE OF "date", "time", "status" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."capture_account_activity"();
CREATE OR REPLACE TRIGGER "capture_customer_push" AFTER INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."capture_customer_push"();
CREATE OR REPLACE TRIGGER "capture_deadline_activity" AFTER INSERT OR UPDATE OF "setting_value" ON "public"."admin_settings" FOR EACH ROW EXECUTE FUNCTION "private"."capture_account_activity"();
CREATE OR REPLACE TRIGGER "capture_shop_hours_activity" AFTER UPDATE OF "working_hours" ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."capture_account_activity"();
CREATE OR REPLACE TRIGGER "clear_customer_phone_verification" AFTER UPDATE ON "public"."customers" FOR EACH ROW WHEN (((("old"."phone")::"text" IS DISTINCT FROM ("new"."phone")::"text") OR (("old"."country_code")::"text" IS DISTINCT FROM ("new"."country_code")::"text"))) EXECUTE FUNCTION "private"."clear_customer_phone_verification"();
CREATE OR REPLACE TRIGGER "clear_deleted_booking_contact" BEFORE UPDATE ON "public"."customers" FOR EACH ROW WHEN (("new"."account_deleted_at" IS NOT NULL)) EXECUTE FUNCTION "private"."clear_deleted_booking_contact"();
CREATE OR REPLACE TRIGGER "close_transferred_manager_chair" AFTER UPDATE OF "manager_id" ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."close_transferred_manager_chair"();
CREATE OR REPLACE TRIGGER "enforce_global_phone" AFTER INSERT OR DELETE OR UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_global_phone"();
CREATE OR REPLACE TRIGGER "enforce_global_phone" AFTER INSERT OR DELETE OR UPDATE ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."guard_global_phone"();
CREATE OR REPLACE TRIGGER "enforce_global_phone" AFTER INSERT OR DELETE OR UPDATE ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_global_phone"();
CREATE OR REPLACE TRIGGER "finance_booking_history" BEFORE UPDATE OF "branch_id" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_shop_finance_history"();
CREATE OR REPLACE TRIGGER "finance_shop_history" BEFORE DELETE ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."guard_shop_finance_history"();
CREATE OR REPLACE TRIGGER "forget_customer_saved_people" AFTER UPDATE OF "account_deleted_at" ON "public"."customers" FOR EACH ROW WHEN ((("old"."account_deleted_at" IS NULL) AND ("new"."account_deleted_at" IS NOT NULL))) EXECUTE FUNCTION "private"."forget_customer_saved_people"();
CREATE OR REPLACE TRIGGER "guard_barber_account_email" BEFORE UPDATE OF "email" ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_account_contact_email"();
CREATE OR REPLACE TRIGGER "guard_booking_history" BEFORE INSERT OR DELETE OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_booking_history"();
CREATE OR REPLACE TRIGGER "guard_booking_policy" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_booking_policy"();
CREATE OR REPLACE TRIGGER "guard_bookings_against_new_overlaps" AFTER INSERT OR UPDATE OF "barber_id", "date", "time", "duration", "status" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_booking_schedule"();
CREATE OR REPLACE TRIGGER "guard_customer_account_email" BEFORE UPDATE OF "email" ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_account_contact_email"();
CREATE OR REPLACE TRIGGER "guard_manager_chair" BEFORE INSERT OR DELETE OR UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_manager_chair"();
CREATE OR REPLACE TRIGGER "guard_manager_chair_booking" AFTER INSERT OR UPDATE OF "barber_id", "branch_id", "date", "time", "status" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_manager_chair_booking"();
CREATE OR REPLACE TRIGGER "guard_shop_publication" BEFORE INSERT OR UPDATE ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."guard_shop_publication"();
CREATE OR REPLACE TRIGGER "link_staff_customer_booking_owner" AFTER INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."link_staff_customer_booking_owner"();
CREATE OR REPLACE TRIGGER "normalize_contact_phone" BEFORE INSERT OR UPDATE OF "phone", "country_code" ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."normalize_contact_phone"();
CREATE OR REPLACE TRIGGER "normalize_contact_phone" BEFORE INSERT OR UPDATE OF "phone", "country_code" ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."normalize_contact_phone"();
CREATE OR REPLACE TRIGGER "normalize_contact_phone" BEFORE INSERT OR UPDATE OF "phone", "country_code" ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."normalize_contact_phone"();
CREATE OR REPLACE TRIGGER "notify_barber_change" AFTER UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."notify_barber_change"();
CREATE OR REPLACE TRIGGER "notify_booking_change" AFTER INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."notify_booking_change"();
CREATE OR REPLACE TRIGGER "prevent_personal_self_booking" BEFORE INSERT OR UPDATE OF "customer_id", "barber_id" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."prevent_personal_self_booking"();
CREATE OR REPLACE TRIGGER "provision_booking_public_link" AFTER INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."provision_booking_public_link"();
CREATE OR REPLACE TRIGGER "queue_booking_completion_reminder" AFTER INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."queue_booking_completion_reminder"();
CREATE OR REPLACE TRIGGER "require_barber_invitation" BEFORE INSERT ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."require_barber_invitation"();
CREATE OR REPLACE TRIGGER "require_completion_payment" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."require_completion_payment"();
CREATE OR REPLACE TRIGGER "services_updated_at" BEFORE UPDATE ON "public"."services" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();
CREATE OR REPLACE TRIGGER "settlement_booking_history" BEFORE UPDATE OF "branch_id" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_settlement_history"();
CREATE OR REPLACE TRIGGER "settlement_shop_history" BEFORE DELETE ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."guard_settlement_history"();
CREATE OR REPLACE TRIGGER "stamp_booking_cancellation" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."stamp_booking_cancellation"();
CREATE OR REPLACE TRIGGER "sync_personal_work_contact" AFTER UPDATE OF "phone", "country_code", "email" ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."sync_personal_work_contact"();
CREATE OR REPLACE TRIGGER "sync_personal_work_contact" AFTER UPDATE OF "name", "phone", "country_code", "email" ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."sync_personal_work_contact"();
CREATE OR REPLACE TRIGGER "sync_shop_area_city" BEFORE INSERT OR UPDATE OF "area_id", "city" ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."sync_shop_area_city"();
CREATE OR REPLACE TRIGGER "trigger_detect_suspicious_booking" AFTER INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."detect_suspicious_booking_activity"();
CREATE OR REPLACE TRIGGER "trigger_detect_suspicious_login" AFTER INSERT ON "public"."logs" FOR EACH ROW EXECUTE FUNCTION "public"."detect_suspicious_login_activity"();
CREATE OR REPLACE TRIGGER "trigger_update_notification_preferences_timestamp" BEFORE UPDATE ON "public"."user_notification_preferences" FOR EACH ROW EXECUTE FUNCTION "public"."update_notification_preferences_timestamp"();
CREATE OR REPLACE TRIGGER "update_areas_updated_at" BEFORE UPDATE ON "public"."areas" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();
CREATE OR REPLACE TRIGGER "update_customers_updated_at" BEFORE UPDATE ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();
CREATE OR REPLACE TRIGGER "update_governorates_updated_at" BEFORE UPDATE ON "public"."governorates" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();
CREATE OR REPLACE TRIGGER "update_user_settings_updated_at" BEFORE UPDATE ON "public"."user_settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();
CREATE OR REPLACE TRIGGER "update_whatsapp_conversations_timestamp" BEFORE UPDATE ON "public"."whatsapp_conversations" FOR EACH ROW EXECUTE FUNCTION "public"."update_whatsapp_conversation_timestamp"();
CREATE OR REPLACE TRIGGER "validate_barber" BEFORE INSERT OR UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_manager_catalogue"();
CREATE OR REPLACE TRIGGER "validate_barber_time_off" BEFORE INSERT OR UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_time_off"();
CREATE OR REPLACE TRIGGER "validate_booking_integrity" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_booking_integrity"();
CREATE OR REPLACE TRIGGER "validate_service" BEFORE INSERT OR DELETE OR UPDATE ON "public"."services" FOR EACH ROW EXECUTE FUNCTION "private"."guard_manager_catalogue"();
CREATE OR REPLACE TRIGGER "validate_service_durations" BEFORE INSERT OR UPDATE ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_service_durations"();
CREATE OR REPLACE TRIGGER "validate_shop" BEFORE INSERT OR UPDATE ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."guard_manager_catalogue"();
CREATE OR REPLACE TRIGGER "z_capture_customer_booking_email" AFTER INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."capture_customer_booking_email"();
CREATE OR REPLACE TRIGGER "zz_billing_capacity" AFTER INSERT OR DELETE OR UPDATE OF "status", "branch_id", "user_id", "management_mode", "manager_chair", "invite_status" ON "public"."barbers" FOR EACH ROW EXECUTE FUNCTION "private"."billing_guard_capacity"();
CREATE OR REPLACE TRIGGER "zz_billing_publication" AFTER INSERT OR UPDATE OF "publication_state", "status" ON "public"."branches" FOR EACH ROW EXECUTE FUNCTION "private"."billing_guard_publication"();
CREATE OR REPLACE TRIGGER "zz_erased_booking" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "private"."guard_deleted_customer"();
ALTER TABLE ONLY "public"."admin_settings"
    ADD CONSTRAINT "admin_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."areas"
    ADD CONSTRAINT "areas_governorate_id_fkey" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_admin_user_id_fkey" FOREIGN KEY ("admin_user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."booking_reminders"
    ADD CONSTRAINT "booking_reminders_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_added_by_user_id_fkey" FOREIGN KEY ("added_by_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_modified_by_user_id_fkey" FOREIGN KEY ("modified_by_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_package_offer_id_fkey" FOREIGN KEY ("package_offer_id") REFERENCES "private"."package_offers"("id");
ALTER TABLE ONLY "public"."branches"
    ADD CONSTRAINT "branches_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id");
ALTER TABLE ONLY "public"."branches"
    ADD CONSTRAINT "branches_governorate_id_fkey" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id");
ALTER TABLE ONLY "public"."customer_staff_details"
    ADD CONSTRAINT "customer_staff_details_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_preferred_barber_id_fkey" FOREIGN KEY ("preferred_barber_id") REFERENCES "public"."barbers"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_preferred_branch_id_fkey" FOREIGN KEY ("preferred_branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."barbers"
    ADD CONSTRAINT "fk_barbers_branch" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "fk_bookings_barber" FOREIGN KEY ("barber_id") REFERENCES "public"."barbers"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "fk_bookings_branch" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."services"
    ADD CONSTRAINT "fk_services_branch" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."logs"
    ADD CONSTRAINT "logs_barber_id_fkey" FOREIGN KEY ("barber_id") REFERENCES "public"."barbers"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."logs"
    ADD CONSTRAINT "logs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."logs"
    ADD CONSTRAINT "logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_recipient_branch_id_fkey" FOREIGN KEY ("recipient_branch_id") REFERENCES "public"."branches"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."suspicious_activities"
    ADD CONSTRAINT "suspicious_activities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."user_notification_preferences"
    ADD CONSTRAINT "user_notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."whatsapp_logs"
    ADD CONSTRAINT "whatsapp_logs_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."whatsapp_conversations"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."whatsapp_messages"
    ADD CONSTRAINT "whatsapp_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."whatsapp_conversations"("id") ON DELETE CASCADE;
CREATE POLICY "Account tools live session" ON "public"."bookings" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "private"."account_tools_session_live"() AS "account_tools_session_live"));
CREATE POLICY "Account tools live session" ON "public"."notifications" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "private"."account_tools_session_live"() AS "account_tools_session_live"));
CREATE POLICY "Account tools live session" ON "public"."whatsapp_conversations" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "private"."account_tools_session_live"() AS "account_tools_session_live"));
CREATE POLICY "Account tools live session" ON "public"."whatsapp_messages" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "private"."account_tools_session_live"() AS "account_tools_session_live"));
CREATE POLICY "Admin realtime reads require MFA" ON "public"."bookings" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Admin realtime reads require MFA" ON "public"."notifications" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Admin realtime reads require MFA" ON "public"."whatsapp_conversations" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Admin realtime reads require MFA" ON "public"."whatsapp_messages" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Admins delete all notifications" ON "public"."notifications" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete areas" ON "public"."areas" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete barbers" ON "public"."barbers" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete bookings" ON "public"."bookings" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete branches" ON "public"."branches" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete governorates" ON "public"."governorates" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete services" ON "public"."services" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete settings" ON "public"."admin_settings" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins delete templates" ON "public"."notification_templates" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "Admins insert areas" ON "public"."areas" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert audit logs" ON "public"."audit_logs" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "public"."is_admin"() AS "is_admin") AND ("admin_user_id" = ( SELECT "auth"."uid"() AS "uid"))));
CREATE POLICY "Admins insert barbers" ON "public"."barbers" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert bookings" ON "public"."bookings" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert branches" ON "public"."branches" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert governorates" ON "public"."governorates" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert notifications" ON "public"."notifications" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert services" ON "public"."services" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert settings" ON "public"."admin_settings" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins insert templates" ON "public"."notification_templates" FOR INSERT WITH CHECK ("public"."is_admin"());
CREATE POLICY "Admins manage suspicious activities" ON "public"."suspicious_activities" TO "authenticated" USING (((("auth"."jwt"() ->> 'role'::"text") = 'service_role'::"text") OR ( SELECT "public"."is_admin"() AS "is_admin"))) WITH CHECK (((("auth"."jwt"() ->> 'role'::"text") = 'service_role'::"text") OR ( SELECT "public"."is_admin"() AS "is_admin")));
CREATE POLICY "Admins update all barbers" ON "public"."barbers" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update all bookings" ON "public"."bookings" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update all branches" ON "public"."branches" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update all notifications" ON "public"."notifications" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update all preferences" ON "public"."user_notification_preferences" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update all services" ON "public"."services" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update all user settings" ON "public"."user_settings" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update areas" ON "public"."areas" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update governorates" ON "public"."governorates" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update settings" ON "public"."admin_settings" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins update templates" ON "public"."notification_templates" FOR UPDATE USING ("public"."is_admin"());
CREATE POLICY "Admins view all areas" ON "public"."areas" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view all audit logs" ON "public"."audit_logs" FOR SELECT TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin"));
CREATE POLICY "Admins view all barbers" ON "public"."barbers" FOR SELECT USING (( SELECT "public"."is_admin"() AS "is_admin"));
CREATE POLICY "Admins view all bookings" ON "public"."bookings" FOR SELECT USING (( SELECT "public"."is_admin"() AS "is_admin"));
CREATE POLICY "Admins view all branches" ON "public"."branches" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view all governorates" ON "public"."governorates" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view all logs" ON "public"."logs" FOR SELECT TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin"));
CREATE POLICY "Admins view all notifications" ON "public"."notifications" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view all preferences" ON "public"."user_notification_preferences" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view all services" ON "public"."services" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view all user settings" ON "public"."user_settings" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view audit logs" ON "public"."audit_logs" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view settings" ON "public"."admin_settings" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view suspicious activities" ON "public"."suspicious_activities" FOR SELECT TO "authenticated" USING (((("auth"."jwt"() ->> 'role'::"text") = 'service_role'::"text") OR ( SELECT "public"."is_admin"() AS "is_admin")));
CREATE POLICY "Admins view templates" ON "public"."notification_templates" FOR SELECT USING ("public"."is_admin"());
CREATE POLICY "Admins view whatsapp_logs" ON "public"."whatsapp_logs" FOR SELECT TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin"));
CREATE POLICY "Agents and admins can insert conversations" ON "public"."whatsapp_conversations" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "Agents and admins can insert messages" ON "public"."whatsapp_messages" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "Agents and admins can update conversations" ON "public"."whatsapp_conversations" FOR UPDATE TO "authenticated" USING (("public"."is_agent"() OR "public"."is_admin"())) WITH CHECK (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "Agents and admins can update messages" ON "public"."whatsapp_messages" FOR UPDATE TO "authenticated" USING (("public"."is_agent"() OR "public"."is_admin"())) WITH CHECK (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "Agents and admins can view conversations" ON "public"."whatsapp_conversations" FOR SELECT TO "authenticated" USING (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "Agents and admins can view messages" ON "public"."whatsapp_messages" FOR SELECT TO "authenticated" USING (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "Agents can insert bookings" ON "public"."bookings" FOR INSERT WITH CHECK ("public"."is_agent"());
CREATE POLICY "Agents can update bookings" ON "public"."bookings" FOR UPDATE USING ("public"."is_agent"());
CREATE POLICY "Agents can view all barbers" ON "public"."barbers" FOR SELECT USING (( SELECT "public"."is_agent"() AS "is_agent"));
CREATE POLICY "Agents can view all bookings" ON "public"."bookings" FOR SELECT USING (( SELECT "public"."is_agent"() AS "is_agent"));
CREATE POLICY "Agents can view all branches" ON "public"."branches" FOR SELECT USING ("public"."is_agent"());
CREATE POLICY "Agents can view all services" ON "public"."services" FOR SELECT USING ("public"."is_agent"());
CREATE POLICY "Barbers can insert bookings in their branch" ON "public"."bookings" FOR INSERT TO "authenticated" WITH CHECK ((("branch_id" = "public"."get_barber_branch_id"()) AND ("barber_id" IN ( SELECT "barbers"."id"
   FROM "public"."barbers"
  WHERE ("barbers"."user_id" = "auth"."uid"())))));
CREATE POLICY "Barbers can update own bookings" ON "public"."bookings" FOR UPDATE USING (("barber_id" IN ( SELECT "barbers"."id"
   FROM "public"."barbers"
  WHERE (("barbers"."user_id" = "auth"."uid"()) AND (NOT "barbers"."manager_chair")))));
CREATE POLICY "Barbers can update own record" ON "public"."barbers" FOR UPDATE USING (("user_id" = "auth"."uid"()));
CREATE POLICY "Barbers can view assigned branch" ON "public"."branches" FOR SELECT USING (("id" = "public"."get_barber_branch_id"()));
CREATE POLICY "Barbers can view own bookings" ON "public"."bookings" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."barbers" "r"
  WHERE (("r"."id" = "bookings"."barber_id") AND ("r"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (NOT "r"."manager_chair")))));
CREATE POLICY "Barbers can view own record" ON "public"."barbers" FOR SELECT USING (("user_id" = "auth"."uid"()));
CREATE POLICY "Barbers can view services in their branch" ON "public"."services" FOR SELECT USING (("branch_id" = "public"."get_barber_branch_id"()));
CREATE POLICY "Barbers view branch logs via barber record" ON "public"."logs" FOR SELECT USING (("barber_id" IN ( SELECT "barbers"."id"
   FROM "public"."barbers"
  WHERE ("barbers"."user_id" = "auth"."uid"()))));
CREATE POLICY "Barbers view own logs" ON "public"."logs" FOR SELECT TO "authenticated" USING (((( SELECT (("auth"."jwt"() -> 'app_metadata'::"text") ->> 'role'::"text")) = 'barber'::"text") AND ("user_id" = ( SELECT "auth"."uid"() AS "uid"))));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."admin_settings" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."areas" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."audit_logs" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."barbers" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."booking_reminders" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."bookings" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."branches" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."customer_staff_details" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."customers" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."governorates" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."logs" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."notification_templates" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."notifications" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."rate_limits" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."services" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."suspicious_activities" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."user_notification_preferences" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."user_settings" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."whatsapp_conversations" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."whatsapp_logs" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Enrolled staff require verified MFA" ON "public"."whatsapp_messages" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied")) WITH CHECK (( SELECT "public"."staff_factor_satisfied"() AS "staff_factor_satisfied"));
CREATE POLICY "Internal trigger cancels reminders" ON "public"."booking_reminders" FOR UPDATE TO "barber_reminder_writer" USING ((( SELECT "pg_trigger_depth"() AS "pg_trigger_depth") = 1)) WITH CHECK ((( SELECT "pg_trigger_depth"() AS "pg_trigger_depth") = 1));
CREATE POLICY "Internal trigger creates reminders" ON "public"."booking_reminders" FOR INSERT TO "barber_reminder_writer" WITH CHECK ((( SELECT "pg_trigger_depth"() AS "pg_trigger_depth") = 1));
CREATE POLICY "Internal trigger reads reminder identifiers" ON "public"."booking_reminders" FOR SELECT TO "barber_reminder_writer" USING ((( SELECT "pg_trigger_depth"() AS "pg_trigger_depth") = 1));
CREATE POLICY "Managers can delete barbers in own branches" ON "public"."barbers" FOR DELETE USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can delete services in own branches" ON "public"."services" FOR DELETE USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can insert barbers in own branches" ON "public"."barbers" FOR INSERT WITH CHECK (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can insert bookings in own branches" ON "public"."bookings" FOR INSERT WITH CHECK (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can insert services in own branches" ON "public"."services" FOR INSERT WITH CHECK (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can update barbers in own branches" ON "public"."barbers" FOR UPDATE USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can update bookings in own branches" ON "public"."bookings" FOR UPDATE USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can update services in own branches" ON "public"."services" FOR UPDATE USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can view barbers in own branches" ON "public"."barbers" FOR SELECT USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can view bookings in own branches" ON "public"."bookings" FOR SELECT USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers can view services in own branches" ON "public"."services" FOR SELECT USING (("branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers create own shops" ON "public"."branches" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "public"."manager_can_create_shop"() AS "manager_can_create_shop") AND ("manager_id" = ( SELECT "auth"."uid"() AS "uid"))));
CREATE POLICY "Managers delete own shops" ON "public"."branches" FOR DELETE TO "authenticated" USING (("id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")));
CREATE POLICY "Managers update own shops" ON "public"."branches" FOR UPDATE TO "authenticated" USING (("id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids"))) WITH CHECK ((("manager_id" = ( SELECT "auth"."uid"() AS "uid")) AND ( SELECT "public"."manager_can_create_shop"() AS "manager_can_create_shop")));
CREATE POLICY "Managers view branch logs" ON "public"."logs" FOR SELECT TO "authenticated" USING (((( SELECT (("auth"."jwt"() -> 'app_metadata'::"text") ->> 'role'::"text")) = 'manager'::"text") AND ("branch_id" IN ( SELECT "branches"."id"
   FROM "public"."branches"
  WHERE ("branches"."manager_id" = ( SELECT "auth"."uid"() AS "uid"))))));
CREATE POLICY "Managers view managed branch logs" ON "public"."logs" FOR SELECT USING (("branch_id" IN ( SELECT "branches"."id"
   FROM "public"."branches"
  WHERE ("branches"."manager_id" = "auth"."uid"()))));
CREATE POLICY "Public read access" ON "public"."areas" FOR SELECT USING (true);
CREATE POLICY "Public read access" ON "public"."governorates" FOR SELECT USING (true);
CREATE POLICY "Realtime requires a live account session" ON "public"."bookings" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."account_deletion_access_allowed"() AS "account_deletion_access_allowed"));
CREATE POLICY "Realtime requires a live account session" ON "public"."notifications" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."account_deletion_access_allowed"() AS "account_deletion_access_allowed"));
CREATE POLICY "Realtime requires a live account session" ON "public"."whatsapp_conversations" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."account_deletion_access_allowed"() AS "account_deletion_access_allowed"));
CREATE POLICY "Realtime requires a live account session" ON "public"."whatsapp_messages" AS RESTRICTIVE FOR SELECT TO "authenticated" USING (( SELECT "public"."account_deletion_access_allowed"() AS "account_deletion_access_allowed"));
CREATE POLICY "Service role can manage whatsapp_logs" ON "public"."whatsapp_logs" TO "service_role" USING (true) WITH CHECK (true);
CREATE POLICY "Service role full access" ON "public"."areas" USING (("auth"."role"() = 'service_role'::"text"));
CREATE POLICY "Service role full access" ON "public"."governorates" USING (("auth"."role"() = 'service_role'::"text"));
CREATE POLICY "Service role full access to barbers" ON "public"."barbers" TO "service_role" USING (true) WITH CHECK (true);
CREATE POLICY "Service role full access to bookings" ON "public"."bookings" TO "service_role" USING (true) WITH CHECK (true);
CREATE POLICY "Service role full access to branches" ON "public"."branches" TO "service_role" USING (true) WITH CHECK (true);
CREATE POLICY "Service role full access to customers" ON "public"."customers" TO "service_role" USING (true) WITH CHECK (true);
CREATE POLICY "Service role full access to rate_limits" ON "public"."rate_limits" TO "authenticated", "anon" USING (false) WITH CHECK (false);
CREATE POLICY "Service role full access to reminders" ON "public"."booking_reminders" TO "service_role" USING (true) WITH CHECK (true);
CREATE POLICY "Service role full access to services" ON "public"."services" TO "service_role" USING (true) WITH CHECK (true);
CREATE POLICY "Users can delete own preferences" ON "public"."user_notification_preferences" FOR DELETE USING (("auth"."uid"() = "user_id"));
CREATE POLICY "Users can insert own preferences" ON "public"."user_notification_preferences" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));
CREATE POLICY "Users can insert own settings" ON "public"."user_settings" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));
CREATE POLICY "Users can update own preferences" ON "public"."user_notification_preferences" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));
CREATE POLICY "Users can update own settings" ON "public"."user_settings" FOR UPDATE USING (("auth"."uid"() = "user_id"));
CREATE POLICY "Users can view own branches" ON "public"."branches" FOR SELECT USING (("manager_id" = "auth"."uid"()));
CREATE POLICY "Users can view own preferences" ON "public"."user_notification_preferences" FOR SELECT USING (("auth"."uid"() = "user_id"));
CREATE POLICY "Users can view own settings" ON "public"."user_settings" FOR SELECT USING (("auth"."uid"() = "user_id"));
CREATE POLICY "Users insert own logs" ON "public"."logs" FOR INSERT WITH CHECK ((("user_id" = "auth"."uid"()) AND (NOT "server_verified")));
CREATE POLICY "Users view own logs" ON "public"."logs" FOR SELECT USING (("user_id" = "auth"."uid"()));
ALTER TABLE "public"."admin_settings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins_delete_customers" ON "public"."customers" FOR DELETE USING ("public"."is_admin"());
CREATE POLICY "agents_admins_insert_customers" ON "public"."customers" FOR INSERT WITH CHECK (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "agents_admins_manage_customer_details" ON "public"."customer_staff_details" TO "authenticated" USING (("public"."is_agent"() OR "public"."is_admin"())) WITH CHECK (("public"."is_agent"() OR "public"."is_admin"()));
CREATE POLICY "agents_admins_update_customers" ON "public"."customers" FOR UPDATE USING (("public"."is_agent"() OR "public"."is_admin"()));
ALTER TABLE "public"."areas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."barbers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."booking_reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."bookings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."branches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."customer_staff_details" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."governorates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."notification_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notifications_read_recipient" ON "public"."notifications" FOR SELECT TO "authenticated" USING ((("recipient_user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (("recipient_role")::"text" = ( SELECT (("auth"."jwt"() -> 'app_metadata'::"text") ->> 'role'::"text"))) AND ((("recipient_role")::"text" <> 'manager'::"text") OR ("recipient_branch_id" IS NULL) OR ("recipient_branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")))));
CREATE POLICY "notifications_update_recipient" ON "public"."notifications" FOR UPDATE TO "authenticated" USING ((("recipient_user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (("recipient_role")::"text" = ( SELECT (("auth"."jwt"() -> 'app_metadata'::"text") ->> 'role'::"text"))) AND ((("recipient_role")::"text" <> 'manager'::"text") OR ("recipient_branch_id" IS NULL) OR ("recipient_branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids"))))) WITH CHECK ((("recipient_user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (("recipient_role")::"text" = ( SELECT (("auth"."jwt"() -> 'app_metadata'::"text") ->> 'role'::"text"))) AND ((("recipient_role")::"text" <> 'manager'::"text") OR ("recipient_branch_id" IS NULL) OR ("recipient_branch_id" IN ( SELECT "public"."get_user_branch_ids"() AS "get_user_branch_ids")))));
ALTER TABLE "public"."rate_limits" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "service_manage_customer_details" ON "public"."customer_staff_details" TO "service_role" USING (true) WITH CHECK (true);
ALTER TABLE "public"."services" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff_read_customer_details" ON "public"."customer_staff_details" FOR SELECT TO "authenticated" USING (( SELECT "public"."staff_can_read_customer"("customer_staff_details"."customer_id") AS "staff_can_read_customer"));
CREATE POLICY "staff_related_customers" ON "public"."customers" FOR SELECT TO "authenticated" USING (( SELECT "public"."staff_can_read_customer"("customers"."id") AS "staff_can_read_customer"));
ALTER TABLE "public"."suspicious_activities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."user_notification_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."user_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."whatsapp_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."whatsapp_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."whatsapp_messages" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "barber_reminder_writer";
GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "service_role";
GRANT ALL ON TABLE "public"."bookings" TO "anon";
GRANT ALL ON TABLE "public"."bookings" TO "authenticated";
GRANT ALL ON TABLE "public"."bookings" TO "service_role";
GRANT ALL ON TABLE "public"."barbers" TO "anon";
GRANT ALL ON TABLE "public"."barbers" TO "authenticated";
GRANT ALL ON TABLE "public"."barbers" TO "service_role";
GRANT ALL ON TABLE "public"."branches" TO "anon";
GRANT ALL ON TABLE "public"."branches" TO "authenticated";
GRANT ALL ON TABLE "public"."branches" TO "service_role";
REVOKE ALL ON FUNCTION "public"."account_activity"("p_before" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_activity"("p_before" bigint) TO "authenticated";
REVOKE ALL ON FUNCTION "public"."account_deletion_access_allowed"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_deletion_access_allowed"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."account_deletion_access_allowed"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."account_tools_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_tools_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."admin_account_email"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_account_email"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."admin_invitation_service"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_invitation_service"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."admin_manager_statuses"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_manager_statuses"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_manager_statuses"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."admin_push_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_push_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."admin_push_worker"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_push_worker"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."admin_transfer_branch_manager"("p_branch_id" "uuid", "p_barber_id" "uuid", "p_expected_manager_id" "uuid", "p_keep_bookable" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_transfer_branch_manager"("p_branch_id" "uuid", "p_barber_id" "uuid", "p_expected_manager_id" "uuid", "p_keep_bookable" boolean) TO "authenticated";
REVOKE ALL ON FUNCTION "public"."archive_service"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."archive_service"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."archive_service"("p_id" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."authorize_android_live_push_dispatch"("p_secret" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."authorize_android_live_push_dispatch"("p_secret" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."barber_availability"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."barber_availability"("p_action" "text", "p_data" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."barber_availability"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."begin_admin_password_reset"("p_actor" "uuid", "p_target" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."begin_admin_password_reset"("p_actor" "uuid", "p_target" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."can_write_avatar_object"("object_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_write_avatar_object"("object_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_write_avatar_object"("object_name" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."cancel_booking_reminder"() TO "anon";
GRANT ALL ON FUNCTION "public"."cancel_booking_reminder"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cancel_booking_reminder"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."check_auth_rate_limit"("p_identifier" "text", "p_max_attempts" integer, "p_window_seconds" integer, "p_lockout_seconds" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_auth_rate_limit"("p_identifier" "text", "p_max_attempts" integer, "p_window_seconds" integer, "p_lockout_seconds" integer) TO "service_role";
REVOKE ALL ON FUNCTION "public"."check_booking_conflict"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_booking_conflict"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."cleanup_old_notifications"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cleanup_old_notifications"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."cleanup_old_notifications"("retention_days" integer, "batch_size" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cleanup_old_notifications"("retention_days" integer, "batch_size" integer) TO "service_role";
REVOKE ALL ON FUNCTION "public"."configure_android_live_push"("p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."configure_android_live_push"("p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."configure_customer_booking_email"("p_enabled" boolean, "p_api_url" "text", "p_secret" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."configure_customer_booking_email"("p_enabled" boolean, "p_api_url" "text", "p_secret" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."configure_customer_checkout_policy"("p_policy" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."configure_customer_checkout_policy"("p_policy" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."configure_customer_deletion"("p_environment" "text", "p_enabled" boolean, "p_test_users" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."configure_customer_deletion"("p_environment" "text", "p_enabled" boolean, "p_test_users" "uuid"[]) TO "service_role";
REVOKE ALL ON FUNCTION "public"."configure_customer_push"("p_config" "jsonb", "p_dispatch_secret" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."configure_customer_push"("p_config" "jsonb", "p_dispatch_secret" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."configure_customer_push_credential"("p_environment" "text", "p_config" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."configure_customer_push_credential"("p_environment" "text", "p_config" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."configure_customer_push_runtime"("p_api_url" "text", "p_topic" "text", "p_environments" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."configure_customer_push_runtime"("p_api_url" "text", "p_topic" "text", "p_environments" "text"[]) TO "service_role";
REVOKE ALL ON FUNCTION "public"."confirm_pending_booking"("p_booking_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_pending_booking"("p_booking_id" "uuid") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."correct_registration_email"("p_email" "text", "p_new_email" "text", "p_password" "text", "p_audience" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."correct_registration_email"("p_email" "text", "p_new_email" "text", "p_password" "text", "p_audience" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."count_users_by_role"("role_filter" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."count_users_by_role"("role_filter" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."count_users_by_role"("role_filter" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."create_booking_reminder"() TO "anon";
GRANT ALL ON FUNCTION "public"."create_booking_reminder"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_booking_reminder"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."create_managed_barber"("p_shop" "uuid", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_managed_barber"("p_shop" "uuid", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."customer_account_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_account_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_android_live_push_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_android_live_push_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_android_live_push_dispatch"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_android_live_push_dispatch"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_announcement_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_announcement_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_bookable_barbers"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_bookable_barbers"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_bookable_shops"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_bookable_shops"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_booking"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_booking"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_booking_discovery"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_booking_discovery"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_booking_email_claim"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_booking_email_claim"("p_limit" integer) TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_booking_email_configuration"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_booking_email_configuration"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_booking_email_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_provider_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_booking_email_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_provider_id" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_booking_email_validate"("p_id" "uuid", "p_lease" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_booking_email_validate"("p_id" "uuid", "p_lease" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_booking_share"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_booking_share"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_catalog_ratings"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_catalog_ratings"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_checkout_phone"("p_customer" "uuid", "p_country" "text", "p_phone" "text", "p_verified" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_checkout_phone"("p_customer" "uuid", "p_country" "text", "p_phone" "text", "p_verified" boolean) TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_checkout_policy"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_checkout_policy"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_claim_booking"("p_booking" "uuid", "p_account" "uuid", "p_session" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_claim_booking"("p_booking" "uuid", "p_account" "uuid", "p_session" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_deletion_runtime_configuration"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_deletion_runtime_configuration"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_deletion_service"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_deletion_service"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_favourites_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_favourites_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_group_booking"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_group_booking"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_native_email_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_native_email_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_password_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_password_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_people_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_people_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_push_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_push_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_push_claim"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_push_claim"("p_limit" integer) TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_push_configuration"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_push_configuration"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_push_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_reason" "text", "p_apns_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_push_finish"("p_id" "uuid", "p_lease" "uuid", "p_status" integer, "p_reason" "text", "p_apns_id" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_push_validate"("p_id" "uuid", "p_lease" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_push_validate"("p_id" "uuid", "p_lease" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."customer_session_is_live"("p_user" "uuid", "p_session" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_session_is_live"("p_user" "uuid", "p_session" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."detect_suspicious_booking_activity"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."detect_suspicious_booking_activity"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."detect_suspicious_login_activity"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."detect_suspicious_login_activity"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."enforce_account_session"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_account_session"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_account_session"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_account_session"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."enforce_password_session"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_password_session"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_password_session"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_password_session"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."finish_admin_password_reset"("p_guard" "uuid", "p_actor" "uuid", "p_target" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."finish_admin_password_reset"("p_guard" "uuid", "p_actor" "uuid", "p_target" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_barber_branch_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_barber_branch_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_barber_branch_id"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."get_manager_by_id"("manager_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_manager_by_id"("manager_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_manager_by_id"("manager_id" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."get_managers"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_managers"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_managers"() TO "service_role";
GRANT ALL ON FUNCTION "public"."get_user_branch_ids"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_branch_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_branch_ids"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."increment_customer_booking_count"("p_customer_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_customer_booking_count"("p_customer_id" "uuid", "p_booking_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."is_agent"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_agent"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_agent"() TO "service_role";
GRANT ALL ON FUNCTION "public"."is_barber"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_barber"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_barber"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."is_manager"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_manager"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_manager"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."is_super_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."manage_administrators"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."manage_administrators"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."manage_booking_policy"("p_branch" "uuid", "p_changes" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."manage_booking_policy"("p_branch" "uuid", "p_changes" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."manage_service_packages"("p_action" "text", "p_shop" "uuid", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."manage_service_packages"("p_action" "text", "p_shop" "uuid", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."manage_shop_publication"("p_branch" "uuid", "p_action" "text", "p_expected" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."manage_shop_publication"("p_branch" "uuid", "p_action" "text", "p_expected" "text") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."manager_can_create_shop"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."manager_can_create_shop"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."manager_can_create_shop"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."manager_finances"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."manager_finances"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."native_close_booking_attempt"("p_booking" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."native_close_booking_attempt"("p_booking" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."native_customer_booking"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."native_customer_booking"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."platform_settlement_reconciliation"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_settlement_reconciliation"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."platform_settlements"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_settlements"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."record_server_login_failure"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_server_login_failure"("p_email" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."reset_auth_rate_limit"("p_identifier" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reset_auth_rate_limit"("p_identifier" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."save_customer_profile"("p_id" "uuid", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_customer_profile"("p_id" "uuid", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."save_work_profile"("p_name" "text", "p_country_code" "text", "p_phone" "text", "p_avatar_url" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_work_profile"("p_name" "text", "p_country_code" "text", "p_phone" "text", "p_avatar_url" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_work_profile"("p_name" "text", "p_country_code" "text", "p_phone" "text", "p_avatar_url" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."set_barber_auto_confirm"("p_barber_id" "uuid", "p_enabled" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_barber_auto_confirm"("p_barber_id" "uuid", "p_enabled" boolean) TO "authenticated";
REVOKE ALL ON FUNCTION "public"."set_barber_service_duration"("p_barber" "uuid", "p_service" "uuid", "p_duration" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_barber_service_duration"("p_barber" "uuid", "p_service" "uuid", "p_duration" integer) TO "authenticated";
REVOKE ALL ON FUNCTION "public"."set_manager_account_enabled"("manager" "uuid", "enabled" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_manager_account_enabled"("manager" "uuid", "enabled" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_manager_account_enabled"("manager" "uuid", "enabled" boolean) TO "service_role";
REVOKE ALL ON FUNCTION "public"."shop_barber_invitation_api"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_barber_invitation_api"("p_action" "text", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."shop_booking_policy"("p_branch" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_booking_policy"("p_branch" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."shop_booking_policy"("p_branch" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."shop_booking_policy"("p_branch" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."shop_reviews"("p_page" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_reviews"("p_page" integer) TO "authenticated";
REVOKE ALL ON FUNCTION "public"."shop_settlements"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_settlements"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."staff_booking_completion"("p_action" "text", "p_booking_id" "uuid", "p_method" "text", "p_expected_due" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_booking_completion"("p_action" "text", "p_booking_id" "uuid", "p_method" "text", "p_expected_due" bigint) TO "authenticated";
REVOKE ALL ON FUNCTION "public"."staff_can_read_customer"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_can_read_customer"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."staff_can_read_customer"("p_id" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text", "p_branch_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text", "p_branch_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."staff_customer_lookup"("p_country_code" "text", "p_phone" "text", "p_branch_id" "uuid") TO "service_role";
REVOKE ALL ON FUNCTION "public"."staff_factor_satisfied"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_factor_satisfied"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."staff_factor_satisfied"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."staff_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_package_catalog"("p_shop" "uuid", "p_barber" "uuid", "p_date" "date") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."staff_package_terms"("p_booking" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_package_terms"("p_booking" "uuid") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."staff_reports"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_reports"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."staff_save_booking"("p_id" "uuid", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_save_booking"("p_id" "uuid", "p_data" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."staff_save_booking"("p_id" "uuid", "p_data" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."staff_token_factor_satisfied"("p_user" "uuid", "p_session" "uuid", "p_aal" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."staff_token_factor_satisfied"("p_user" "uuid", "p_session" "uuid", "p_aal" "text") TO "service_role";
REVOKE ALL ON FUNCTION "public"."subscription_billing"("p_action" "text", "p_data" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."subscription_billing"("p_action" "text", "p_data" "jsonb") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."update_customer_booking_stats"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_customer_booking_stats"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."update_notification_preferences_timestamp"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_notification_preferences_timestamp"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."update_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."update_updated_at_column"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";
GRANT ALL ON FUNCTION "public"."update_whatsapp_conversation_timestamp"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_whatsapp_conversation_timestamp"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_whatsapp_conversation_timestamp"() TO "service_role";
GRANT ALL ON TABLE "public"."customers" TO "anon";
GRANT ALL ON TABLE "public"."customers" TO "authenticated";
GRANT ALL ON TABLE "public"."customers" TO "service_role";
GRANT ALL ON TABLE "public"."admin_settings" TO "anon";
GRANT ALL ON TABLE "public"."admin_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_settings" TO "service_role";
GRANT ALL ON TABLE "public"."areas" TO "anon";
GRANT ALL ON TABLE "public"."areas" TO "authenticated";
GRANT ALL ON TABLE "public"."areas" TO "service_role";
GRANT ALL ON TABLE "public"."audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";
GRANT ALL ON TABLE "public"."booking_reminders" TO "service_role";
GRANT SELECT("booking_id"),INSERT("booking_id") ON TABLE "public"."booking_reminders" TO "barber_reminder_writer";
GRANT INSERT("scheduled_at") ON TABLE "public"."booking_reminders" TO "barber_reminder_writer";
GRANT SELECT("status"),UPDATE("status") ON TABLE "public"."booking_reminders" TO "barber_reminder_writer";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."customer_staff_details" TO "authenticated";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."customer_staff_details" TO "service_role";
GRANT ALL ON TABLE "public"."governorates" TO "anon";
GRANT ALL ON TABLE "public"."governorates" TO "authenticated";
GRANT ALL ON TABLE "public"."governorates" TO "service_role";
GRANT ALL ON TABLE "public"."logs" TO "anon";
GRANT ALL ON TABLE "public"."logs" TO "authenticated";
GRANT ALL ON TABLE "public"."logs" TO "service_role";
GRANT ALL ON TABLE "public"."notification_templates" TO "anon";
GRANT ALL ON TABLE "public"."notification_templates" TO "authenticated";
GRANT ALL ON TABLE "public"."notification_templates" TO "service_role";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";
GRANT SELECT ON TABLE "public"."notifications" TO "authenticated";
GRANT UPDATE("is_read") ON TABLE "public"."notifications" TO "authenticated";
GRANT UPDATE("read_at") ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."rate_limits" TO "anon";
GRANT ALL ON TABLE "public"."rate_limits" TO "authenticated";
GRANT ALL ON TABLE "public"."rate_limits" TO "service_role";
GRANT ALL ON TABLE "public"."services" TO "anon";
GRANT ALL ON TABLE "public"."services" TO "authenticated";
GRANT ALL ON TABLE "public"."services" TO "service_role";
GRANT ALL ON TABLE "public"."suspicious_activities" TO "anon";
GRANT ALL ON TABLE "public"."suspicious_activities" TO "authenticated";
GRANT ALL ON TABLE "public"."suspicious_activities" TO "service_role";
GRANT ALL ON TABLE "public"."user_notification_preferences" TO "anon";
GRANT ALL ON TABLE "public"."user_notification_preferences" TO "authenticated";
GRANT ALL ON TABLE "public"."user_notification_preferences" TO "service_role";
GRANT ALL ON TABLE "public"."user_settings" TO "anon";
GRANT ALL ON TABLE "public"."user_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."user_settings" TO "service_role";
GRANT ALL ON TABLE "public"."whatsapp_conversations" TO "anon";
GRANT ALL ON TABLE "public"."whatsapp_conversations" TO "authenticated";
GRANT ALL ON TABLE "public"."whatsapp_conversations" TO "service_role";
GRANT ALL ON TABLE "public"."whatsapp_logs" TO "service_role";
GRANT SELECT ON TABLE "public"."whatsapp_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."whatsapp_messages" TO "anon";
GRANT ALL ON TABLE "public"."whatsapp_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."whatsapp_messages" TO "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
