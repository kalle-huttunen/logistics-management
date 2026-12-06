# Architecture Decision Records

This folder captures non-trivial decisions and the reasoning behind them.

## Format

Each ADR is a single Markdown file named `000X-{slug}.md`. Use the template:

```markdown
# ADR-000X: <Decision title>

**Status:** Proposed | Accepted | Superseded by ADR-000Y
**Date:** YYYY-MM-DD

## Context
<What prompted this decision. The forces at play.>

## Decision
<What was decided.>

## Alternatives considered
<What else was on the table; why it lost.>

## Consequences
<What changes — both positive and negative.>
```

## When to write one

Write an ADR when the decision:
- Has lasting impact on the codebase or product.
- Could plausibly be revisited in the future (someone will ask "why did we do it this way?").
- Trades off something concrete (cost, performance, vendor lock-in, complexity).

Don't write an ADR for routine choices that the framework or convention dictates.

## Index

| # | Title | Status |
|---|---|---|
| [0001](./0001-tech-stack.md) | Tech stack: React + Supabase + Vercel | Accepted |
| [0002](./0002-app-as-system-of-record.md) | App as system of record; integrations are swappable | Accepted |
