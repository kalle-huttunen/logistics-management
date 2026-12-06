# System

> **Cross-references:** [Security](./SECURITY.md) · [Integrations](./INTEGRATIONS.md) · [Edge Functions](./EDGE_FUNCTIONS.md) · [Flows](./FLOWS.md)

## What this is

Single-tenant logistics management web app for Example Logistics, a Finnish transport company. Coordinates a transport order from customer placement through dispatcher-assigned driver work, driver self-reporting (kirjaus), admin approval, and accounting export.

**The app is the company's system of record.** Orders, drivers, työaika, kirjaus, asiakkuudet, and audit history all live in the app's PostgreSQL. External systems (Fennoa for accounting, Resend for email, Twilio for SMS) are *integrations* — swappable, not authoritative. Long-term goal: drivers, dispatchers, and admins do everything through this app; the integrations underneath can change without changing how users work. See [ADR-0002](../adr/0002-app-as-system-of-record.md).

Single-company scope (single-tenant deployment). Not multi-tenant. Not real-time. Not offline-first. Finnish UI; mobile-first (10" tablet).

## Stack

| Layer | Choice | Notes |
|---|---|---|
| UI | React 19 + TypeScript 6 (strict) + Tailwind CSS 4 | Vite 8 dev server, port 5173 |
| Routing | React Router 7 | Protected routes per role; `src/App.tsx` |
| State | `useState` + Supabase queries | No global state library |
| Auth + DB | Supabase (PostgreSQL + GoTrue + RLS) | EU region, JWT, RLS on every table |
| Server-side | Supabase Edge Functions (Deno) | One function per privileged action; JWT-verified |
| Hosting | Vercel | Auto-deploy from git |
| Email | Resend | |
| SMS | Twilio | Pluggable via `notification_config.sms_provider` |
| Accounting | Fennoa REST API | |
| Errors | Sentry (frontend + Edge) | Opt-in via `VITE_SENTRY_DSN` / `SENTRY_DSN` |

## Pillars

The system has six conceptual pillars. They map to specific files, not separate modules.

| # | Pillar | Lives in | Responsibility |
|---|---|---|---|
| 1 | Identity | `profiles` + `src/lib/auth-context.tsx` | Who is the caller, role, asiakkuus |
| 2 | Authorization | RLS policies on every table | What rows the caller may read/write |
| 3 | Lifecycle | `orders.status` enum + helpers | Order state machine |
| 4 | Billing bridge | `fennoa-*` Edge Functions + `src/lib/fennoa.ts` | Push approved kirjaus to Fennoa |
| 5 | Notifications | `notify-*` Edge Functions + `src/lib/notifications.ts` | Email/SMS for assignment, change, welcome |
| 6 | Auditability | `audit_log` + `src/lib/audit.ts` + `/loki` page | Append-only trace of who did what |

## Tabs

Twelve role-gated tabs. Source of truth: `TABS` in `src/components/TabShell.tsx`. Default tab per role: `src/App.tsx`.

| Tab | Route | Roles |
|---|---|---|
| Paneeli | `/hallintapaneeli` | admin, dispatcher *(default)* |
| Tilaukset | `/tilaukset` | customer *(default)*, driver, subcontractor |
| Yritys | `/oma-asiakkuus` | customer |
| Kalenteri | `/kalenteri` | admin, dispatcher |
| Kirjaukset | `/kirjaukset` | admin, dispatcher, driver *(default)*, subcontractor *(default)* |
| Työaika | `/tyoaika` | admin, dispatcher, driver |
| Arkisto | `/arkisto` | admin, dispatcher |
| Asiakkuudet | `/asiakkuudet` | admin, dispatcher |
| Kalusto | `/kalusto` | admin (CRUD), dispatcher (read) |
| Käyttäjät | `/kayttajat` | admin |
| Loki | `/loki` | admin |
| Asetukset | `/asetukset` | admin |

## Where logic lives

| Concern | Location |
|---|---|
| Routes + role gating, MFA / password gates | `src/App.tsx` |
| Auth state | `src/lib/auth-context.tsx` |
| Supabase client (anon) | `src/lib/supabase.ts` |
| DB types | `src/types/database.ts` |
| Order soft-delete / restore, driver assign / clear | `src/lib/orders.ts` |
| `tilattu` ↔ `kuski_maaritetty` status step | trigger `orders_sync_assignment_status` (migration 008) |
| Kirjaus approval / totals | `src/lib/kirjaukset.ts` |
| Työaika hours | `src/lib/tyoaika.ts` |
| Pricing | `src/lib/pricing.ts` |
| Fleet CRUD + conflict check | `src/lib/trucks.ts` |
| Audit log | `src/lib/audit.ts` |
| Notification wrappers | `src/lib/notifications.ts` |
| Fennoa wrappers | `src/lib/fennoa.ts` |
| Toast / undo | `src/lib/toast-context.tsx` |
| Format (`Europe/Helsinki`) | `src/lib/format.ts` |
| Shared UI primitives | `src/components/{Modal,KpiCard,StatusBadge,ConfirmDialog,FormField,Avatar,LoadingSpinner,ErrorMessage,ErrorBoundary,TabShell}.tsx` |

## Data model

Ten tables, all with RLS enabled.

| Table | Purpose | Key relationships |
|---|---|---|
| `asiakkuudet` | Client companies (billing entity) | Owns `orders`, owns `customer` profiles |
| `profiles` | App users; extends `auth.users` | Belongs to `asiakkuus` if `role='customer'` |
| `orders` | Transport orders | Customer + asiakkuus + driver + planned `truck_id` |
| `kirjaukset` | Driver self-reports for completed orders | One per order at `kirjattu`; actual `truck_id` + `odometer_start` / `odometer_end` |
| `tyoaikakirjaukset` | Driver work-time entries | Per driver per day |
| `trucks` | Fleet (kalusto) — truck identity + last known odometer | Referenced by `orders.truck_id` (planned) and `kirjaukset.truck_id` (actual) |
| `asiakkuus_routes` | Route catalog per asiakkuus (name, pickup, delivery) | Referenced by `orders.asiakkuus_route_id` |
| `asiakkuus_route_prices` | Unit price per (route, tyyppi); UNIQUE on the pair | Seeds `kirjaukset.unit_price` via `lookupUnitPrice(route_id, tyyppi)` |
| `fennoa_config` | Invoice config (single row) | VAT %, payment term, auto-approve, account code, … |
| `notification_config` | Email/SMS toggles (single row) | Provider, sender, on/off |
| `audit_log` | Append-only action trace | Actor (profile) + entity reference |

**Source of truth:** `supabase/migrations/00X_*.sql` (append-only); `src/types/database.ts` (hand-written types kept in sync).

### Enums

```
user_role     := 'admin' | 'dispatcher' | 'customer' | 'driver' | 'subcontractor'
order_status  := 'tilattu' | 'kuski_maaritetty' | 'lastattu' | 'purettu' | 'kirjattu'
kirjaus_tyyppi:= 'tonni' | 'kuutio' | 'keikka'
```

`fennoa_status` is a TEXT column (`'draft' | 'approved' | 'sent' | 'error'`) so a Fennoa-side change does not require a migration.

### Customer ↔ asiakkuus rule

CHECK constraint `customer_requires_asiakkuus` on `profiles`: a row with `role='customer'` must have `asiakkuus_id`. Mirrored client-side in `KayttajatPage`.

A customer can read and (while `status='tilattu'`) write any order whose `asiakkuus_id` matches their profile's `asiakkuus_id` — siblings at the same company share a pipeline. Resolved via the `SECURITY DEFINER` helper `get_my_asiakkuus_id()`.

### Soft delete vs archive

`orders` carries both `archived BOOLEAN` and `deleted_at TIMESTAMPTZ` (+ `deleted_by`). They're independent.

| State | `archived` | `deleted_at` |
|---|---|---|
| Active | false | null |
| Archived | true | null |
| Soft-deleted | (any) | not null |

Active queries always include `.is('deleted_at', null)`. The Arkisto page swaps the filter when in "Poistetut" mode. Soft-delete by customer is allowed only on own `tilattu` orders; admin/dispatcher unrestricted. Helpers: `softDeleteOrder()` / `restoreOrder()` in `src/lib/orders.ts`.

### Fennoa-tracking columns

| Where | Columns |
|---|---|
| `asiakkuudet` | `fennoa_customer_id`, `fennoa_customer_no`, `fennoa_synced_at` |
| `kirjaukset` | `fennoa_invoice_id`, `fennoa_invoice_no`, `fennoa_status`, `fennoa_synced_at`, `fennoa_error` |

`fennoa_invoice_id IS NOT NULL` means an invoice exists in Fennoa (don't create a duplicate).

### Joined shapes

The `*Ref` interfaces in `database.ts` (`ProfileRef`, `AsiakkuusRef`) mirror what the UI actually selects — narrow, not full row types. When you need more fields, widen the SELECT and the local type together.

## User roles

Five roles. Role gating happens on two layers: RLS in PostgreSQL (security floor) and `ProtectedRoute` / `TabShell` filtering (UX only).

| Role | Default tab | Can do |
|---|---|---|
| `admin` | Paneeli | Everything; user creation, billing config, audit log, Fennoa actions |
| `dispatcher` | Paneeli | Operate Kanban, see/edit all orders + kirjaus + työaika; **cannot** manage users, billing, or read audit log |
| `customer` | Tilaukset | Place orders, see + edit own + same-asiakkuus orders while `tilattu`; **MFA required** by default |
| `driver` | Kirjaukset | See own assigned orders, advance status, submit/edit own kirjaus and työaika until approved |
| `subcontractor` | Kirjaukset | Same as driver minus työaika (subcontractors invoice separately) |

`mfa_required` per user defaults to true for admin and customer. Drivers/subcontractors can opt in.

## Order lifecycle

```
tilattu ──► kuski_maaritetty ──► lastattu ──► purettu ──► kirjattu
   │              │                  │           │            │
   │              │                  └─undo──────┘            │
   │              │                                           │
   │              └─reset only when ───────────────────────►──┘
   │                  status was 'tilattu'                    │
   │                                                          │
   └─soft-delete (customer/admin/dispatcher) ─────────────────┘
                                                              │
                                                       admin approve
                                                              │
                                                              ▼
                                                    Fennoa invoice draft
```

| Status | Who advances |
|---|---|
| `tilattu` | (initial — customer creates) |
| `kuski_maaritetty` | admin, dispatcher |
| `lastattu`, `purettu`, `kirjattu` | the assigned driver |

### Driver assignment rule

When admin/dispatcher assigns or **changes** the driver, status only resets to `kuski_maaritetty` if current status is `tilattu`. Otherwise progress is preserved and only `driver_id` changes. The planned truck takes no part in this. Clearing the driver returns a `kuski_maaritetty` order to `tilattu` and keeps any later status.

The database enforces the rule: the `orders_sync_assignment_status` trigger (migration 008) sets the status from the row's `driver_id` on every insert and update, so an order with a driver is never `tilattu`, whatever status a writer working from an out-of-date view sends.

**Open owner decision: driver alone, or driver and truck.** The rule above (driver alone) is what these docs state, and what Kalenteri always did. Commit a6dfb6e (2026-05-18) had the Hallintapaneeli board deliberately wait for driver *and* truck, to stop a card jumping to the next column before the dispatcher had set its truck. Migration 008 replaced that with the documented rule; the board now carries the card's assignment ring across the column move instead. Switching to "driver and truck" means:

- a new migration that re-creates `sync_order_assignment_status()` with `AND NEW.truck_id IS NOT NULL` added to its first branch;
- the same filter on the fallback in `syncAssignmentStatus()` (`src/lib/orders.ts`), and the truck write calling it too;
- flipping the tests that encode the choice: case 10 in `supabase/tests/orders_assignment_status.test.sql`, and the driver cases marked "owner's choice" in `src/pages/hallintapaneeli/__tests__/HallintapaneeliPage.test.tsx`.

When a driver is replaced: old driver gets an "unassigned" notification, new driver gets "assigned". Both via `notify-driver-assigned` with `type: 'unassigned' | 'assigned'`. Admin/dispatcher confirms via dialog before the swap.

### Driver undo

Driver can undo one step back from `lastattu` or `purettu` ("Kumoa lastaus" / "Kumoa purku"). Each undo writes an audit `status_change`. Undo is **not offered** from `kirjattu` — edit the kirjaus row instead.

### Kirjaus approval gate

A driver can edit their own kirjaus until admin approves it. Once approved, edits are locked. Once a Fennoa invoice exists (`fennoa_invoice_id IS NOT NULL`), unapprove is blocked — the invoice must be voided in Fennoa first.

### Pricing seed

When kirjaus is created, `src/lib/pricing.ts` calls `lookupUnitPrice(asiakkuus_route_id, tyyppi)` against `asiakkuus_route_prices`. If no row exists, `unit_price` stays null and admin enters it manually during review. Driver and admin can override the seed before approval; after approval the kirjaus stores the final numbers, not a reference.

## Auth flow gates

The auth context (`src/lib/auth-context.tsx`) tracks two orthogonal gates:

```
mfaState:      'none' | 'enroll' | 'verify'
passwordState: 'ok'   | 'must_change'
```

Gate order in `src/App.tsx` — load-bearing:

```
LoginPage → [MFA verify if factor exists]
          → [Password change if pending]
          → [MFA enroll if required and no factor]
          → App
```

**MFA verify runs before password change.** This prevents a recovery session from skipping a previously-enrolled second factor.

Detail: see [Security § Auth flow](./SECURITY.md#auth-flow).

## Mobile-first constraint

- Touch targets ≥ 44 px.
- Drawer-based nav on small viewports (`TabShell.tsx`).
- Tested with Playwright iPad preset (`e2e/`).
- No hover-dependent affordances.

## Locale

- All user-facing text in Finnish. Logs and Sentry events in English.
- Timestamps stored as `timestamptz` (UTC); rendered in `Europe/Helsinki` via `src/lib/format.ts`.
- Domain vocabulary stays Finnish in code/schema (`tilattu`, `kuski_maaritetty`, role names, table names). English explanations introduce the term.
