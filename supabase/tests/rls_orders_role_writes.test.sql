-- Tests for the orders_guard_role_writes trigger (migration 009): customers
-- and drivers may write only what their own flows in the app write; admin
-- and dispatcher stay unlimited. Each legitimate write below is one the app
-- makes (file named), each refused one is a write the UI never sends.

BEGIN;
SELECT plan(40);

INSERT INTO asiakkuudet (id, name) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Asiakas A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Asiakas B');

INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin@test.fi', '', now(),
   jsonb_build_object('full_name', 'Admin', 'role', 'admin')),
  ('12121212-1212-1212-1212-121212121212', 'disp@test.fi', '', now(),
   jsonb_build_object('full_name', 'Dispatcher', 'role', 'dispatcher')),
  ('22222222-2222-2222-2222-222222222222', 'cust-a1@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust A1', 'role', 'customer',
                      'asiakkuus_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')),
  ('23232323-2323-2323-2323-232323232323', 'cust-a2@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust A2', 'role', 'customer',
                      'asiakkuus_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')),
  ('44444444-4444-4444-4444-444444444444', 'driver-1@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver One', 'role', 'driver')),
  ('55555555-5555-5555-5555-555555555555', 'driver-2@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver Two', 'role', 'subcontractor'));

INSERT INTO asiakkuus_routes (id, asiakkuus_id, name, pickup_address, delivery_address) VALUES
  ('11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A1', 'Kuopio', 'Helsinki'),
  ('22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A2', 'Kuopio', 'Oulu'),
  ('11111111-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B1', 'Turku', 'Vaasa');

INSERT INTO trucks (id, rekisterinumero, merkki) VALUES
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'ABC-001', 'Volvo');

-- t: new order. k: driver One, kuski_maaritetty. l: driver One, lastattu.
-- d2: driver Two (subcontractor), kuski_maaritetty.
INSERT INTO orders (id, customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                    requested_date, status, driver_id)
VALUES
  ('00000000-0000-0000-0000-0000000000a1', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'T', current_date, 'tilattu', NULL),
  ('00000000-0000-0000-0000-0000000000a2', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'K', current_date, 'kuski_maaritetty', '44444444-4444-4444-4444-444444444444'),
  ('00000000-0000-0000-0000-0000000000a3', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'L', current_date, 'lastattu', '44444444-4444-4444-4444-444444444444'),
  ('00000000-0000-0000-0000-0000000000a4', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'D2', current_date, 'kuski_maaritetty', '55555555-5555-5555-5555-555555555555');

CREATE OR REPLACE FUNCTION _test_login(user_id uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
  PERFORM set_config('role', 'authenticated', true);
END; $$ LANGUAGE plpgsql;

-- ── Customer: the app's writes (CustomerOrderView, lib/orders) ──────────
SELECT _test_login('22222222-2222-2222-2222-222222222222');

SELECT lives_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, notes, status)
     VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
             '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Uusi', current_date, NULL, 'tilattu') $$,
  'Customer creates a tilattu order for their own asiakkuus'
);
SELECT lives_ok(
  $$ UPDATE orders SET asiakkuus_route_id = '22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
                       cargo_description = 'Muokattu', requested_date = current_date + 1,
                       notes = 'lisätieto'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  'Customer edits route, cargo, date and notes of a tilattu order'
);
SELECT lives_ok(
  $$ UPDATE orders SET deleted_at = now(), deleted_by = '22222222-2222-2222-2222-222222222222'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  'Customer soft-deletes a tilattu order as themselves'
);
SELECT lives_ok(
  $$ UPDATE orders SET deleted_at = NULL, deleted_by = NULL
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  'Customer restores a soft-deleted tilattu order'
);

SELECT _test_login('23232323-2323-2323-2323-232323232323');
SELECT lives_ok(
  $$ UPDATE orders SET notes = 'sisar muokkasi' WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  'A sibling customer of the same asiakkuus edits the tilattu order'
);

-- ── Customer: refused ───────────────────────────────────────────────────
SELECT _test_login('22222222-2222-2222-2222-222222222222');

SELECT throws_ok(
  $$ UPDATE orders SET status = 'kuski_maaritetty' WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'Customer cannot set the status'
);
SELECT throws_ok(
  $$ UPDATE orders SET driver_id = '44444444-4444-4444-4444-444444444444'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'Customer cannot set a driver'
);
SELECT throws_ok(
  $$ UPDATE orders SET truck_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'Customer cannot set a truck'
);
SELECT throws_ok(
  $$ UPDATE orders SET archived = true WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'Customer cannot archive'
);
SELECT throws_ok(
  $$ UPDATE orders SET customer_id = '23232323-2323-2323-2323-232323232323'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'Customer cannot hand the order to another customer'
);
SELECT throws_ok(
  $$ UPDATE orders SET deleted_at = now(), deleted_by = '11111111-1111-1111-1111-111111111111'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'Customer cannot record someone else as the deleter'
);
SELECT throws_ok(
  $$ UPDATE orders SET asiakkuus_route_id = '11111111-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'Customer cannot use another asiakkuus route'
);
SELECT is_empty(
  $$ UPDATE orders SET notes = 'myöhässä' WHERE id = '00000000-0000-0000-0000-0000000000a2' RETURNING 1 $$,
  'Customer cannot edit once the status has moved on'
);
SELECT is_empty(
  $$ UPDATE orders SET status = 'tilattu', driver_id = NULL
      WHERE id = '00000000-0000-0000-0000-0000000000a2' RETURNING 1 $$,
  'Customer cannot pull a moved-on order back to tilattu'
);
SELECT throws_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, status)
     VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
             '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X', current_date, 'kirjattu') $$,
  '42501', NULL, 'Customer cannot create an order in a later status'
);
SELECT throws_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, status, driver_id)
     VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
             '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X', current_date, 'tilattu',
             '44444444-4444-4444-4444-444444444444') $$,
  '42501', NULL, 'Customer cannot create an order with a driver'
);
SELECT throws_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, status, truck_id)
     VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
             '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X', current_date, 'tilattu',
             'cccccccc-cccc-cccc-cccc-ccccccccccc1') $$,
  '42501', NULL, 'Customer cannot create an order with a truck'
);
SELECT throws_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, status)
     VALUES ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
             '11111111-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'X', current_date, 'tilattu') $$,
  '42501', NULL, 'Customer cannot bill an order to another asiakkuus'
);
SELECT throws_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, status)
     VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
             '11111111-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'X', current_date, 'tilattu') $$,
  '42501', NULL, 'Customer cannot create an order on another asiakkuus route'
);

-- ── Driver: the app's writes (DriverOrderView, createKirjaus) ───────────
SELECT _test_login('44444444-4444-4444-4444-444444444444');

SELECT lives_ok($$ UPDATE orders SET status = 'lastattu' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Driver marks loaded');
SELECT lives_ok($$ UPDATE orders SET status = 'kuski_maaritetty' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Driver undoes loading');
SELECT lives_ok($$ UPDATE orders SET status = 'lastattu' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Driver marks loaded again');
SELECT lives_ok($$ UPDATE orders SET status = 'purettu' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Driver marks unloaded');
SELECT lives_ok($$ UPDATE orders SET status = 'lastattu' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Driver undoes unloading');
SELECT lives_ok($$ UPDATE orders SET status = 'purettu' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Driver marks unloaded again');
SELECT lives_ok($$ UPDATE orders SET status = 'kirjattu' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Driver files the kirjaus step');

-- ── Driver: refused ─────────────────────────────────────────────────────
SELECT is_empty(
  $$ UPDATE orders SET status = 'lastattu' WHERE id = '00000000-0000-0000-0000-0000000000a4' RETURNING 1 $$,
  'Driver cannot change another driver''s order'
);
SELECT throws_ok(
  $$ UPDATE orders SET status = 'kirjattu' WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', NULL, 'Driver cannot skip unloading'
);
SELECT throws_ok(
  $$ UPDATE orders SET status = 'purettu' WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  '42501', NULL, 'Driver cannot undo kirjattu'
);
SELECT throws_ok(
  $$ UPDATE orders SET status = 'tilattu' WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', NULL, 'Driver cannot send an order back to tilattu'
);
SELECT throws_ok(
  $$ UPDATE orders SET notes = 'kuskin muistiinpano' WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', NULL, 'Driver cannot edit order details'
);
SELECT throws_ok(
  $$ UPDATE orders SET truck_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'
      WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', NULL, 'Driver cannot set the planned truck'
);
SELECT throws_ok(
  $$ UPDATE orders SET driver_id = '55555555-5555-5555-5555-555555555555'
      WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', NULL, 'Driver cannot hand the order to another driver'
);
SELECT throws_ok(
  $$ UPDATE orders SET archived = true WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', NULL, 'Driver cannot archive'
);
SELECT throws_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, status)
     VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
             '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X', current_date, 'tilattu') $$,
  '42501', NULL, 'Driver cannot create orders'
);

-- ── Dispatcher and admin: unlimited, including an old build's writes ────
SELECT _test_login('12121212-1212-1212-1212-121212121212');

SELECT lives_ok(
  $$ UPDATE orders SET driver_id = '44444444-4444-4444-4444-444444444444', status = 'kuski_maaritetty'
      WHERE id = '00000000-0000-0000-0000-0000000000a1' $$,
  'Dispatcher assigns a driver with a status, as builds before 008 send it'
);
SELECT lives_ok(
  $$ UPDATE orders SET truck_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1', notes = 'auto'
      WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  'Dispatcher sets the truck and edits details'
);
SELECT lives_ok(
  $$ INSERT INTO orders (customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                         requested_date, status)
     VALUES ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
             '11111111-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Dispatcher', current_date, 'tilattu') $$,
  'Dispatcher creates an order for any asiakkuus'
);

SELECT _test_login('11111111-1111-1111-1111-111111111111');
SELECT lives_ok(
  $$ UPDATE orders SET archived = true WHERE id = '00000000-0000-0000-0000-0000000000a2' $$,
  'Admin archives a kirjattu order'
);
SELECT lives_ok(
  $$ UPDATE orders SET deleted_at = now(), deleted_by = '11111111-1111-1111-1111-111111111111', status = 'lastattu'
      WHERE id = '00000000-0000-0000-0000-0000000000a3' $$,
  'Admin soft-deletes and corrects the status'
);

SELECT * FROM finish();
ROLLBACK;
