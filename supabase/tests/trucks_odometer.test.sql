-- Tests for kirjaukset.truck_id / odometer columns and the
-- update_truck_odometer trigger that maintains trucks.last_known_odometer.

BEGIN;
SELECT plan(7);

-- Seed
INSERT INTO trucks (id, rekisterinumero, merkki, last_known_odometer) VALUES
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'ABC-001', 'Volvo', NULL);

INSERT INTO asiakkuudet (id, name) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Cust A');

INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
VALUES
  ('22222222-2222-2222-2222-222222222222', 'cust@test.fi', '', now(),
   jsonb_build_object('full_name', 'Cust', 'role', 'customer',
                      'asiakkuus_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')),
  ('33333333-3333-3333-3333-333333333333', 'driver@test.fi', '', now(),
   jsonb_build_object('full_name', 'Driver', 'role', 'driver'));

INSERT INTO asiakkuus_routes (id, asiakkuus_id, name, pickup_address, delivery_address) VALUES
  ('11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Kpo-Jns', 'Kuopio', 'Joensuu');

INSERT INTO orders (id, customer_id, asiakkuus_id, asiakkuus_route_id,
                    cargo_description, requested_date, status, driver_id, truck_id)
VALUES
  ('00000000-0000-0000-0000-00000000000a',
   '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Test', current_date, 'purettu',
   '33333333-3333-3333-3333-333333333333',
   'cccccccc-cccc-cccc-cccc-ccccccccccc1');

-- 1. CHECK constraint rejects end < start (run as superuser since the
--    constraint is independent of RLS).
SELECT throws_ok(
  $$ INSERT INTO kirjaukset (order_id, driver_id, koodi, tyyppi, paivamaara,
                             truck_id, odometer_start, odometer_end)
     VALUES ('00000000-0000-0000-0000-00000000000a',
             '33333333-3333-3333-3333-333333333333',
             'X1', 'keikka', current_date,
             'cccccccc-cccc-cccc-cccc-ccccccccccc1', 200000, 199000) $$,
  '23514',
  NULL,
  'CHECK rejects odometer_end < odometer_start'
);

-- 2. Insert a kirjaus with odometer_end -> trigger sets last_known_odometer.
INSERT INTO kirjaukset (order_id, driver_id, koodi, tyyppi, paivamaara,
                        truck_id, odometer_start, odometer_end)
VALUES ('00000000-0000-0000-0000-00000000000a',
        '33333333-3333-3333-3333-333333333333',
        'K1', 'keikka', current_date,
        'cccccccc-cccc-cccc-cccc-ccccccccccc1', 100000, 100500);

SELECT is(
  (SELECT last_known_odometer FROM trucks WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'),
  100500,
  'Trigger sets last_known_odometer from first kirjaus'
);

-- 3. Insert a higher odometer -> last_known_odometer increases.
INSERT INTO kirjaukset (order_id, driver_id, koodi, tyyppi, paivamaara,
                        truck_id, odometer_start, odometer_end)
VALUES ('00000000-0000-0000-0000-00000000000a',
        '33333333-3333-3333-3333-333333333333',
        'K2', 'keikka', current_date,
        'cccccccc-cccc-cccc-cccc-ccccccccccc1', 100500, 101200);

SELECT is(
  (SELECT last_known_odometer FROM trucks WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'),
  101200,
  'Trigger advances last_known_odometer'
);

-- 4. Out-of-order insert with LOWER end -> last_known_odometer unchanged (GREATEST).
INSERT INTO kirjaukset (order_id, driver_id, koodi, tyyppi, paivamaara,
                        truck_id, odometer_start, odometer_end)
VALUES ('00000000-0000-0000-0000-00000000000a',
        '33333333-3333-3333-3333-333333333333',
        'K3-retro', 'keikka', current_date - 30,
        'cccccccc-cccc-cccc-cccc-ccccccccccc1', 99000, 99800);

SELECT is(
  (SELECT last_known_odometer FROM trucks WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'),
  101200,
  'Out-of-order retroactive kirjaus does not decrement last_known_odometer'
);

-- 5. Kirjaus without odometer_end does not change last_known_odometer.
INSERT INTO kirjaukset (order_id, driver_id, koodi, tyyppi, paivamaara,
                        truck_id, odometer_start, odometer_end)
VALUES ('00000000-0000-0000-0000-00000000000a',
        '33333333-3333-3333-3333-333333333333',
        'K4-nullend', 'keikka', current_date,
        'cccccccc-cccc-cccc-cccc-ccccccccccc1', 101200, NULL);

SELECT is(
  (SELECT last_known_odometer FROM trucks WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'),
  101200,
  'Null odometer_end leaves last_known_odometer unchanged'
);

-- 6. Kirjaus without truck_id does not error and does not write to any truck.
INSERT INTO kirjaukset (order_id, driver_id, koodi, tyyppi, paivamaara, odometer_end)
VALUES ('00000000-0000-0000-0000-00000000000a',
        '33333333-3333-3333-3333-333333333333',
        'K5-notruck', 'keikka', current_date, 999999);

SELECT is(
  (SELECT last_known_odometer FROM trucks WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'),
  101200,
  'Kirjaus without truck_id does not touch any truck'
);

-- 7. UPDATE that raises odometer_end on existing kirjaus -> trigger fires.
UPDATE kirjaukset SET odometer_end = 102000 WHERE koodi = 'K4-nullend';
SELECT is(
  (SELECT last_known_odometer FROM trucks WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'),
  102000,
  'UPDATE odometer_end fires trigger and raises last_known_odometer'
);

SELECT * FROM finish();
ROLLBACK;
