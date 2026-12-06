-- RLS tests for asiakkuus_routes + asiakkuus_route_prices.
-- Admin and dispatcher write; customer reads own active routes only;
-- driver reads routes referenced by their orders; nobody else.

BEGIN;
SELECT plan(14);

INSERT INTO asiakkuudet (id, name) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Cust A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Cust B');

INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin@test.fi', '', now(),
   jsonb_build_object('full_name', 'Admin', 'role', 'admin')),
  ('22222222-2222-2222-2222-222222222222', 'disp@test.fi', '', now(),
   jsonb_build_object('full_name', 'Disp', 'role', 'dispatcher')),
  ('33333333-3333-3333-3333-333333333333', 'driver@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver', 'role', 'driver')),
  ('44444444-4444-4444-4444-444444444444', 'sub@test.fi', '', now(),
   jsonb_build_object('full_name', 'Sub', 'role', 'subcontractor')),
  ('55555555-5555-5555-5555-555555555555', 'cust-a@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust A', 'role', 'customer',
                      'asiakkuus_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')),
  ('66666666-6666-6666-6666-666666666666', 'cust-b@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust B', 'role', 'customer',
                      'asiakkuus_id', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'));

INSERT INTO asiakkuus_routes (id, asiakkuus_id, name, pickup_address, delivery_address, active) VALUES
  ('11111111-1111-1111-1111-aaaaaaaaaaa1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Kpo-Jns-Kpo', 'Kuopio', 'Joensuu', true),
  ('11111111-1111-1111-1111-aaaaaaaaaaa2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Kpo-Mli',     'Kuopio', 'Mikkeli', false),
  ('11111111-1111-1111-1111-bbbbbbbbbbb1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Tre-Hki',     'Tampere', 'Helsinki', true);

INSERT INTO asiakkuus_route_prices (asiakkuus_route_id, tyyppi, unit_price) VALUES
  ('11111111-1111-1111-1111-aaaaaaaaaaa1', 'tonni',  45.00),
  ('11111111-1111-1111-1111-aaaaaaaaaaa1', 'keikka', 580.00),
  ('11111111-1111-1111-1111-bbbbbbbbbbb1', 'tonni',  60.00);

-- Driver has an order on Cust A's Kpo-Jns-Kpo route (so RLS gives driver visibility).
INSERT INTO orders (id, customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description, requested_date, status, driver_id)
VALUES
  ('00000000-0000-0000-0000-000000000001',
   '55555555-5555-5555-5555-555555555555',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '11111111-1111-1111-1111-aaaaaaaaaaa1',
   'demo', current_date, 'kuski_maaritetty',
   '33333333-3333-3333-3333-333333333333');

CREATE OR REPLACE FUNCTION _test_login(user_id uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
  PERFORM set_config('role', 'authenticated', true);
END; $$ LANGUAGE plpgsql;

-- 1. Admin reads all routes.
SELECT _test_login('11111111-1111-1111-1111-111111111111');
SELECT is((SELECT count(*)::int FROM asiakkuus_routes), 3, 'Admin reads all routes');

-- 2. Dispatcher reads all routes.
SELECT _test_login('22222222-2222-2222-2222-222222222222');
SELECT is((SELECT count(*)::int FROM asiakkuus_routes), 3, 'Dispatcher reads all routes');

-- 3. Dispatcher can INSERT a route.
SELECT lives_ok(
  $$ INSERT INTO asiakkuus_routes (asiakkuus_id, name, pickup_address, delivery_address)
     VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Tre-Oulu', 'Tampere', 'Oulu') $$,
  'Dispatcher inserts route'
);

-- 4. Customer A reads only own active routes (1: Kpo-Jns-Kpo; Kpo-Mli is inactive).
SELECT _test_login('55555555-5555-5555-5555-555555555555');
SELECT is((SELECT count(*)::int FROM asiakkuus_routes), 1, 'Customer A reads only own active routes');

-- 5. Customer A cannot see Cust B's route.
SELECT is_empty(
  $$ SELECT 1 FROM asiakkuus_routes WHERE asiakkuus_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' $$,
  'Customer A cannot see Cust B routes'
);

-- 6. Customer cannot INSERT a route.
SELECT throws_ok(
  $$ INSERT INTO asiakkuus_routes (asiakkuus_id, name, pickup_address, delivery_address)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Hack', 'X', 'Y') $$,
  '42501',
  'new row violates row-level security policy for table "asiakkuus_routes"',
  'Customer cannot insert route'
);

-- 7. Customer reads prices on own active route.
SELECT is(
  (SELECT count(*)::int FROM asiakkuus_route_prices
    WHERE asiakkuus_route_id = '11111111-1111-1111-1111-aaaaaaaaaaa1'),
  2,
  'Customer reads prices on own active route'
);

-- 8. Customer cannot read prices on other asiakkuus routes.
SELECT is_empty(
  $$ SELECT 1 FROM asiakkuus_route_prices
      WHERE asiakkuus_route_id = '11111111-1111-1111-1111-bbbbbbbbbbb1' $$,
  'Customer cannot read prices for other asiakkuus'
);

-- 9. Driver reads route assigned to their order (Kpo-Jns-Kpo).
SELECT _test_login('33333333-3333-3333-3333-333333333333');
SELECT is(
  (SELECT count(*)::int FROM asiakkuus_routes
    WHERE id = '11111111-1111-1111-1111-aaaaaaaaaaa1'),
  1,
  'Driver reads route on assigned order'
);

-- 10. Driver cannot read unassigned route.
SELECT is_empty(
  $$ SELECT 1 FROM asiakkuus_routes WHERE id = '11111111-1111-1111-1111-bbbbbbbbbbb1' $$,
  'Driver cannot read unrelated route'
);

-- 11. Driver cannot read prices at all.
SELECT is_empty(
  $$ SELECT 1 FROM asiakkuus_route_prices $$,
  'Driver cannot read prices'
);

-- 12. Subcontractor without assigned orders sees no routes.
SELECT _test_login('44444444-4444-4444-4444-444444444444');
SELECT is_empty(
  $$ SELECT 1 FROM asiakkuus_routes $$,
  'Subcontractor without assigned orders sees no routes'
);

-- 13. Admin INSERTs price.
SELECT _test_login('11111111-1111-1111-1111-111111111111');
SELECT lives_ok(
  $$ INSERT INTO asiakkuus_route_prices (asiakkuus_route_id, tyyppi, unit_price)
     VALUES ('11111111-1111-1111-1111-aaaaaaaaaaa1', 'kuutio', 52.00) $$,
  'Admin inserts price'
);

-- 14. UNIQUE(asiakkuus_route_id, tyyppi) blocks duplicates.
SELECT throws_ok(
  $$ INSERT INTO asiakkuus_route_prices (asiakkuus_route_id, tyyppi, unit_price)
     VALUES ('11111111-1111-1111-1111-aaaaaaaaaaa1', 'tonni', 99.00) $$,
  '23505',
  NULL,
  'Duplicate (route, tyyppi) is blocked'
);

SELECT * FROM finish();
ROLLBACK;
