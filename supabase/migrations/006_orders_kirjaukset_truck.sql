-- Fleet tracking on transactional tables:
--   orders.truck_id       — planned truck (dispatcher picks)
--   kirjaukset.truck_id   — actual truck used (driver picks/confirms)
--   kirjaukset.odometer_* — start/end odometer; km_driven is derived in app code
--
-- The update_truck_odometer trigger keeps trucks.last_known_odometer in sync
-- using GREATEST so retroactive entries cannot decrement the meter.
-- SECURITY DEFINER + pinned search_path (Safety Rule 12 / migration 002)
-- because drivers have SELECT-only RLS on trucks but the kirjaus they wrote
-- was already authorized — the derived field is a side-effect of that write.

ALTER TABLE orders
  ADD COLUMN truck_id UUID REFERENCES trucks(id);

CREATE INDEX idx_orders_truck ON orders(truck_id) WHERE truck_id IS NOT NULL;

ALTER TABLE kirjaukset
  ADD COLUMN truck_id       UUID REFERENCES trucks(id),
  ADD COLUMN odometer_start INTEGER,
  ADD COLUMN odometer_end   INTEGER,
  ADD CONSTRAINT odometer_end_gte_start
    CHECK (odometer_end IS NULL OR odometer_start IS NULL OR odometer_end >= odometer_start);

CREATE INDEX idx_kirjaukset_truck ON kirjaukset(truck_id) WHERE truck_id IS NOT NULL;

CREATE OR REPLACE FUNCTION update_truck_odometer()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.truck_id IS NOT NULL AND NEW.odometer_end IS NOT NULL THEN
    UPDATE trucks
       SET last_known_odometer = GREATEST(COALESCE(last_known_odometer, 0), NEW.odometer_end)
     WHERE id = NEW.truck_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE TRIGGER kirjaukset_update_truck_odometer
  AFTER INSERT OR UPDATE OF truck_id, odometer_end ON kirjaukset
  FOR EACH ROW
  EXECUTE FUNCTION update_truck_odometer();
