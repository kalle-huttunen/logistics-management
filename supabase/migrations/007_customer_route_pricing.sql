-- ============================================================
-- Per-customer per-route pricing.
-- Drops the customer-agnostic price_table and the free-text
-- pickup/delivery columns on orders in favor of a route catalog
-- per asiakkuus. Pre-launch destructive migration.
-- ============================================================

-- 1. asiakkuus_routes
CREATE TABLE asiakkuus_routes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asiakkuus_id      UUID NOT NULL REFERENCES asiakkuudet(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  pickup_address    TEXT NOT NULL,
  delivery_address  TEXT NOT NULL,
  notes             TEXT,
  active            BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(asiakkuus_id, name)
);

CREATE INDEX idx_asiakkuus_routes_asiakkuus ON asiakkuus_routes(asiakkuus_id);
CREATE INDEX idx_asiakkuus_routes_active
  ON asiakkuus_routes(asiakkuus_id) WHERE active = true;

CREATE TRIGGER asiakkuus_routes_updated_at
  BEFORE UPDATE ON asiakkuus_routes
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- 2. asiakkuus_route_prices
CREATE TABLE asiakkuus_route_prices (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asiakkuus_route_id   UUID NOT NULL REFERENCES asiakkuus_routes(id) ON DELETE CASCADE,
  tyyppi               kirjaus_tyyppi NOT NULL,
  unit_price           NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  active               BOOLEAN NOT NULL DEFAULT true,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(asiakkuus_route_id, tyyppi)
);

CREATE INDEX idx_asiakkuus_route_prices_route
  ON asiakkuus_route_prices(asiakkuus_route_id);

CREATE TRIGGER asiakkuus_route_prices_updated_at
  BEFORE UPDATE ON asiakkuus_route_prices
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- 3. orders: route replaces pickup/delivery. supabase db reset applies
--    migrations against an empty DB, so NOT NULL is safe here directly;
--    seed scripts populate the column for demo data.
ALTER TABLE orders ADD COLUMN asiakkuus_route_id UUID NOT NULL REFERENCES asiakkuus_routes(id);
ALTER TABLE orders DROP COLUMN pickup_address;
ALTER TABLE orders DROP COLUMN delivery_address;
CREATE INDEX idx_orders_asiakkuus_route ON orders(asiakkuus_route_id);

-- 4. drop legacy
DROP TABLE price_table;

-- ============================================================
-- 5. RLS
-- ============================================================
ALTER TABLE asiakkuus_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE asiakkuus_route_prices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin and dispatcher manage routes"
  ON asiakkuus_routes FOR ALL
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Customer reads own active routes"
  ON asiakkuus_routes FOR SELECT
  USING (
    get_my_role() = 'customer'
    AND active = true
    AND asiakkuus_id = get_my_asiakkuus_id()
  );

CREATE POLICY "Driver reads routes on assigned orders"
  ON asiakkuus_routes FOR SELECT
  USING (
    get_my_role() IN ('driver', 'subcontractor')
    AND id IN (SELECT asiakkuus_route_id FROM orders WHERE driver_id = auth.uid())
  );

CREATE POLICY "Admin and dispatcher manage route prices"
  ON asiakkuus_route_prices FOR ALL
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Customer reads own route prices"
  ON asiakkuus_route_prices FOR SELECT
  USING (
    get_my_role() = 'customer'
    AND asiakkuus_route_id IN (
      SELECT id FROM asiakkuus_routes WHERE asiakkuus_id = get_my_asiakkuus_id()
    )
  );
