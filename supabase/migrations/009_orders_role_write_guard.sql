-- Limit what customers and drivers may write on `orders` to what their own
-- flows in the app write.
--
-- The UPDATE policies from 001 only choose rows: a customer may update any
-- column of a same-asiakkuus 'tilattu' order (its status, driver_id,
-- truck_id, archived, customer_id ...), a driver any column of an order
-- assigned to them, and the customer INSERT policy does not check status,
-- assignment or asiakkuus at all. Since 008 a customer who sets driver_id
-- also moves the order to 'kuski_maaritetty'.
--
-- Mechanism: a BEFORE INSERT OR UPDATE guard trigger, like the existing
-- per-row rules on this table (orders_set_code, 008's
-- orders_sync_assignment_status). A policy WITH CHECK sees only the new row,
-- so it cannot say "this column did not change" or "this status follows
-- that one"; column privileges cannot depend on the caller's app role or on
-- the status. The trigger compares OLD and NEW and raises 42501
-- (insufficient_privilege), which PostgREST returns as 403. The policies stay
-- as they are and still decide which rows each role reaches.
--
-- Allowed writes, from every orders insert/update in src/ (Edge Functions
-- only read orders):
--   admin, dispatcher: unchanged, no limits (Hallintapaneeli, Kalenteri,
--     Arkisto, Kirjaukset; old builds also send a status with assignments).
--   customer INSERT (CustomerOrderView): status 'tilattu', no driver, truck,
--     assigned_by, archive or delete marks, own asiakkuus, a route of that
--     asiakkuus the customer can see.
--   customer UPDATE, only while the order is and stays 'tilattu':
--     asiakkuus_route_id, cargo_description, requested_date, notes (edit
--     form) and deleted_at, deleted_by (soft delete with deleted_by = self,
--     and restore).
--   driver / subcontractor UPDATE: status only, along the driver flow:
--     kuski_maaritetty -> lastattu -> purettu -> kirjattu (DriverOrderView,
--     createKirjaus) and the undo steps lastattu -> kuski_maaritetty,
--     purettu -> lastattu.
-- Columns not listed for a role (including ones added later) are frozen for
-- it. updated_at is set by orders_updated_at and is ignored here.
--
-- BEFORE triggers run in name order, so this guard sees the row as the
-- writer sent it, before 008's trigger adjusts the status.
--
-- SECURITY INVOKER on purpose: the route check must see asiakkuus_routes
-- through the customer's own RLS (own asiakkuus, active routes).

CREATE OR REPLACE FUNCTION guard_order_role_writes()
RETURNS TRIGGER AS $$
DECLARE
  my_role user_role := get_my_role();
  customer_columns CONSTANT text[] := ARRAY[
    'asiakkuus_route_id', 'cargo_description', 'requested_date', 'notes',
    'deleted_at', 'deleted_by', 'updated_at'
  ];
  driver_columns CONSTANT text[] := ARRAY['status', 'updated_at'];
BEGIN
  -- No profile (service role, migrations) or staff: not limited here.
  IF my_role IS NULL OR my_role IN ('admin', 'dispatcher') THEN
    RETURN NEW;
  END IF;

  IF my_role = 'customer' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.status <> 'tilattu'
         OR NEW.driver_id IS NOT NULL
         OR NEW.truck_id IS NOT NULL
         OR NEW.assigned_by IS NOT NULL
         OR NEW.archived
         OR NEW.deleted_at IS NOT NULL
         OR NEW.deleted_by IS NOT NULL
         OR NEW.asiakkuus_id IS DISTINCT FROM get_my_asiakkuus_id() THEN
        RAISE EXCEPTION 'customer may only create an unassigned tilattu order for their own asiakkuus'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      IF OLD.status <> 'tilattu' OR NEW.status <> 'tilattu' THEN
        RAISE EXCEPTION 'customer may only edit an order while it is tilattu'
          USING ERRCODE = '42501';
      END IF;
      IF (to_jsonb(NEW) - customer_columns) IS DISTINCT FROM (to_jsonb(OLD) - customer_columns) THEN
        RAISE EXCEPTION 'customer may only change route, cargo, date, notes and the delete marks'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.deleted_by IS NOT NULL
         AND NEW.deleted_by IS DISTINCT FROM OLD.deleted_by
         AND NEW.deleted_by <> auth.uid() THEN
        RAISE EXCEPTION 'customer may only mark a deletion as their own'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF (TG_OP = 'INSERT' OR NEW.asiakkuus_route_id IS DISTINCT FROM OLD.asiakkuus_route_id)
       AND NOT EXISTS (
         SELECT 1 FROM asiakkuus_routes r
          WHERE r.id = NEW.asiakkuus_route_id
            AND r.asiakkuus_id = NEW.asiakkuus_id
       ) THEN
      RAISE EXCEPTION 'customer may only use a route of their own asiakkuus'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF my_role IN ('driver', 'subcontractor') AND TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - driver_columns) IS DISTINCT FROM (to_jsonb(OLD) - driver_columns) THEN
      RAISE EXCEPTION 'driver may only change the status of an order'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status
       AND (OLD.status, NEW.status) NOT IN (
         ('kuski_maaritetty'::order_status, 'lastattu'::order_status),
         ('lastattu', 'purettu'),
         ('purettu', 'kirjattu'),
         ('lastattu', 'kuski_maaritetty'),
         ('purettu', 'lastattu')
       ) THEN
      RAISE EXCEPTION 'driver may not move an order from % to %', OLD.status, NEW.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Driver inserts have no policy and are refused by RLS.
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

CREATE TRIGGER orders_guard_role_writes
  BEFORE INSERT OR UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION guard_order_role_writes();
