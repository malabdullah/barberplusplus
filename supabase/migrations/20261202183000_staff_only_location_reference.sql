-- Customer apps list governorates/cities only through customer-booking
-- discovery-filters (places with a bookable shop). The full reference lists
-- are reserved for live staff accounts (admins, managers and barbers), who
-- need them to set or display a shop's location.
-- HOLD: apply only after an iOS build that no longer reads these tables is
-- public; earlier iOS builds read them anonymously and would show no cities.
create function public.can_read_location_reference() returns boolean
language sql stable security definer set search_path='' as $$ select private.live_staff_role() is not null; $$;
revoke all on function public.can_read_location_reference() from public,anon;
grant execute on function public.can_read_location_reference() to authenticated,service_role;

drop policy "Public read access" on public.areas;
drop policy "Public read access" on public.governorates;
create policy "Staff read location reference" on public.areas for select to authenticated
  using ((select public.can_read_location_reference()));
create policy "Staff read location reference" on public.governorates for select to authenticated
  using ((select public.can_read_location_reference()));
