-- Run with a fixed search_path (pg_catalog). Return logical keys and hashes only.
with
ns as materialized (
 select oid, nspname from pg_namespace
 where nspname !~ '^pg_' and nspname <> all(array['information_schema','auth','storage','realtime','vault','cron','net','extensions','graphql','graphql_public','supabase_migrations','supabase_functions','pgsodium','pgsodium_masks','_analytics','_realtime','_supabase','pgmq','pgmq_public'])
), rel as materialized (
 select c.*,n.nspname||'.'||quote_ident(c.relname) as ident from pg_class c join ns n on n.oid=c.relnamespace
 where c.relkind in ('r','p','v','m','S','f','c')
), proc as materialized (
 select p.*,n.nspname||'.'||quote_ident(p.proname)||'('||oidvectortypes(p.proargtypes)||')' as ident
 from pg_proc p join ns n on n.oid=p.pronamespace
), trig as materialized (
 select t.*,t.tgrelid::regclass::text as ident from pg_trigger t
 where not t.tgisinternal and (t.tgrelid in(select oid from rel) or t.tgfoid in(select oid from proc))
), pol as materialized (
 select p.*,p.polrelid::regclass::text as ident from pg_policy p
 where p.polrelid in(select oid from rel) or exists (
 select 1 from pg_depend d join proc f on f.oid=d.refobjid where d.classid='pg_policy'::regclass
 and d.objid=p.oid and d.refclassid='pg_proc'::regclass)
 or p.polrelid in(select oid from pg_class where relnamespace=to_regnamespace('storage'))
), objs(kind,ident,child,props) as (
 select 'schema',nspname::text,'','{}'::jsonb from ns
 union all select case relkind when 'r' then 'table' when 'p' then 'partitioned table' when 'S' then 'sequence' when 'c' then 'composite' when 'm' then 'materialized view' when 'v' then 'view' else 'foreign table' end,ident,'',
 jsonb_build_array(relpersistence,relreplident,reloptions,relispartition,pg_get_expr(relpartbound,oid),pg_get_partkeydef(oid),case when relkind in ('m','v') then pg_get_viewdef(oid,false) end) from rel
 union all select 'sequence settings',r.ident,'',to_jsonb(s)-'seqrelid'-'seqtypid'||jsonb_build_object('type',s.seqtypid::regtype::text) from pg_sequence s join rel r on r.oid=s.seqrelid
 union all select 'row security',ident,'',jsonb_build_array(relrowsecurity,relforcerowsecurity) from rel where relkind in ('r','p')
 union all select 'column',r.ident,a.attname,jsonb_build_array(format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attcollation::regcollation::text,pg_get_expr(d.adbin,d.adrelid),array_position(array(select x.attnum from pg_attribute x where x.attrelid=r.oid and x.attnum>0 and not x.attisdropped order by x.attnum),a.attnum))
 from rel r join pg_attribute a on a.attrelid=r.oid left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attnum>0 and not a.attisdropped
 union all select 'constraint',r.ident,c.conname,jsonb_build_array(pg_get_constraintdef(c.oid,false),c.convalidated,c.condeferrable,c.condeferred,c.connoinherit) from rel r join pg_constraint c on c.conrelid=r.oid
 union all select 'index',r.ident,c.relname,jsonb_build_array(pg_get_indexdef(i.indexrelid),i.indisvalid,i.indisready,i.indisreplident,i.indisclustered,c.reloptions) from rel r join pg_index i on i.indrelid=r.oid join pg_class c on c.oid=i.indexrelid
 union all select 'inheritance',r.ident,i.inhparent::regclass::text,to_jsonb(i.inhseqno) from pg_inherits i join rel r on r.oid=i.inhrelid
 union all select 'trigger',ident,tgname,jsonb_build_array(pg_get_triggerdef(oid,false),tgenabled,tgdeferrable,tginitdeferred) from trig
 union all select 'policy',ident,polname,jsonb_build_array(polpermissive,polcmd,array(select case when x=0 then 'PUBLIC' else pg_get_userbyid(x)::text end from unnest(polroles)x order by 1),pg_get_expr(polqual,polrelid),pg_get_expr(polwithcheck,polrelid)) from pol
 union all select 'function',ident,'',jsonb_build_array(pg_get_functiondef(oid),prokind,proisstrict,provolatile,proparallel,proretset,procost,prorows) from proc where prokind<>'a'
 union all select 'function security',ident,'',jsonb_build_array(prosecdef,proleakproof,proconfig) from proc
 union all select 'type',n.nspname||'.'||quote_ident(t.typname),'',jsonb_build_array(t.typtype,t.typcategory,t.typnotnull,t.typbasetype::regtype::text,t.typdefault,
 array(select enumlabel from pg_enum where enumtypid=t.oid order by enumsortorder),array(select pg_get_constraintdef(oid,false) from pg_constraint where contypid=t.oid order by conname))
 from pg_type t join ns n on n.oid=t.typnamespace where t.typrelid=0 and t.typelem=0
 union all select 'publication',r.ident,p.pubname,jsonb_build_array(p.pubinsert,p.pubupdate,p.pubdelete,p.pubtruncate,p.pubviaroot,pt.attnames,pt.rowfilter) from pg_publication_tables pt join pg_publication p using(pubname) join rel r on r.ident=format('%I.%I',pt.schemaname,pt.tablename)
), access(kind,ident,owner,acl) as (
 select 'schema',n.nspname::text,p.nspowner,coalesce(p.nspacl,acldefault('n',p.nspowner)) from ns n join pg_namespace p using(oid)
 union all select 'relation',ident,relowner,coalesce(relacl,acldefault(case when relkind='S' then 's' else 'r' end::"char",relowner)) from rel
 union all select 'routine',ident,proowner,coalesce(proacl,acldefault('f',proowner)) from proc
 union all select 'column',r.ident||'.'||quote_ident(a.attname),r.relowner,a.attacl from rel r join pg_attribute a on a.attrelid=r.oid where a.attnum>0 and not a.attisdropped and a.attacl is not null
 union all select 'type',n.nspname||'.'||quote_ident(t.typname),t.typowner,coalesce(t.typacl,acldefault('T',t.typowner)) from pg_type t join ns n on n.oid=t.typnamespace where t.typelem=0 and t.typrelid=0
 union all select 'default',coalesce(n.nspname,'[global]')||'.'||quote_ident(pg_get_userbyid(d.defaclrole))||'.'||d.defaclobjtype::text,d.defaclrole,d.defaclacl from pg_default_acl d left join ns n on n.oid=d.defaclnamespace where n.oid is not null or d.defaclnamespace=0
), addresses(cls,id) as materialized (
 select 'pg_class'::regclass,oid from rel union all select 'pg_proc'::regclass,oid from proc
 union all select 'pg_trigger'::regclass,oid from trig union all select 'pg_policy'::regclass,oid from pol
 union all select 'pg_class'::regclass,i.indexrelid from pg_index i join rel r on r.oid=i.indrelid
 union all select 'pg_attrdef'::regclass,d.oid from pg_attrdef d join rel r on r.oid=d.adrelid
 union all select 'pg_rewrite'::regclass,d.oid from pg_rewrite d join rel r on r.oid=d.ev_class
 union all select 'pg_constraint'::regclass,d.oid from pg_constraint d join rel r on r.oid=d.conrelid
 union all select 'pg_type'::regclass,t.oid from pg_type t join ns n on n.oid=t.typnamespace
), edges as materialized (
 select d.* from pg_depend d where (d.classid,d.objid) in(select cls,id from addresses)
 or (d.refclassid,d.refobjid) in(select cls,id from addresses)
), dep as (
 select s.type,s.identity,jsonb_agg(distinct jsonb_build_array(d.deptype,t.type,t.identity) order by jsonb_build_array(d.deptype,t.type,t.identity)) targets
 from edges d cross join lateral pg_identify_object(d.classid,d.objid,d.objsubid) s
 cross join lateral pg_identify_object(d.refclassid,d.refobjid,d.refobjsubid) t group by s.type,s.identity
), platform as (
 select n.oid,n.nspname from pg_namespace n where n.nspname in ('auth','storage','realtime','extensions','vault','cron','net','graphql','graphql_public','supabase_functions')
), platform_grants(kind,ident,acl) as (
 select 'schema',nspname::text,nspacl from pg_namespace where oid in(select oid from platform)
 union all select 'relation',format('%I.%I',n.nspname,c.relname),c.relacl from pg_class c join platform n on n.oid=c.relnamespace where c.relacl is not null
 union all select 'column',format('%I.%I.%I',n.nspname,c.relname,a.attname),a.attacl from pg_attribute a join pg_class c on c.oid=a.attrelid join platform n on n.oid=c.relnamespace where a.attacl is not null and a.attnum>0 and not a.attisdropped
 union all select 'routine',format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)),p.proacl from pg_proc p join platform n on n.oid=p.pronamespace where p.proacl is not null
), platform_shapes as (
 select n.nspname,'relations' as kind,c.relname::text as name,jsonb_build_array(c.relkind,c.relrowsecurity,c.relforcerowsecurity,
 array(select jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped order by a.attnum)) as shape
 from pg_class c join platform n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m','S')
 union all select n.nspname,'routines',p.proname||'('||oidvectortypes(p.proargtypes)||')',jsonb_build_array(pg_get_function_result(p.oid),p.prokind,p.prosecdef,p.provolatile) from pg_proc p join platform n on n.oid=p.pronamespace
), records as (
 select * from objs
 union all select kind||' access',ident,'',jsonb_build_array(pg_get_userbyid(owner),
 array(select jsonb_build_array(case when x.grantee=0 then 'PUBLIC' else pg_get_userbyid(x.grantee)::text end,pg_get_userbyid(x.grantor),x.privilege_type,x.is_grantable) v from aclexplode(acl)x order by v)) from access
 union all select 'dependency',identity,type,targets from dep
 union all select 'effective routine access',p.ident,'',jsonb_build_array(has_function_privilege('anon',p.oid,'execute'),has_function_privilege('authenticated',p.oid,'execute'),has_function_privilege('service_role',p.oid,'execute')) from proc p
 union all select 'platform bootstrap',nspname,kind,jsonb_agg(jsonb_build_array(name,shape) order by name collate "C") from platform_shapes group by nspname,kind
 union all select 'platform ACL',ident,kind,jsonb_agg(jsonb_build_array(case when x.grantee=0 then 'PUBLIC' else pg_get_userbyid(x.grantee)::text end,pg_get_userbyid(x.grantor),x.privilege_type,x.is_grantable) order by case when x.grantee=0 then 'PUBLIC' else pg_get_userbyid(x.grantee)::text end collate "C",pg_get_userbyid(x.grantor)::text collate "C",x.privilege_type collate "C",x.is_grantable) from platform_grants g cross join lateral aclexplode(g.acl)x group by ident,kind
 union all select 'extension',extname,'',jsonb_build_array(extversion,extnamespace::regnamespace::text) from pg_extension
 union all select 'role',rolname,'',jsonb_build_array(rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls) from pg_roles
 union all select 'membership',pg_get_userbyid(member),pg_get_userbyid(roleid)||' via '||pg_get_userbyid(grantor),jsonb_build_array(admin_option,inherit_option,set_option) from pg_auth_members
)
select kind,ident,child,encode(sha256(convert_to(props::text,'UTF8')),'hex') as hash from records
