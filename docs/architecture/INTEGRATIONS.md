# Integrations

> **Cross-references:** [System](./SYSTEM.md) · [Security](./SECURITY.md) · [Edge Functions](./EDGE_FUNCTIONS.md)

External services: **Fennoa** (accounting), **Resend** (email), **Twilio** (SMS), and **Sentry** (error reporting). All are accessed server-side from Edge Functions; provider keys live in Supabase secrets, never in frontend env.

**Integrations act as bridges, while the app's PostgreSQL holds the canonical record.** Tracking columns (`fennoa_*`, `*_synced_at`) record sync state rather than authoritative data. A provider swap is implemented by changing the relevant Edge Function: the frontend, schema shape (apart from renaming provider-namespaced columns), and audit log stay unchanged. See [ADR-0002](../adr/0002-app-as-system-of-record.md).

---

## Fennoa (accounting)

Fennoa is Example Logistics's current accounting backend. Per ADR-0002 it is replaceable; nothing in the UI depends on Fennoa being the provider. The integration:

1. Mirrors `asiakkuudet` rows as Fennoa customers (one-way, app -> Fennoa).
2. Creates draft invoices in Fennoa from approved kirjaus rows.
3. Optionally approves and sends those invoices.

There is **no read-back** of invoice state from Fennoa. Manual changes there don't propagate.

### Edge Functions

| Function | Caller | Action |
|---|---|---|
| `fennoa-sync-customer` | admin | Create or update a Fennoa customer from an asiakkuus row; writes `fennoa_customer_id`, `fennoa_customer_no`, `fennoa_synced_at` |
| `fennoa-create-invoice` | admin | Draft a Fennoa sales invoice from an approved kirjaus; writes `fennoa_invoice_id`, `fennoa_invoice_no`, `fennoa_status='draft'` |
| `fennoa-approve-invoice` | admin | Approve and optionally send; flips `fennoa_status` to `approved` or `sent` |

Shared helper: `supabase/functions/_shared/fennoa.ts`. Frontend wrappers: `src/lib/fennoa.ts`.

### Configuration

Single-row `fennoa_config` table, edited from `Asetukset`:

| Field | Default | Meaning |
|---|---|---|
| `vat_percent` | 0 | VAT % on invoice rows |
| `payment_term_days` | 14 | Due date offset |
| `auto_approve` | false | Chain create -> approve in one call |
| `auto_send` | false | Chain approve -> send (only if auto_approve) |
| `account_code` | null | Bookkeeping account code per row |
| `invoice_series_id` | null | null = Fennoa default series |
| `default_unit` | "kpl" | Fallback for kirjaus types without unit |

### Required secrets

```
FENNOA_USER=<company identifier>
FENNOA_API_KEY=<api key>
FENNOA_BASE_URL=https://app.fennoa.com/api   # optional; default
```

### Idempotency

`fennoa-create-invoice` checks `fennoa_invoice_id IS NULL` before creating. A second click returns the existing reference. To re-issue: void the invoice in Fennoa, clear the tracking columns, then re-create.

### Errors

Any Fennoa-side error is written to `kirjaukset.fennoa_error`; the function returns 502; frontend toasts. No automatic retry. The audit log records `create_invoice` / `approve_invoice` either way.

### Out of scope

- Refunds / credit notes (manual in Fennoa).
- Read-back of payment status (manual in Fennoa).
- Multi-line invoices (one kirjaus = one invoice row).
- Payroll integration.

---

## Notifications (Email + SMS)

Notification types, each its own Edge Function:

| Trigger | Function | Caller | Channel |
|---|---|---|---|
| Driver assigned to an order | `notify-driver-assigned` | admin, dispatcher | email + SMS |
| New user created | `notify-welcome` | admin | email + SMS |
| New order placed | `notify-order` | any authenticated | email to active admins + dispatchers |

All resolve recipients server-side from `profiles`. The frontend passes only IDs:

```ts
notifyDriverAssigned(orderId, driverId, 'assigned')
```

This closes two attack vectors: open relay (server can't be coerced into mailing arbitrary addresses) and recipient phishing (addresses always match the canonical `profiles` row). **Never accept email or phone in a notification body.**

### Configuration

Single-row `notification_config` table:

| Field | Default | Meaning |
|---|---|---|
| `email_enabled` | true | Master switch for email |
| `sms_enabled` | false | Master switch for SMS |
| `sms_provider` | 'twilio' | Currently the only option |
| `sms_sender` | "Example Logistics" | Sender ID on the SMS |
| `notify_on_assign` | true | Reserved for future granularity |

### Required secrets

```
RESEND_API_KEY=re_…
FROM_EMAIL="Example Logistics <noreply@example.com>"   # optional; this is the default

TWILIO_ACCOUNT_SID=AC…   # notify-driver-assigned, notify-welcome
TWILIO_AUTH_TOKEN=…      # notify-driver-assigned, notify-welcome
```

The SMS sender is not a secret: Twilio's `From` is `notification_config.sms_sender`.

The functions also read the shared Edge Function env through `supabase/functions/_shared/`: `ALLOWED_ORIGINS` (see [Security § CORS allowlist](./SECURITY.md#cors-allowlist); defaults to the two localhost dev origins), `SENTRY_DSN` (optional; see [Sentry](#sentry-error-reporting)), and `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, which the Supabase runtime provides.

In `notify-driver-assigned` and `notify-welcome` a missing email or SMS secret fails only that channel (reported in the response's `results`); the other channel still runs. `notify-order` sends email only and returns 500 without `RESEND_API_KEY`.

### Driver-change flow

When admin/dispatcher replaces an assigned driver:
1. Confirmation dialog in the UI.
2. `notify-driver-assigned` called twice: old driver with `type='unassigned'`, new driver with `type='assigned'`.
3. Status only resets to `kuski_maaritetty` if it was `tilattu` (existing progress preserved otherwise).

### Welcome flow

`notify-welcome` is fired by `KayttajatPage` after `admin-create-user` returns. Body: `{ user_id, password, login_url }`. Function reads recipient from `profiles`. If the admin unchecked "Send welcome", call is skipped entirely.

### Failure handling

All notifications are fire-and-forget from the frontend's view. UI toasts the error without rolling back the underlying action (assignment, user creation). Re-send is manual. Intentional: a transient SMS outage must not block the primary operation.

### Phone number normalization

The Twilio helper normalizes to E.164. Numbers without country code -> `+358`. Malformed numbers -> SMS skipped silently with a console warning rather than a hard error.

### Adding an SMS provider

1. Add the value to `SmsProvider` union in `src/types/database.ts`.
2. Add a label in `SMS_PROVIDER_LABELS`.
3. Branch in the SMS-sending helper inside the relevant Edge Function.
4. Document required secrets in this file.

---

## Sentry (error reporting)

Two surfaces, both opt-in. Missing DSN -> no-op.

### Frontend

| Env var | Required | Default |
|---|---|---|
| `VITE_SENTRY_DSN` | no (opt-in) | unset -> disabled |
| `VITE_SENTRY_ENVIRONMENT` | no | `'development'` |
| `VITE_SENTRY_TRACES_SAMPLE_RATE` | no | `0.1` |
| `VITE_APP_VERSION` | no | `'dev'` |

Init: `src/lib/sentry.ts`. Wrapped by `<ErrorBoundary>` in `src/main.tsx`. `beforeSend` strips `apikey=` from event URLs.

The DSN is a public identifier, safe to ship in the client bundle.

### Edge Functions

Wrapper: `serveWithErrors(fnName, handler)` in `supabase/functions/_shared/errors.ts`. Use it for **every** function:

```ts
serveWithErrors('fennoa-create-invoice', async (req) => { /* … */ })
```

Behavior on uncaught error:

1. One structured JSON line to stderr: `{ level: 'error', fn, msg, stack, ... }`. Wire a Supabase log alert on `level='error'` per function.
2. If `SENTRY_DSN` (Supabase secret) is set, also POST a minimal envelope to Sentry. Failures to reach Sentry never bubble up.
3. Returns generic 500 to the caller, with no stack details in the response.

### What to capture vs not

| Capture | Skip |
|---|---|
| Uncaught exceptions and rejections | Expected user errors (validation, 4xx) |
| Render errors (caught by `ErrorBoundary`) | Form-level field errors |
| Edge Function 5xx | Edge Function 4xx (auth fails, bad input) |
| Background timer/promise failures | Cancelled fetches |

### PII discipline

- Frontend: do not call `Sentry.setUser()` with email or phone. User ID only.
- Edge: structured log includes `actor_id`, never email.
- See [Security § Audit log § What not to log](./SECURITY.md#what-not-to-log).

### Sampling

`VITE_SENTRY_TRACES_SAMPLE_RATE` defaults to `0.1`.
- Production: `0.1`.
- Staging: `1.0` during testing.
- Development: leave the DSN unset.
