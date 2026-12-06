-- Allow admin/dispatcher to create orders, kirjaukset, and tyoaikakirjaukset
-- on behalf of customers/drivers. The original schema only granted INSERT
-- to the originating role (customer for orders, driver for kirjaukset and
-- tyoaikakirjaukset), which made the admin "Uusi tilaus" / "Uusi kirjaus" /
-- "Uusi työaikakirjaus" forms silently fail at the RLS layer.

CREATE POLICY "Admin and dispatcher create orders"
  ON orders FOR INSERT
  WITH CHECK (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Admin and dispatcher create kirjaukset"
  ON kirjaukset FOR INSERT
  WITH CHECK (get_my_role() IN ('admin', 'dispatcher'));

CREATE POLICY "Admin and dispatcher create tyoaikakirjaukset"
  ON tyoaikakirjaukset FOR INSERT
  WITH CHECK (get_my_role() IN ('admin', 'dispatcher'));
