-- RLS tests for the `audit_log` table.
-- Focus: actor_id is self-attested (cannot be forged) and non-admins cannot
-- read the log. Admins can read every row.

BEGIN;
SELECT plan(4);

-- handle_new_user() trigger creates the public.profiles row from raw_user_meta_data.
INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('10000000-0000-0000-0000-000000000001', 'admin@test.fi', '', now(),
   jsonb_build_object('full_name', 'Admin', 'role', 'admin')),
  ('20000000-0000-0000-0000-000000000002', 'driver@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver', 'role', 'driver')),
  ('30000000-0000-0000-0000-000000000003', 'other@test.fi', '', now(),
   jsonb_build_object('full_name', 'Other', 'role', 'driver'));

CREATE OR REPLACE FUNCTION _test_login(user_id uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
  PERFORM set_config('role', 'authenticated', true);
END; $$ LANGUAGE plpgsql;

-- 1. Driver can insert a log entry with their own actor_id.
SELECT _test_login('20000000-0000-0000-0000-000000000002');
SELECT lives_ok(
  $$ INSERT INTO audit_log (actor_id, action, entity_type)
     VALUES ('20000000-0000-0000-0000-000000000002', 'create', 'order') $$,
  'Driver inserts own audit entry'
);

-- 2. Driver cannot forge an entry claiming to be someone else.
SELECT throws_ok(
  $$ INSERT INTO audit_log (actor_id, action, entity_type)
     VALUES ('30000000-0000-0000-0000-000000000003', 'create', 'order') $$,
  '42501',
  NULL,
  'Driver cannot spoof another actor_id'
);

-- 3. Driver cannot read the audit log.
SELECT is_empty(
  $$ SELECT 1 FROM audit_log $$,
  'Driver cannot read audit log'
);

-- 4. Admin can read every entry.
SELECT _test_login('10000000-0000-0000-0000-000000000001');
SELECT isnt_empty(
  $$ SELECT 1 FROM audit_log $$,
  'Admin reads audit log'
);

SELECT * FROM finish();
ROLLBACK;
