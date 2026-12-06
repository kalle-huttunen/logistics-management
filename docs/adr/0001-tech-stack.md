# ADR-0001: Tech stack — React + Supabase + Vercel

**Status:** Accepted
**Date:** 2026-04

## Context

Solo-developer build of a single-tenant logistics management app for one Finnish transport company. Constraints:

- Mobile-first (10" tablets in driver cabs).
- Finnish UI; user count in low double digits at launch.
- Must integrate with Fennoa (accounting) and a Finnish SMS provider.
- Hosted in EU for GDPR posture.
- Solo maintainer for the foreseeable future — operational simplicity is paramount.
- Monthly hosting cost must stay low when idle at small-fleet volume.

## Decision

| Layer | Choice |
|---|---|
| Frontend | React 19 + TypeScript (strict) + Tailwind CSS 4 + Vite 8 |
| Hosting | Vercel (auto-deploy from git) |
| Backend | Supabase (Postgres + Auth + Edge Functions) — EU region |
| Server-side logic | Supabase Edge Functions (Deno) |
| Email | Resend |
| SMS | Twilio (pluggable behind a config switch) |
| Accounting | Fennoa REST API |
| Error tracking | Sentry (opt-in) |

No backend service besides Supabase. No queue, no separate API server, no microservices.

## Alternatives considered

### Custom NestJS / Express backend
Rejected. Solo maintenance overhead, and Supabase already covers auth + DB + RLS + functions in a single managed product. A custom backend would mean building and operating auth, RBAC equivalents, file hosting, etc. — a year of yak-shaving for a small app.

### Firebase
Rejected. EU residency story is weaker, and Firebase's data model (NoSQL) doesn't fit a relational domain (orders ↔ customers ↔ asiakkuudet ↔ drivers). Postgres + RLS gives us schema enforcement and richer queries.

### Next.js (instead of plain React + Vite)
Rejected for this app. Vite is faster for SPA development and the routing needs are simple enough that React Router is sufficient. Next.js's main benefits (SSR, edge rendering, image optimization) are not needed for an authenticated dashboard. Easy to migrate later if needed.

### Self-hosted Postgres on a VPS
Rejected. Backups, point-in-time recovery, RLS tuning, and connection pooling are non-trivial to operate solo. Supabase bundles them.

### Tailwind v3
Rejected. v4 is current and the project started on v4 from day one. No legacy reason to downgrade.

## Consequences

### Positive
- One vendor for DB + Auth + Functions reduces operational surface.
- RLS on Postgres gives strong row-level isolation; enforced server-side regardless of client bugs.
- Vercel + Supabase scale to small-business volumes for free or near-free.
- Open standards underneath (Postgres, React, TS) mean another developer could pick up the project.

### Negative
- Vendor concentration: an outage in Supabase affects auth and DB simultaneously.
- Edge Functions (Deno) require a slightly different mental model than Node.js for npm imports (use `jsr:`).
- No background-job runner; cron-like work would need Supabase scheduled functions or a separate worker (not yet needed).
- Fennoa integration is server-side via Edge Functions; if Fennoa adds webhooks we'd need to add a public endpoint with appropriate signature verification.

### Mitigations
- Migrations are versioned (`supabase/migrations/`) so the schema is portable to any Postgres.
- TypeScript types are hand-written in `src/types/database.ts` — not coupled to a specific code generator.
- Helpers (`src/lib/`) wrap the Supabase client; if we ever swap DBs, the blast radius is mostly in those files.
