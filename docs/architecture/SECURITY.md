# Security

> **Cross-references:** [System](./SYSTEM.md) · [Edge Functions](./EDGE_FUNCTIONS.md) · [Flows](./FLOWS.md)

## Two-layer model

Every privileged action passes through two checks:

1. **RLS in PostgreSQL** — row-level policies decide what the caller can read/write.
2. **Edge Function role guard** — for actions needing server credentials (Fennoa, notifications, admin user creation), `supabase/functions/_shared/auth.ts` re-verifies the JWT and reads the caller's role from `profiles`.

UI gating (`ProtectedRoute`, `TabShell`) is **cosmetic** — security lives in layers 1 and 2.

## Auth flow

The auth context (`src/lib/auth-context.tsx`) tracks two gates:

```
mfaState:      'none' | 'enroll' | 'verify'
passwordState: 'ok'   | 'must_change'
```

Gate order in `src/App.tsx`:

```
LoginPage → [MFA verify if factor exists]
          → [Password change if pending]
          → [MFA enroll if required and no factor]
          → App
```

**MFA verify is checked first** — prevents a recovery session from skipping a previously-enrolled second factor.

If you add a third gate: place it after MFA verify, before app access. Document the new ordering. Do **not** auto-clear `passwordState='must_change'` on `TOKEN_REFRESHED`; only `refreshPasswordState()` or sign-out should clear it.

The `onAuthStateChange` callback must stay synchronous. supabase-js awaits it while holding its auth lock (in `initialize()` for a stored session, in `updateUser()` and in `mfa.verify()`), so awaiting any Supabase call inside it deadlocks: startup hangs on the loading screen, and password change and MFA verify never return. The auth context queues the profile and MFA reload and runs it after the callback returns, in event order. `refreshPasswordState()` joins the same queue, so it lands after the `USER_UPDATED` reload that a password change triggers.

After any auth change, manually verify:
1. Login without MFA → app.
2. Login with MFA enrolled → MFA verify → app.
3. Login with `must_change_password=true` → MFA verify (if applicable) → password change → app.
4. Click password-recovery email → MFA verify (if applicable) → password change → app.

## MFA (TOTP)

- `mfa_required` per user lives on `profiles`. Default: required for `admin` and `customer`, optional for `driver`/`subcontractor`.
- Enrollment via Supabase MFA API: `MfaEnrollPage` shows a QR code; `MfaVerifyPage` accepts a 6-digit code.
- AAL levels: `aal1` = password only; `aal2` = password + TOTP verified.
- State machine: `checkMfaState()` in `src/lib/auth-context.tsx`.

## Password lifecycle

- **Minimum length: 12 characters.** Enforced in `LoginPage`, `ChangePasswordPage`, `KayttajatPage` (admin create), `TabShell` in-app change, and server-side in `admin-create-user`. If you add a third place that sets a password, enforce 12 again.
- **`must_change_password` flag** forces a change on first login (admin sets temp password).
- **Self-service reset:** `LoginPage` → "Unohditko salasanasi?" → `supabase.auth.resetPasswordForEmail()`. Email link fires `PASSWORD_RECOVERY`; the auth context flips `passwordState='must_change'` and keeps it sticky until the user picks a new password.
- **Admin-triggered reset:** `KayttajatPage` key icon calls the same function for the target user.

## Admin user creation

Goes through `admin-create-user` Edge Function — **never** `supabase.auth.signUp`. Why: signUp replaces the admin's own session with the new user's. The Edge Function uses the service-role key, preserves the admin session, validates the caller is admin, and writes metadata that the `handle_new_user` trigger uses to populate `profiles` atomically.

## RLS helpers (SECURITY DEFINER)

Three helpers run with elevated privileges, pinned to `search_path = public, pg_temp` (migration `002_harden_security_definer_search_path.sql`):

| Helper | Returns | Used by |
|---|---|---|
| `get_my_role()` | `user_role` of the caller | All role-gated policies |
| `get_my_asiakkuus_id()` | `asiakkuudet.id` of the caller (or null) | Customer-scoped policies on `orders` |
| `handle_new_user()` | trigger; copies metadata into `profiles` | `auth.users` insert trigger |

**Do not change these without re-pinning `search_path`.** Without the pin, a caller who can create temp objects can shadow `profiles` or the `user_role` enum and hijack the admin role check (CVE-2018-1058 class).

## Policy patterns

Migration 001 covers full CRUD per table; 003 widens INSERT for admin/dispatcher on orders, kirjaukset, tyoaikakirjaukset.

| Table | Notable rule |
|---|---|
| `profiles` | Self-read; admin reads/writes all; non-admins cannot change `role` |
| `orders` | Customer reads/writes own + same-asiakkuus while `status='tilattu'`; soft-delete same; admin/dispatcher unrestricted. Guard trigger `orders_guard_role_writes` (migration 009) limits the columns: a customer creates only unassigned `tilattu` orders on own asiakkuus and own routes, and edits only route, cargo, date, notes and the delete marks; a driver/subcontractor changes only `status`, along kuski_maaritetty → lastattu → purettu → kirjattu and the two undo steps |
| `kirjaukset` | Driver reads/writes own; admin/dispatcher all |
| `tyoaikakirjaukset` | Driver reads/writes own; admin/dispatcher all |
| `trucks` | Admin + dispatcher SELECT all; driver SELECT where `status <> 'poistettu'`; admin FOR ALL (migration 005) |
| `asiakkuus_routes` | Admin + dispatcher FOR ALL; customer SELECT own asiakkuus's `active` routes; driver/subcontractor SELECT only routes referenced by their own orders (migration 007) |
| `asiakkuus_route_prices` | Admin + dispatcher FOR ALL; customer SELECT prices on own asiakkuus's routes; driver/subcontractor no access (migration 007) |
| `audit_log` | Admin reads all; any authenticated user inserts (own actor_id only) |

## CORS allowlist

Browser-callable Edge Functions resolve `Access-Control-Allow-Origin` from the `ALLOWED_ORIGINS` Supabase secret:

```
ALLOWED_ORIGINS=https://app.example.com,https://staging.example.com
```

Comma-separated. Defaults to `http://localhost:5173, http://127.0.0.1:5173` when unset (dev only). Production must set the secret. See `supabase/functions/_shared/auth.ts`.

## Server credentials posture

- **Frontend** holds only the anon key + per-session JWT. RLS prevents cross-tenant reads.
- **Edge Functions** verify the request JWT, then create a service-role client to perform the authorized server-side action.
- **Service role key never reaches the browser.** No exception.
- Fennoa, Twilio, Resend keys are Supabase secrets — never frontend env.

## RLS testing

`supabase/tests/` holds pgTAP tests. Run with `supabase test db`. Add a test when:
- a new role lands,
- a new policy is added,
- a bug is found in a policy (regression).

UI testing is not enough — RLS is what stops bypasses.

## Audit log

Append-only trace of who did what. Admin-only `/loki` page. The point is **detect**, not prevent — RLS prevents unauthorized actions; the log records authorized ones for incident review.

### Schema

```sql
audit_log (
  id           uuid PK,
  actor_id     uuid → profiles.id  (nullable for system),
  action       text,
  entity_type  text,
  entity_id    uuid (nullable),
  metadata     jsonb default '{}',
  created_at   timestamptz default now()
)
```

RLS: SELECT admin only; INSERT any authenticated (own `actor_id`); UPDATE/DELETE none.

### How to log

```ts
await logAction('status_change', 'order', orderId, { from: 'tilattu', to: 'kuski_maaritetty' })
```

Properties:
- **Fire-and-forget.** Never throws; failures only `console.error`.
- **Resolves actor server-side** via `auth.getUser()`. Anonymous → no-op.
- **Edge Functions** write directly via service-role client, passing the verified JWT user as `actor_id`.

### Action vocabulary

Stable. The `/loki` filter and any future compliance export key off these strings.

| Action | Entity types | Notes |
|---|---|---|
| `create` | order, kirjaus, tyoaika, user, asiakkuus, truck | Initial insert |
| `update` | any | Generic field update |
| `archive` / `unarchive` | order | Toggling `archived` |
| `delete` / `restore` | order | Soft delete + restore |
| `assign_driver` | order | Driver assigned or changed |
| `assign_truck` / `change_truck` / `clear_truck` | order | Planned truck set, swapped, or cleared on the order; metadata `{ truck_id \| from_truck_id \| to_truck_id, warned_conflict_with: [order_id, …] }` (see [Flows § Flow 2](./FLOWS.md#2-dispatcher-assigns-or-changes-driver)) |
| `status_change` | order, truck | Status enum transition; metadata `{ from, to }`. On `truck`: lifecycle (`kaytossa`/`huollossa`/`poistettu`) |
| `approve` / `unapprove` | kirjaus, tyoaika | Admin approval toggle |
| `create_invoice` / `approve_invoice` | fennoa | metadata holds `fennoa_invoice_id` |
| `sync_customer` | fennoa | Asiakkuus → Fennoa customer sync |

When you add a verb: update this table, update the `/loki` filter UI if the entity type isn't already listed, and prefer an existing verb if it fits.

### Entity types

```ts
type EntityType = 'order' | 'kirjaus' | 'tyoaika' | 'user' | 'asiakkuus' | 'fennoa' | 'config' | 'truck'
```

Adding one widens the union in `src/lib/audit.ts` and the `/loki` page filter.

### What to log generously

- Status transitions and approvals.
- Anything with billing impact (Fennoa).
- Anything affecting another user (assign, role change, password reset trigger).
- Anything reversible (delete, restore, archive, unarchive).

### What not to log

- **Reads.** Out of scope; would fill the table with noise.
- **Secrets.** `metadata` is admin-readable — treat it as semi-public.
- **PII not relevant to the action.** Log the entity ID, not the cargo description.

### Retention

No automated retention yet. At Example Logistics's volume, monotonic growth is acceptable. If retention becomes a need: scheduled function archives rows older than N days to a cold table, or logical replication out + truncate. Do **not** add a DELETE policy on `audit_log`.
