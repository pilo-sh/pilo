# Pilo Platform

SaaS business backend of Pilo: a NestJS modular monolith on PostgreSQL (see `CLAUDE.md` and `docs/`).

## Quick start

```bash
pnpm install
cp .env.example .env
pnpm infra:up        # local PostgreSQL
pnpm db:migrate      # apply migrations
pnpm dev             # API on http://localhost:3000, reference on /docs
```

## Layout

```text
apps/api                     composition root and HTTP facade
libs/domains/early-access    early access requests (public landing)
libs/domains/contact         contact messages (public landing)
libs/shared/config           typed environment configuration
libs/shared/database         PostgreSQL / Drizzle, migrations
libs/shared/http             boundary validation, error envelope, OpenAPI helpers
libs/shared/ids              application ID strategy
libs/shared/rate-limit       PostgreSQL rate limiting
libs/shared/testing          disposable PostgreSQL for integration tests
tools/migrate                one-shot migration runner
tools/architecture           domain boundary and code convention checks
```

## Documentation

Recommended reading order:

1. `CLAUDE.md`
2. `docs/ARCHITECTURE.md`
3. `docs/DOMAIN_RULES.md`
4. `docs/STACK.md`
5. `docs/DEVELOPMENT.md`
6. `docs/TESTING.md`
7. `docs/SECURITY.md`
8. `docs/API.md`
9. `docs/DEPLOY.md`
10. `docs/CONTRIBUTING.md`
11. `docs/ADR/`
