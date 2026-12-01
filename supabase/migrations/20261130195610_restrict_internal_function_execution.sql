-- Browser and API roles have no reason to call these routines. Scheduled cleanup
-- runs as its owner and service_role keeps access. Triggers keep firing:
-- PostgreSQL does not check EXECUTE on the trigger function when a trigger runs.
revoke execute on function public.cleanup_old_notifications() from public, anon, authenticated;
revoke execute on function public.check_booking_conflict() from public, anon, authenticated;
revoke execute on function public.detect_suspicious_booking_activity() from public, anon, authenticated;
revoke execute on function public.detect_suspicious_login_activity() from public, anon, authenticated;
revoke execute on function public.update_customer_booking_stats() from public, anon, authenticated;
revoke execute on function public.update_notification_preferences_timestamp() from public, anon, authenticated;
revoke execute on function public.update_updated_at() from public, anon, authenticated;
revoke execute on function public.update_updated_at_column() from public, anon, authenticated;
