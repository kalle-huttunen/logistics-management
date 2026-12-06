# ADR-0002: App as system of record; integrations are swappable

**Status:** Accepted
**Date:** 2026-05-06

## Context

Example Logistics runs as a transport company. Day-to-day work — placing orders, assigning drivers, tracking work time, reporting completed jobs (kirjaus), invoicing — passes through several systems. Today the picture is: the app does the operational coordination, Fennoa does accounting, Resend handles email, Twilio handles SMS.

The question: where does the canonical data live, and what is this app long-term?

Two ways to organise it:

1. **Provider-of-record.** Each external system owns its data; the app aggregates and presents.
2. **App-of-record.** The app's database is the source of truth; external systems are bridges (sync targets, notification destinations).

The design goal is the second: the app is the company's UI for everything operational. Drivers, dispatchers, and admins do their work *here*. Accounting and notification providers are infrastructure that may change over time — Fennoa today, possibly something else later.

## Decision

**App-of-record.** Example Logistics's PostgreSQL holds the canonical record for orders, drivers, työaika, kirjaus, asiakkuudet, and audit history. External systems are integrations — swappable, not authoritative.

Concretely:

- All UI read paths hit the app's own database. No screen depends on calling Fennoa, Resend, or Twilio at render time.
- All mutations write to the app first; integration calls happen as side effects via Edge Functions, with provider state mirrored back into namespaced tracking columns (`fennoa_invoice_id`, `fennoa_status`, `fennoa_synced_at`, …).
- A provider swap is implemented by changing the relevant Edge Function and renaming the provider-namespaced columns in a migration. The frontend, schema shape, and audit log don't change.
- The audit log is provider-agnostic. Action verbs like `create_invoice` describe the operation; metadata holds provider-specific IDs.

## Alternatives considered

### Fennoa as provider of record
Rejected. Bidirectional sync would be required (reading state changes back from Fennoa), creating tight coupling to Fennoa's API stability. A future change of accounting system would mean a hard data lift. Also: Fennoa doesn't model concepts like driver assignment, kirjaus drafts, työaika approval, or audit logs — those would need a parallel store anyway, defeating the simplification.

### Multi-master with conflict resolution
Rejected as massively over-engineered for a single-tenant app at Example Logistics's volume.

### Thin client over Fennoa + parallel app DB
Rejected as the worst of both worlds — two stores, two truths, every change requires reconciling.

## Consequences

### Positive

- Provider swaps are tractable. Replacing Fennoa means: implement a new set of `<provider>-*` Edge Functions, migrate `fennoa_*` columns to the new namespace (or keep names and just rewire calls), redirect the frontend wrappers. No data lift; no UI rewrite.
- The app stays usable when a provider is down. Fennoa unreachable → kirjaus can still be approved and audited; invoice creation just queues until the next attempt.
- New operational features (route planning, vehicle inspection logs, driver-to-dispatcher chat) can be added without negotiating with a third-party. The app can expand in scope as Example Logistics's needs grow.
- The drift-detection script and `audit_log` work uniformly across providers — they don't know which provider is current.

### Negative

- We carry the data-integrity burden. Backups, retention, schema migrations, and any compliance posture are ours to operate.
- Tracking columns can drift from external state (e.g. an invoice voided in Fennoa while `fennoa_status='sent'` stays in the app). Acceptable — the app's view is "we synced this on date X"; reconciliation is a manual operation if it matters.
- Integration code can't take shortcuts. Don't let Fennoa generate canonical IDs that the app then references as primary keys; both columns get stored.

### Mitigations

- Provider-specific columns are namespaced (`fennoa_*`, `twilio_*`, …). When swapping, rename in a migration; data shape on the app side stays valid.
- Edge Functions are the only seam. No direct provider calls from the frontend or from migrations.
- The architecture docs treat `INTEGRATIONS.md` as orthogonal to `SYSTEM.md` — the system shape is invariant under provider changes.
