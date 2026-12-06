-- Example Logistics Logistics Management — Initial Schema
--
-- Single consolidated migration. Run once in a fresh Supabase project.
-- Ordering: enums → shared helpers → tables (dependency order) → indexes →
-- SECURITY DEFINER helpers → auth trigger → RLS enable → RLS policies.

-- ============================================================
-- ENUMS
-- ============================================================

CREATE TYPE user_role AS ENUM ('admin', 'dispatcher', 'customer', 'driver', 'subcontractor');
CREATE TYPE order_status AS ENUM ('tilattu', 'kuski_maaritetty', 'lastattu', 'purettu', 'kirjattu');
CREATE TYPE kirjaus_tyyppi AS ENUM ('tonni', 'kuutio', 'keikka');

-- ============================================================
-- Shared trigger fn: bump updated_at on UPDATE
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- ASIAKKUUDET (client companies)
-- Billing entity — orders and customer users link here.
-- Fennoa sync columns track the matching Fennoa customer record.
-- ============================================================

CREATE TABLE asiakkuudet (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT NOT NULL,
  y_tunnus            TEXT,
  address             TEXT,
  contact_email       TEXT,
  contact_phone       TEXT,
  notes               TEXT,
  active              BOOLEAN NOT NULL DEFAULT true,
  km_rate             NUMERIC(10,2),
  pricing_notes       TEXT,
  fennoa_customer_id  INTEGER,
  fennoa_customer_no  TEXT,
  fennoa_synced_at    TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER asiakkuudet_updated_at
  BEFORE UPDATE ON asiakkuudet
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- PROFILES (extends auth.users)
-- customer_requires_asiakkuus: billing target must be known for orders.
-- ============================================================

CREATE TABLE profiles (
  id                    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email                 TEXT NOT NULL,
  full_name             TEXT NOT NULL,
  role                  user_role NOT NULL DEFAULT 'customer',
  phone                 TEXT,
  active                BOOLEAN NOT NULL DEFAULT true,
  asiakkuus_id          UUID REFERENCES asiakkuudet(id),
  mfa_required          BOOLEAN NOT NULL DEFAULT false,
  must_change_password  BOOLEAN NOT NULL DEFAULT false,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT customer_requires_asiakkuus
    CHECK (role <> 'customer' OR asiakkuus_id IS NOT NULL)
);

CREATE INDEX idx_profiles_asiakkuus ON profiles(asiakkuus_id);

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- ORDERS
-- ============================================================

CREATE TABLE orders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       UUID NOT NULL REFERENCES profiles(id),
  driver_id         UUID REFERENCES profiles(id),
  assigned_by       UUID REFERENCES profiles(id),
  asiakkuus_id      UUID REFERENCES asiakkuudet(id),
  pickup_address    TEXT NOT NULL,
  delivery_address  TEXT NOT NULL,
  cargo_description TEXT NOT NULL,
  requested_date    DATE NOT NULL,
  notes             TEXT,
  status            order_status NOT NULL DEFAULT 'tilattu',
  archived          BOOLEAN NOT NULL DEFAULT false,
  deleted_at        TIMESTAMPTZ,
  deleted_by        UUID REFERENCES profiles(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_driver ON orders(driver_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_requested_date ON orders(requested_date);
CREATE INDEX idx_orders_asiakkuus ON orders(asiakkuus_id);
CREATE INDEX idx_orders_archived ON orders(archived) WHERE archived = false;
CREATE INDEX idx_orders_deleted_at ON orders(deleted_at) WHERE deleted_at IS NULL;

CREATE TRIGGER orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- KIRJAUKSET (driver logging entries → Fennoa invoices)
-- ============================================================

CREATE TABLE kirjaukset (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          UUID NOT NULL REFERENCES orders(id),
  driver_id         UUID NOT NULL REFERENCES profiles(id),
  koodi             TEXT NOT NULL,
  tyyppi            kirjaus_tyyppi NOT NULL,
  paivamaara        DATE NOT NULL,
  unit_price        NUMERIC(10,2),
  total_price       NUMERIC(10,2),
  approved          BOOLEAN NOT NULL DEFAULT false,
  fennoa_invoice_id INTEGER,
  fennoa_invoice_no TEXT,
  fennoa_status     TEXT,
  fennoa_synced_at  TIMESTAMPTZ,
  fennoa_error      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_kirjaukset_order ON kirjaukset(order_id);
CREATE INDEX idx_kirjaukset_driver ON kirjaukset(driver_id);
CREATE INDEX idx_kirjaukset_approved ON kirjaukset(approved);

-- ============================================================
-- PRICE TABLE
-- ============================================================

CREATE TABLE price_table (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_name  TEXT NOT NULL,
  tyyppi      kirjaus_tyyppi NOT NULL,
  unit_price  NUMERIC(10,2) NOT NULL,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER price_table_updated_at
  BEFORE UPDATE ON price_table
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- FENNOA CONFIG (single-row admin settings)
-- ============================================================

CREATE TABLE fennoa_config (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vat_percent       NUMERIC(5,2) NOT NULL DEFAULT 25.5,
  payment_term_days INTEGER NOT NULL DEFAULT 14,
  auto_approve      BOOLEAN NOT NULL DEFAULT false,
  auto_send         BOOLEAN NOT NULL DEFAULT false,
  account_code      TEXT,
  invoice_series_id INTEGER,
  default_unit      TEXT NOT NULL DEFAULT 'kpl',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO fennoa_config (vat_percent, payment_term_days) VALUES (25.5, 14);

CREATE TRIGGER fennoa_config_updated_at
  BEFORE UPDATE ON fennoa_config
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- TYOAIKAKIRJAUKSET (driver work time)
-- ============================================================

CREATE TABLE tyoaikakirjaukset (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id         UUID NOT NULL REFERENCES profiles(id),
  paivamaara        DATE NOT NULL,
  start_time        TIME NOT NULL,
  end_time          TIME NOT NULL,
  break_minutes     INTEGER NOT NULL DEFAULT 0,
  total_km          NUMERIC(10,1),
  notes             TEXT,
  approved          BOOLEAN NOT NULL DEFAULT false,
  approved_by       UUID REFERENCES profiles(id),
  approved_at       TIMESTAMPTZ,
  fennoa_synced_at  TIMESTAMPTZ,
  fennoa_error      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tyoaikakirjaukset_driver_id ON tyoaikakirjaukset(driver_id);
CREATE INDEX idx_tyoaikakirjaukset_paivamaara ON tyoaikakirjaukset(paivamaara);

CREATE TRIGGER update_tyoaikakirjaukset_updated_at
  BEFORE UPDATE ON tyoaikakirjaukset
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- NOTIFICATION CONFIG (single-row admin settings)
-- ============================================================

CREATE TABLE notification_config (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_enabled     BOOLEAN NOT NULL DEFAULT true,
  sms_enabled       BOOLEAN NOT NULL DEFAULT false,
  sms_provider      TEXT NOT NULL DEFAULT 'twilio',
  sms_sender        TEXT NOT NULL DEFAULT 'Example Logistics',
  notify_on_assign  BOOLEAN NOT NULL DEFAULT true,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO notification_config (email_enabled, sms_enabled) VALUES (true, false);

-- ============================================================
-- AUDIT LOG
-- ============================================================

CREATE TABLE audit_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id     UUID REFERENCES profiles(id),
  action       TEXT NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    TEXT,
  metadata     JSONB DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_created_at ON audit_log(created_at DESC);
CREATE INDEX idx_audit_log_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_audit_log_actor ON audit_log(actor_id);

-- ============================================================
-- SECURITY DEFINER HELPERS
-- ============================================================

CREATE OR REPLACE FUNCTION get_my_role()
RETURNS user_role AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION get_my_asiakkuus_id()
RETURNS UUID AS $$
  SELECT asiakkuus_id FROM profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Self-service clear of must_change_password.
-- profiles UPDATE is admin-only via RLS; this RPC is the narrow escape hatch
-- that lets a user clear their own flag without broadening the policy.
CREATE OR REPLACE FUNCTION clear_my_must_change_password()
RETURNS VOID AS $$
BEGIN
  UPDATE profiles
  SET must_change_password = false
  WHERE id = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION clear_my_must_change_password() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION clear_my_must_change_password() TO authenticated;

-- ============================================================
-- AUTH TRIGGER: create profile on new auth.users
-- Reads the full metadata payload that admin-create-user ships.
-- ============================================================

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    role,
    phone,
    asiakkuus_id,
    mfa_required,
    must_change_password
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.email),
    COALESCE((NEW.raw_user_meta_data ->> 'role')::user_role, 'customer'),
    NULLIF(NEW.raw_user_meta_data ->> 'phone', ''),
    NULLIF(NEW.raw_user_meta_data ->> 'asiakkuus_id', '')::uuid,
    COALESCE((NEW.raw_user_meta_data ->> 'mfa_required')::boolean, false),
    COALESCE((NEW.raw_user_meta_data ->> 'must_change_password')::boolean, false)
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION handle_new_user();

-- ============================================================
-- ROW LEVEL SECURITY — enable on all tables
-- ============================================================

ALTER TABLE asiakkuudet ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE kirjaukset ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_table ENABLE ROW LEVEL SECURITY;
ALTER TABLE fennoa_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE tyoaikakirjaukset ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────
-- PROFILES
-- ────────────────────────────────────────────

CREATE POLICY "Users can read own profile"
  ON profiles FOR SELECT
  USING (id = auth.uid());

CREATE POLICY "Admin and dispatcher read all profiles"
  ON profiles FOR SELECT
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Admin can update profiles"
  ON profiles FOR UPDATE
  USING (get_my_role() = 'admin');

CREATE POLICY "Admin can insert profiles"
  ON profiles FOR INSERT
  WITH CHECK (get_my_role() = 'admin' OR id = auth.uid());

-- ────────────────────────────────────────────
-- ASIAKKUUDET
-- ────────────────────────────────────────────

CREATE POLICY "Admin and dispatcher read all asiakkuudet"
  ON asiakkuudet FOR SELECT
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Customer reads own asiakkuus"
  ON asiakkuudet FOR SELECT
  USING (id IN (SELECT asiakkuus_id FROM profiles WHERE id = auth.uid()));

CREATE POLICY "Admin manages asiakkuudet"
  ON asiakkuudet FOR ALL
  USING (get_my_role() = 'admin');

-- ────────────────────────────────────────────
-- ORDERS
-- Customer access is company-wide: everyone under the same asiakkuus shares
-- the pipeline (they co-own the billing entity).
-- ────────────────────────────────────────────

CREATE POLICY "Admin and dispatcher read all orders"
  ON orders FOR SELECT
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Customer reads company orders"
  ON orders FOR SELECT
  USING (
    customer_id = auth.uid()
    OR (
      asiakkuus_id IS NOT NULL
      AND asiakkuus_id = get_my_asiakkuus_id()
    )
  );

CREATE POLICY "Driver reads assigned orders"
  ON orders FOR SELECT
  USING (driver_id = auth.uid());

CREATE POLICY "Customer creates own orders"
  ON orders FOR INSERT
  WITH CHECK (customer_id = auth.uid() AND get_my_role() = 'customer');

CREATE POLICY "Customer edits company pending orders"
  ON orders FOR UPDATE
  USING (
    status = 'tilattu'
    AND (
      customer_id = auth.uid()
      OR (
        asiakkuus_id IS NOT NULL
        AND asiakkuus_id = get_my_asiakkuus_id()
      )
    )
  )
  WITH CHECK (
    customer_id = auth.uid()
    OR (
      asiakkuus_id IS NOT NULL
      AND asiakkuus_id = get_my_asiakkuus_id()
    )
  );

CREATE POLICY "Admin and dispatcher update orders"
  ON orders FOR UPDATE
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Driver updates assigned orders"
  ON orders FOR UPDATE
  USING (driver_id = auth.uid() AND get_my_role() IN ('driver', 'subcontractor'));

-- ────────────────────────────────────────────
-- KIRJAUKSET
-- ────────────────────────────────────────────

CREATE POLICY "Admin and dispatcher read all kirjaukset"
  ON kirjaukset FOR SELECT
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Driver reads own kirjaukset"
  ON kirjaukset FOR SELECT
  USING (driver_id = auth.uid());

CREATE POLICY "Driver creates kirjaukset"
  ON kirjaukset FOR INSERT
  WITH CHECK (driver_id = auth.uid() AND get_my_role() IN ('driver', 'subcontractor'));

CREATE POLICY "Admin updates kirjaukset"
  ON kirjaukset FOR UPDATE
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Driver updates own unapproved kirjaukset"
  ON kirjaukset FOR UPDATE
  USING (driver_id = auth.uid() AND approved = false);

-- ────────────────────────────────────────────
-- PRICE TABLE
-- ────────────────────────────────────────────

CREATE POLICY "Everyone reads price table"
  ON price_table FOR SELECT
  USING (true);

CREATE POLICY "Admin manages price table"
  ON price_table FOR ALL
  USING (get_my_role() = 'admin');

-- ────────────────────────────────────────────
-- FENNOA CONFIG
-- ────────────────────────────────────────────

CREATE POLICY "Admin reads fennoa config"
  ON fennoa_config FOR SELECT
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Admin manages fennoa config"
  ON fennoa_config FOR ALL
  USING (get_my_role() = 'admin');

-- ────────────────────────────────────────────
-- TYOAIKAKIRJAUKSET
-- ────────────────────────────────────────────

CREATE POLICY "Drivers read own tyoaikakirjaukset"
  ON tyoaikakirjaukset FOR SELECT
  USING (
    driver_id = auth.uid()
    OR get_my_role() IN ('admin', 'dispatcher')
  );

CREATE POLICY "Drivers insert own tyoaikakirjaukset"
  ON tyoaikakirjaukset FOR INSERT
  WITH CHECK (driver_id = auth.uid());

CREATE POLICY "Admin update tyoaikakirjaukset"
  ON tyoaikakirjaukset FOR UPDATE
  USING (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Drivers update own unapproved tyoaikakirjaukset"
  ON tyoaikakirjaukset FOR UPDATE
  USING (driver_id = auth.uid() AND approved = false);

CREATE POLICY "Admin delete tyoaikakirjaukset"
  ON tyoaikakirjaukset FOR DELETE
  USING (get_my_role() = 'admin');

-- ────────────────────────────────────────────
-- NOTIFICATION CONFIG
-- ────────────────────────────────────────────

CREATE POLICY "Admin reads notification config"
  ON notification_config FOR SELECT
  TO authenticated
  USING (get_my_role() = 'admin');

CREATE POLICY "Admin updates notification config"
  ON notification_config FOR UPDATE
  TO authenticated
  USING (get_my_role() = 'admin');

CREATE POLICY "Service role reads notification config"
  ON notification_config FOR SELECT
  TO service_role
  USING (true);

-- ────────────────────────────────────────────
-- AUDIT LOG
-- ────────────────────────────────────────────

CREATE POLICY "Admin reads audit_log"
  ON audit_log FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "Authenticated users insert audit_log"
  ON audit_log FOR INSERT
  WITH CHECK (actor_id = auth.uid());
