-- Fleet (kalusto) — truck identity, status, last known odometer.
-- v1: identity columns only. Maintenance lifecycle (katsastus, huoltohistoria,
-- polttoaine) is deferred — schema reserved but not yet populated.

CREATE TYPE truck_status AS ENUM ('kaytossa', 'huollossa', 'poistettu');

CREATE TABLE trucks (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rekisterinumero       TEXT NOT NULL UNIQUE,
  merkki                TEXT NOT NULL,
  malli                 TEXT,
  vuosi                 INTEGER,
  hyotykuorma_kg        INTEGER,
  status                truck_status NOT NULL DEFAULT 'kaytossa',
  last_known_odometer   INTEGER,
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_trucks_status ON trucks(status) WHERE status = 'kaytossa';

CREATE TRIGGER trucks_updated_at
  BEFORE UPDATE ON trucks
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

ALTER TABLE trucks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin and dispatcher read trucks"
  ON trucks FOR SELECT
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Driver reads non-retired trucks"
  ON trucks FOR SELECT
  USING (get_my_role() = 'driver' AND status <> 'poistettu');

CREATE POLICY "Admin manages trucks"
  ON trucks FOR ALL
  USING (get_my_role() = 'admin');
