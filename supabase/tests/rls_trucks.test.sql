-- RLS tests for the `trucks` table.
-- Drivers read non-retired trucks; admin manages; dispatcher reads only.

BEGIN;
SELECT plan(10);

INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin@test.fi', '', now(),
   jsonb_build_object('full_name', 'Admin', 'role', 'admin')),
  ('22222222-2222-2222-2222-222222222222', 'disp@test.fi', '', now(),
   jsonb_build_object('full_name', 'Disp', 'role', 'dispatcher')),
  ('33333333-3333-3333-3333-333333333333', 'driver@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver', 'role', 'driver')),
  ('44444444-4444-4444-4444-444444444444', 'sub@test.fi', '', now(),
   jsonb_build_object('full_name', 'Sub', 'role', 'subcontractor'));

INSERT INTO asiakkuudet (id, name) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Cust A');
INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('55555555-5555-5555-5555-555555555555', 'cust@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust', 'role', 'customer',
                      'asiakkuus_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'));

INSERT INTO trucks (id, rekisterinumero, merkki, malli, status) VALUES
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'ABC-001', 'Volvo', 'FH16', 'kaytossa'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc2', 'ABC-002', 'Scania', 'R500', 'huollossa'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc3', 'ABC-003', 'MAN', 'TGX', 'poistettu');

CREATE OR REPLACE FUNCTION _test_login(user_id uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
  PERFORM set_config('role', 'authenticated', true);
END; $$ LANGUAGE plpgsql;

-- 1. Admin reads all trucks (3 rows).
SELECT _test_login('11111111-1111-1111-1111-111111111111');
SELECT is(
  (SELECT count(*)::int FROM trucks),
  3,
  'Admin reads all trucks (3 rows)'
);

-- 2. Dispatcher reads all trucks (3 rows).
SELECT _test_login('22222222-2222-2222-2222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM trucks),
  3,
  'Dispatcher reads all trucks (3 rows)'
);

-- 3. Driver reads non-retired trucks (2 rows: kaytossa + huollossa).
SELECT _test_login('33333333-3333-3333-3333-333333333333');
SELECT is(
  (SELECT count(*)::int FROM trucks),
  2,
  'Driver reads non-retired trucks (2 rows)'
);

-- 4. Driver cannot SELECT poistettu truck.
SELECT is_empty(
  $$ SELECT 1 FROM trucks WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3' $$,
  'Driver cannot read poistettu truck'
);

-- 5. Subcontractor reads no trucks.
SELECT _test_login('44444444-4444-4444-4444-444444444444');
SELECT is(
  (SELECT count(*)::int FROM trucks),
  0,
  'Subcontractor reads no trucks'
);

-- 6. Customer reads no trucks.
SELECT _test_login('55555555-5555-5555-5555-555555555555');
SELECT is(
  (SELECT count(*)::int FROM trucks),
  0,
  'Customer reads no trucks'
);

-- 7. Dispatcher cannot INSERT a truck.
-- INSERT under RLS raises 42501 (insufficient_privilege) when WITH CHECK fails,
-- mirroring the audit_log spoof test.
SELECT _test_login('22222222-2222-2222-2222-222222222222');
SELECT throws_ok(
  $$ INSERT INTO trucks (rekisterinumero, merkki) VALUES ('XYZ-9', 'Volvo') $$,
  '42501',
  NULL,
  'Dispatcher cannot INSERT trucks'
);

-- 8. Dispatcher cannot UPDATE a truck.
SELECT is_empty(
  $$ UPDATE trucks SET notes = 'sneaky' WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1' RETURNING 1 $$,
  'Dispatcher cannot UPDATE trucks'
);

-- 9. Admin can INSERT a truck.
SELECT _test_login('11111111-1111-1111-1111-111111111111');
SELECT lives_ok(
  $$ INSERT INTO trucks (rekisterinumero, merkki) VALUES ('NEW-1', 'DAF') $$,
  'Admin can INSERT trucks'
);

-- 10. Admin can UPDATE a truck.
SELECT lives_ok(
  $$ UPDATE trucks SET status = 'huollossa' WHERE rekisterinumero = 'NEW-1' $$,
  'Admin can UPDATE trucks'
);

SELECT * FROM finish();
ROLLBACK;
