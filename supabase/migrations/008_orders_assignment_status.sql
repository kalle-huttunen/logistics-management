-- The tilattu <-> kuski_maaritetty step is decided here, from the row being
-- written, instead of in the browser from the page's possibly stale copy.
--
-- Rule (docs/architecture/SYSTEM.md § Order lifecycle):
--   * An order with a driver is never 'tilattu': a write that leaves
--     driver_id set and status 'tilattu' stores 'kuski_maaritetty'. Later
--     statuses are progress and are kept; the truck does not take part.
--   * Clearing the driver of a 'kuski_maaritetty' order returns it to
--     'tilattu'. Clearing it later in the lifecycle keeps the status.
--
-- A BEFORE ROW trigger sees the row as it is when the write takes its row
-- lock, so concurrent writers that each read an old version still end in
-- the right status: whichever UPDATE runs last re-evaluates the rule
-- against the other's committed values. Browsers built before this
-- migration send their own status guess; the trigger corrects it.

CREATE OR REPLACE FUNCTION sync_order_assignment_status()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.driver_id IS NOT NULL AND NEW.status = 'tilattu' THEN
    NEW.status := 'kuski_maaritetty';
  ELSIF TG_OP = 'UPDATE'
    AND OLD.driver_id IS NOT NULL
    AND NEW.driver_id IS NULL
    AND NEW.status = 'kuski_maaritetty' THEN
    NEW.status := 'tilattu';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

CREATE TRIGGER orders_sync_assignment_status
  BEFORE INSERT OR UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION sync_order_assignment_status();

-- One-time repair: orders a stale write already left with a driver in
-- 'tilattu' (including those the Kanban card held back while it waited for a
-- truck). The trigger above would correct each on its next write anyway;
-- this moves them to the right column now.
UPDATE orders
   SET status = 'kuski_maaritetty'
 WHERE status = 'tilattu'
   AND driver_id IS NOT NULL;
