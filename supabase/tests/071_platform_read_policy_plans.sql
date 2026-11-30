BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = extensions, public, pg_catalog;
SELECT plan(4);

-- Both roles keep their existing permission checks. Each check is an
-- uncorrelated SELECT so PostgreSQL can evaluate it once per statement.
SELECT is(
  (SELECT qual FROM pg_policies
   WHERE schemaname = 'public' AND tablename = p.table_name AND policyname = p.policy_name),
  format('( SELECT %s() AS %s)', p.helper, p.helper),
  p.policy_name
)
FROM (VALUES
  ('barbers', 'Admins view all barbers', 'is_admin'),
  ('barbers', 'Agents can view all barbers', 'is_agent'),
  ('bookings', 'Admins view all bookings', 'is_admin'),
  ('bookings', 'Agents can view all bookings', 'is_agent')
) AS p(table_name, policy_name, helper);

SELECT * FROM finish();
ROLLBACK;
