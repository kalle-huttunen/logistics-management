-- RLS tests for the `orders` table. Run with `supabase test db`.
-- Focus: asiakkuus isolation + customer UPDATE is only allowed while
-- status = 'tilattu'.

BEGIN;
SELECT plan(6);

-- Seed: two asiakkuudet, one customer in each, one admin, one driver, two orders.
-- asiakkuudet are created before auth.users so the handle_new_user() trigger can
-- FK customer profiles to them.
INSERT INTO asiakkuudet (id, name) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Asiakas A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Asiakas B');

-- handle_new_user() trigger creates each public.profiles row from raw_user_meta_data.
INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin@test.fi', '', now(),
   jsonb_build_object('full_name', 'Admin', 'role', 'admin')),
  ('22222222-2222-2222-2222-222222222222', 'cust-a@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust A', 'role', 'customer',
                      'asiakkuus_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')),
  ('33333333-3333-3333-3333-333333333333', 'cust-b@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust B', 'role', 'customer',
                      'asiakkuus_id', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')),
  ('44444444-4444-4444-4444-444444444444', 'driver@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver', 'role', 'driver'));

-- Routes seeded so orders below can FK to them.
INSERT INTO asiakkuus_routes (id, asiakkuus_id, name, pickup_address, delivery_address) VALUES
  ('11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A1', 'Kuopio', 'Helsinki'),
  ('22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A2', 'Kuopio', 'Oulu'),
  ('11111111-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B1', 'Turku', 'Vaasa');

-- Seeded as superuser so RLS does not apply; later subtests switch to
-- authenticated role via _test_login() to exercise the policies.
INSERT INTO orders (id, customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description, requested_date, status)
VALUES
  ('00000000-0000-0000-0000-00000000000a',
   '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Test', current_date, 'tilattu'),
  ('00000000-0000-0000-0000-00000000000b',
   '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Test 2', current_date, 'kuski_maaritetty'),
  ('00000000-0000-0000-0000-00000000000c',
   '33333333-3333-3333-3333-333333333333',
   'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   '11111111-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   'Cross test', current_date, 'tilattu');

-- Helper: act as a given user.
CREATE OR REPLACE FUNCTION _test_login(user_id uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
  PERFORM set_config('role', 'authenticated', true);
END; $$ LANGUAGE plpgsql;

-- 1. Customer A can read their own order.
SELECT _test_login('22222222-2222-2222-2222-222222222222');
SELECT isnt_empty(
  $$ SELECT 1 FROM orders WHERE id = '00000000-0000-0000-0000-00000000000a' $$,
  'Customer A reads own order'
);

-- 2. Customer A cannot see Customer B's order (cross-asiakkuus); order C was
--    seeded above as superuser and belongs to Customer B's asiakkuus.
SELECT is_empty(
  $$ SELECT 1 FROM orders WHERE id = '00000000-0000-0000-0000-00000000000c' $$,
  'Customer A cannot read Customer B order'
);

-- 3. Customer A can UPDATE their own tilattu order.
SELECT lives_ok(
  $$ UPDATE orders SET notes = 'edited' WHERE id = '00000000-0000-0000-0000-00000000000a' $$,
  'Customer A updates own tilattu order'
);

-- 4. Customer A cannot UPDATE their own order once it moved past 'tilattu'.
SELECT is_empty(
  $$ UPDATE orders SET notes = 'sneaky' WHERE id = '00000000-0000-0000-0000-00000000000b' RETURNING 1 $$,
  'Customer A cannot update kuski_maaritetty order'
);

-- 5. Driver reads only assigned orders.
SELECT _test_login('44444444-4444-4444-4444-444444444444');
SELECT is_empty(
  $$ SELECT 1 FROM orders WHERE id = '00000000-0000-0000-0000-00000000000a' $$,
  'Driver cannot read unassigned order'
);

-- 6. Admin reads everything.
SELECT _test_login('11111111-1111-1111-1111-111111111111');
SELECT isnt_empty(
  $$ SELECT 1 FROM orders $$,
  'Admin reads all orders'
);

SELECT * FROM finish();
ROLLBACK;
