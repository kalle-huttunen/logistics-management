# Documentation

This folder is the documentation home for the Example Logistics Management codebase.

## Structure

```
docs/
├── README.md                    <- you are here
├── architecture/                <- English; flat, five docs total
│   ├── SYSTEM.md                <- stack, pillars, tabs, data model, lifecycle, roles
│   ├── SECURITY.md              <- auth flow, RLS, audit log
│   ├── INTEGRATIONS.md          <- Fennoa, notifications, Sentry
│   ├── EDGE_FUNCTIONS.md        <- inventory, standard shape, changelog
│   └── FLOWS.md                 <- end-to-end scenarios
└── adr/                         <- Architecture Decision Records
```

`scripts/check-docs-current.mjs` (run via `npm run check:docs`) verifies that the Edge Function inventory, tab routes, table list, and migration sequence in the docs match what is on disk.

## Architecture

- [System](./architecture/SYSTEM.md): stack, pillars, tabs, data model, lifecycle, and roles
- [Security](./architecture/SECURITY.md): auth flow, RLS, and audit log
- [Integrations](./architecture/INTEGRATIONS.md): Fennoa, notifications, and Sentry
- [Edge Functions](./architecture/EDGE_FUNCTIONS.md): inventory, standard shape, and changelog
- [Flows](./architecture/FLOWS.md): five end-to-end scenarios

## Decisions

- [ADR index](./adr/README.md)
