-- Tests for the orders_sync_assignment_status trigger (migration 008): the
-- tilattu <-> kuski_maaritetty step follows the row's driver_id whatever
-- status the writer sent, so a dispatcher working from a stale board cannot
-- leave an order with a driver in 'tilattu' (the "Ei kuskia" column).
-- Writes run as a dispatcher through RLS, like the Kanban board's.

BEGIN;
SELECT plan(11);

INSERT INTO asiakkuudet (id, name) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Asiakas A');

INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'dispatcher@test.fi', '', now(),
   jsonb_build_object('full_name', 'Dispatcher', 'role', 'dispatcher')),
  ('22222222-2222-2222-2222-222222222222', 'cust-a@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust A', 'role', 'customer',
                      'asiakkuus_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')),
  ('44444444-4444-4444-4444-444444444444', 'driver-1@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver One', 'role', 'driver')),
  ('55555555-5555-5555-5555-555555555555', 'driver-2@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver Two', 'role', 'driver'));

INSERT INTO asiakkuus_routes (id, asiakkuus_id, name, pickup_address, delivery_address) VALUES
  ('11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A1', 'Kuopio', 'Helsinki');

INSERT INTO trucks (id, rekisterinumero, merkki) VALUES
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'ABC-001', 'Volvo');

-- a: new order, nothing assigned. b: driver One assigned, kuski_maaritetty.
-- c: driver One assigned, already lastattu.
INSERT INTO orders (id, customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                    requested_date, status, driver_id)
VALUES
  ('00000000-0000-0000-0000-00000000000a', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'A', current_date, 'tilattu', NULL),
  ('00000000-0000-0000-0000-00000000000b', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'B', current_date, 'kuski_maaritetty', '44444444-4444-4444-4444-444444444444'),
  ('00000000-0000-0000-0000-00000000000c', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'C', current_date, 'lastattu', '44444444-4444-4444-4444-444444444444');

CREATE OR REPLACE FUNCTION _test_login(user_id uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
  PERFORM set_config('role', 'authenticated', true);
END; $$ LANGUAGE plpgsql;

SELECT _test_login('11111111-1111-1111-1111-111111111111');

-- 1. A truck alone does not move the order: the truck is independent of status.
UPDATE orders SET truck_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'
 WHERE id = '00000000-0000-0000-0000-00000000000a';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000a'),
  'tilattu',
  'Truck without driver keeps the order in tilattu'
);

-- 2. The stale writer from the follow-up: it saw no truck (or the old rule),
--    so it sends only driver_id. The database moves the order anyway.
UPDATE orders SET driver_id = '44444444-4444-4444-4444-444444444444'
 WHERE id = '00000000-0000-0000-0000-00000000000a';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000a'),
  'kuski_maaritetty',
  'Setting a driver without a status moves tilattu to kuski_maaritetty'
);

-- 3. A writer that read the order before another dispatcher's assignment
--    sends 'tilattu' explicitly together with a driver: still corrected.
UPDATE orders SET driver_id = '55555555-5555-5555-5555-555555555555', status = 'tilattu'
 WHERE id = '00000000-0000-0000-0000-00000000000a';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000a'),
  'kuski_maaritetty',
  'A driver with an explicit tilattu status is stored as kuski_maaritetty'
);

-- 4. Replacing the driver keeps kuski_maaritetty.
UPDATE orders SET driver_id = '55555555-5555-5555-5555-555555555555'
 WHERE id = '00000000-0000-0000-0000-00000000000b';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000b'),
  'kuski_maaritetty',
  'Replacing the driver keeps kuski_maaritetty'
);

-- 5. Clearing the driver of a kuski_maaritetty order returns it to tilattu,
--    without the writer sending a status.
UPDATE orders SET driver_id = NULL
 WHERE id = '00000000-0000-0000-0000-00000000000b';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000b'),
  'tilattu',
  'Clearing the driver of a kuski_maaritetty order returns it to tilattu'
);

-- 6. Progress is preserved: replacing the driver of a lastattu order.
UPDATE orders SET driver_id = '55555555-5555-5555-5555-555555555555'
 WHERE id = '00000000-0000-0000-0000-00000000000c';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000c'),
  'lastattu',
  'Replacing the driver of a lastattu order keeps lastattu'
);

-- 7. Progress is preserved: clearing the driver of a lastattu order.
UPDATE orders SET driver_id = NULL
 WHERE id = '00000000-0000-0000-0000-00000000000c';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000c'),
  'lastattu',
  'Clearing the driver of a lastattu order keeps lastattu'
);

-- 8. Edits that do not touch the driver leave the status alone.
UPDATE orders SET notes = 'muokattu'
 WHERE id = '00000000-0000-0000-0000-00000000000a';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000a'),
  'kuski_maaritetty',
  'An unrelated edit keeps kuski_maaritetty'
);

-- 9. An order created with a driver and a truck does not start in tilattu.
INSERT INTO orders (id, customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                    requested_date, status, driver_id, truck_id)
VALUES ('00000000-0000-0000-0000-00000000000d', '22222222-2222-2222-2222-222222222222',
        'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'D', current_date, 'tilattu', '44444444-4444-4444-4444-444444444444',
        'cccccccc-cccc-cccc-cccc-ccccccccccc1');
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000d'),
  'kuski_maaritetty',
  'An order inserted with a driver and a truck is stored as kuski_maaritetty'
);

-- 10. THE OWNER'S CHOICE, and the only case that encodes it: a driver alone,
--     with no truck, moves the order (SYSTEM.md, FLOWS.md and the client
--     test plan). Commit a6dfb6e had the board wait for driver and truck.
--     Switching to that rule is one condition in the trigger function
--     (`AND NEW.truck_id IS NOT NULL` on the first branch, in a new
--     migration), and this case then expects 'tilattu'. Every other case
--     here sets a truck where it matters, so it holds under either rule.
INSERT INTO orders (id, customer_id, asiakkuus_id, asiakkuus_route_id, cargo_description,
                    requested_date, status)
VALUES ('00000000-0000-0000-0000-00000000000e', '22222222-2222-2222-2222-222222222222',
        'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'E', current_date, 'tilattu');
UPDATE orders SET driver_id = '44444444-4444-4444-4444-444444444444'
 WHERE id = '00000000-0000-0000-0000-00000000000e';
SELECT is(
  (SELECT status::text FROM orders WHERE id = '00000000-0000-0000-0000-00000000000e'),
  'kuski_maaritetty',
  'A driver without a truck moves tilattu to kuski_maaritetty (documented rule)'
);

-- 11. The invariant over every row this test wrote, true under either rule.
SELECT is_empty(
  $$ SELECT 1 FROM orders WHERE driver_id IS NOT NULL AND truck_id IS NOT NULL AND status = 'tilattu' $$,
  'No order has a driver and a truck while in tilattu'
);

SELECT * FROM finish();
ROLLBACK;
