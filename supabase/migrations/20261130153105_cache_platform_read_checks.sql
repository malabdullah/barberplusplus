-- Evaluate the existing session-wide role predicates once per statement.
ALTER POLICY "Admins view all barbers" ON public.barbers USING ((SELECT public.is_admin()));
ALTER POLICY "Agents can view all barbers" ON public.barbers USING ((SELECT public.is_agent()));
ALTER POLICY "Admins view all bookings" ON public.bookings USING ((SELECT public.is_admin()));
ALTER POLICY "Agents can view all bookings" ON public.bookings USING ((SELECT public.is_agent()));
