# Logistics Management

Logistics management web application for a Finnish transport operator. Covers customer order placement, dispatch and fleet calendar scheduling, mobile driver load and work-time logging, and Fennoa invoicing integration.

Status: reference snapshot, not deployed.

## Dispatch and operations views

<p>
  <img src="screenshots/01-paneeli.png" alt="Dispatch kanban board with route line and KPI filters" width="49%" />
  <img src="screenshots/03-kirjaukset.png" alt="Load approvals and Fennoa invoicing view" width="49%" />
</p>
<p>
  <img src="screenshots/02-kalenteri-viikko.png" alt="Weekly load schedule calendar" width="49%" />
  <img src="screenshots/02b-kalenteri-kalusto.png" alt="Fleet Gantt daily schedule" width="49%" />
</p>

## Mobile driver views

<p>
  <img src="screenshots/11-driver-tilaukset.png" alt="Driver assigned orders view" width="260" />
  <img src="screenshots/12-driver-kirjaukset.png" alt="Driver load logging view" width="260" />
  <img src="screenshots/13-driver-tyoaika.png" alt="Driver daily work-time view" width="260" />
</p>

## Tech stack

- React 19, TypeScript, Tailwind CSS 4, and Vite on the frontend
- Supabase PostgreSQL with Row-Level Security, Auth with TOTP MFA, and Deno Edge Functions
- Resend for transactional email and Twilio for SMS alerts
- Fennoa API for customer sync, invoice creation, and invoice approval

## Security model

Security lives in PostgreSQL policies and server-side Edge Function guards rather than UI route gating. Full details sit in [docs/architecture/SECURITY.md](docs/architecture/SECURITY.md) and the decision records under [docs/adr/](docs/adr/README.md):

- Row-Level Security on every table, with `SECURITY DEFINER` helpers pinned to `search_path = public, pg_temp` (`002_harden_security_definer_search_path.sql`) and the `orders_guard_role_writes` trigger (`009`) restricting column writes per role.
- TOTP multi-factor authentication (`aal2`) checked ahead of password-change and enrollment gates in `src/App.tsx`, with auth-state reloads queued outside the synchronous `supabase-js` lock to prevent deadlocks.
- pgTAP database policy tests under `supabase/tests/` verifying cross-tenant and role boundaries at the SQL layer.
- Server-side JWT verification and role re-checks in every Deno Edge Function (`supabase/functions/_shared/auth.ts`), resolving notification recipients from `profiles` on the server so the service-role key and third-party API secrets stay out of the browser.
- Append-only `audit_log` table recording status transitions, driver and truck assignments, approvals, and Fennoa billing actions (`SELECT` restricted to admins, `UPDATE` and `DELETE` disabled).

## Modules

| Module | Description | Roles |
|---|---|---|
| Hallintapaneeli | Dispatch board, driver and truck assignment | Admin, Dispatcher |
| Tilaukset | Order placement and lifecycle tracking | All roles |
| Yritys | Customer company view, routes, coworkers, and shared orders | Customer |
| Kalenteri | Weekly load and fleet calendar with double-booking warnings | Admin, Dispatcher |
| Kirjaukset | Driver delivery logging, admin approval, and Fennoa invoicing | Admin, Dispatcher, Driver, Subcontractor |
| Työaika | Daily work-time tracking (start, end, breaks, km) and approval | Admin, Dispatcher, Driver |
| Arkisto | Archived and soft-deleted orders, restore, and CSV export | Admin, Dispatcher |
| Asiakkuudet | Customer accounts, route pricing, and Fennoa customer sync | Admin, Dispatcher |
| Kalusto | Fleet management and maintenance status | Admin, Dispatcher |
| Käyttäjät | User provisioning (`admin-create-user`), password reset, MFA toggle | Admin |
| Loki / Asetukset | Audit log viewer, pricing defaults, integration settings | Admin |

## Quick start

```bash
# 1. Clone and install
git clone https://github.com/kalle-huttunen/logistics-management
cd logistics-management
npm install

# 2. Configure Supabase connection
cp .env.local.example .env.local
# Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local,
# then apply supabase/migrations/001_initial_schema.sql through 009 in SQL Editor.

# 3. Run checks and dev server
npm run lint
npx tsc -b --noEmit
npm test -- --run
npm run dev
```

## How it was built

Built with Claude Code as the coding agent, working to architecture rules, database security constraints, plans, and code reviews I wrote and approved.

## This repository

This is a snapshot of a private working repository, published without its commit history. Internal planning files are left out.

## Licence

All rights reserved. The code is published for viewing only; see `LICENSE`.
