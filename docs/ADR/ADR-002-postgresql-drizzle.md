# ADR-002 — PostgreSQL + Drizzle

## Status

Accepted.

## Decision

Platform uses PostgreSQL as its source of truth and Drizzle ORM for typed persistence access and migrations.

## Rules

- PostgreSQL capabilities remain visible.
- SQL may be used directly when clearer.
- Drizzle rows are not domain entities.
- Repositories map persistence to domain models.
- Production uses versioned migrations.
- `drizzle-kit push` is limited to disposable local databases.
