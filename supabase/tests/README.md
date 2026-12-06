# Database tests (pgTAP)

RLS policy tests for the Example Logistics schema. Run them against a local Supabase
instance (not production):

```sh
supabase start
supabase db reset        # applies every migrations/00X_*.sql in order
supabase test db         # runs every *.test.sql in this directory
```

Each test boots inside a transaction that is rolled back at the end, so it is
safe to run repeatedly. The helpers `auth.login_as_admin()` / `login_as(role,
asiakkuus_id)` below swap the current role via `SET LOCAL role` +
`request.jwt.claims` so the `get_my_role()` / `get_my_asiakkuus_id()` helpers
return the intended identity without touching `auth.users` rows.

**Scope**
- `rls_orders.test.sql` — cross-asiakkuus isolation, customer status guard,
  driver read isolation.
- `rls_audit_log.test.sql` — actor_id cannot be forged; non-admin cannot read.
- `rls_trucks.test.sql` — drivers read non-retired trucks; admin manages;
  dispatcher reads only.
- `rls_customer_route_pricing.test.sql` — routes and route prices: admin and
  dispatcher write, customer reads own active routes, driver reads routes on
  own orders.
- `trucks_odometer.test.sql` — odometer CHECK and the `update_truck_odometer`
  trigger.
- `rls_orders_role_writes.test.sql` — per role, every orders write the app
  makes still succeeds and anything else a customer or driver tries is
  refused (migration 009).
- `orders_assignment_status.test.sql` — the `tilattu` ↔ `kuski_maaritetty`
  step follows `driver_id` whatever status a stale writer sends (migration 008).

Add new tests as new RLS policies land. Keep them small (one policy per test
file) — pgTAP is easier to diagnose when failures are scoped.
