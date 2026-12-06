# Edge Functions

> **Cross-references:** [System](./SYSTEM.md) · [Security](./SECURITY.md) · [Integrations](./INTEGRATIONS.md)

Edge Functions live in `supabase/functions/` and run on Deno. They handle every action that needs server credentials or a server-side role check.

## Inventory

| Function | Caller role | Input | Output | Notes |
|---|---|---|---|---|
| `admin-create-user` | admin | `{ email, full_name, role, phone?, asiakkuus_id?, mfa_required, must_change_password, password }` | `{ user_id }` | Service-role create; preserves admin's session |
| `notify-order` | any authenticated | `{ order_id }` | `{ ok }` | Resolves admin + dispatcher recipients server-side |
| `notify-driver-assigned` | admin, dispatcher | `{ order_id, driver_id, type? }` | `{ ok }` | `type: 'assigned' \| 'unassigned'`. Resolves the planned truck server-side via `truck:trucks(rekisterinumero, merkki)` and renders an optional `Auto:` line in the email + SMS templates when the order has one. Request body shape unchanged. |
| `notify-welcome` | admin | `{ user_id, password, login_url }` | `{ ok }` | Reads recipient from `profiles`; `login_url` must be an absolute http(s) URL (400 otherwise) |
| `fennoa-sync-customer` | admin | `{ asiakkuus_id }` | `{ fennoa_customer_id, fennoa_customer_no }` | Idempotent |
| `fennoa-create-invoice` | admin | `{ kirjaus_id }` | `{ fennoa_invoice_id, fennoa_invoice_no, fennoa_status }` | No-op if invoice exists |
| `fennoa-approve-invoice` | admin | `{ kirjaus_id, send? }` | `{ fennoa_status }` | `send=true` chains approve → send |

## Shared helpers

| Helper | Purpose |
|---|---|
| `_shared/auth.ts` | JWT + role guard (`requireAdmin`, `requireRole`, `requireAuthenticated`); CORS allowlist; JSON helpers |
| `_shared/errors.ts` | `serveWithErrors(fn, handler)` — structured error log + optional Sentry POST |
| `_shared/fennoa.ts` | Fennoa request signing, base URL, error mapping |
| `_shared/html.ts` | `escapeHtml` / `escapeHtmlMultiline` for every value interpolated into email HTML; `isHttpUrl` gate for any URL placed in an `href` |

A new function almost always wants both `requireRole(...)` and `serveWithErrors(...)`.

## Standard shape

```ts
import { handlePreflight, requireRole, jsonError, jsonOk, parseJsonBody, corsHeaders } from '../_shared/auth.ts'
import { serveWithErrors } from '../_shared/errors.ts'

interface MyBody { thing_id: string }

serveWithErrors('my-function', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  const auth = await requireRole(req, ['admin', 'dispatcher'])
  if (!auth.ok) return jsonError(auth.status, auth.error, headers)

  const body = await parseJsonBody<MyBody>(req, headers)
  if (body instanceof Response) return body

  // … service-role client to do the privileged work …
  return jsonOk({ ok: true }, headers)
})
```

## Discipline

- **Pick the narrowest auth helper.** `requireAdmin` > `requireRole(req, [...])` > `requireAuthenticated`.
- **Never accept email or phone in the body** for notifications — IDs only, resolve from `profiles`.
- **Always wrap with `serveWithErrors`.** No exceptions.
- **Use a service-role client only** for the operations that need to bypass RLS. Read paths that respect RLS use the caller's JWT.
- **JSR imports** for Supabase (`jsr:@supabase/supabase-js@2`), not `npm:`.
- **Never deploy with `--no-verify-jwt`.** Keep both layers (platform + role check) on.
- **Escape every value interpolated into email HTML** with `_shared/html.ts`, including values that look trusted (names, dates, plates). Order fields are typed by customer accounts and the emails reach admins, dispatchers and drivers. URLs in an `href` must also pass `isHttpUrl`. Build the HTML in a pure `<fn>/email.ts` so it can be unit-tested: importing `index.ts` starts `Deno.serve`.

## Errors

- `serveWithErrors` is the only error path. Don't catch and swallow.
- Return `jsonError(status, message, headers)` for expected 4xx — Sentry won't see these.
- Throw / let exceptions propagate for 5xx — `serveWithErrors` logs structured JSON and POSTs to Sentry if configured.

## Deployment

```
supabase functions deploy <name>
```

Required Supabase secrets per function are listed in the relevant Integrations section.

## Testing

- Frontend wrappers (`src/lib/notifications.ts`, `src/lib/fennoa.ts`) have unit tests in `src/lib/__tests__/`. Mock `fetch`; verify payload shape.
- Pure Edge code has Deno unit tests next to it (`*_test.ts`, not `*.test.ts`, which Vitest would pick up): `_shared/html_test.ts` and each `notify-*/email_test.ts`. Run `deno test` in `supabase/functions`; CI runs it in the Edge Functions job. Handlers themselves are not unit-tested; end-to-end tests run via the wrappers.
- For Fennoa: use a Fennoa test account + Supabase staging project with test secrets — same Edge code, no branching.

## Drift detection

`scripts/check-docs-current.mjs` verifies the inventory above matches the directories under `supabase/functions/`. Run via `npm run check:docs` (also wired into the pre-commit / CI flow you choose).

## Changelog

Track contract changes here. For breaking changes (request shape changes that affect frontend wrappers or external callers), add a versioned route (`my-function/v2`) instead of mutating in place. Document both versions until the old one is removed.

| Date | Function | Change |
|---|---|---|
| (initial) | all | Inventory established |
| 2026-05-17 | `notify-driver-assigned` | Resolves planned truck server-side; renders `Auto: <rekisterinumero> <merkki>` in email and `Auto: <rekisterinumero>.` in SMS when the order has a `truck_id`. No request-shape change. |
| 2026-05-18 | `fennoa-create-invoice`, `notify-order`, `notify-driver-assigned` | Order select widened to include `asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)` instead of the dropped `pickup_address` / `delivery_address` columns. Invoice line and email/SMS subjects now lead with the route name. No request-shape change. |
| [Unreleased] | `notify-order`, `notify-driver-assigned`, `notify-welcome` | Email HTML escapes every interpolated value (closes HTML injection through customer-entered cargo, notes and names); order notes keep their line breaks as `<br>`. `notify-welcome` now returns 400 unless `login_url` is an absolute http(s) URL. SMS bodies and request shapes unchanged. |

(Append `[Unreleased]` entries above this line during development; cut a row when you tag/deploy.)
