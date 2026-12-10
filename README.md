# Pilo

Generic SaaS backend product: accounts, organizations, early access, contact, catalog, billing, usage and credits, exposed as an API, with the admin console in the same image. One instance serves one application (`docs/ADR/ADR-015-self-hosted-single-application.md`). It is self-hosted with a PostgreSQL, or run by Pilo's hosted offer.

A NestJS modular monolith on PostgreSQL (see `CLAUDE.md` and `docs/`).

## Quick start

```bash
pnpm install
cp .env.example .env
pnpm infra:up        # local PostgreSQL
pnpm db:migrate      # apply migrations
pnpm dev             # API on http://localhost:3000, reference on /docs
pnpm nx serve worker # background jobs (emails), Mailpit on http://localhost:8025
```

The instance starts empty: create an API key and the catalogs through the admin API (`docs/DEVELOPMENT.md` → Local instance).

## API

```text
/v1/admin/*   admin API (admin access tokens, ADR-013): API keys, catalogs, settings
/v1/*         runtime API (API key): the customer's product
/health/*     public health checks
```

Contract: `apps/api/openapi.json`. SDKs of the runtime API, generated from it: TypeScript (`sdks/typescript`) and Go (`sdks/go`), see `docs/SDK.md`.

## Layout

```text
apps/api                     composition root and HTTP facade
apps/worker                  background jobs (pg-boss)
libs/domains/api-keys        API keys of the instance
libs/domains/identity        accounts, sign-up, sign-in, sessions (Better Auth)
libs/domains/early-access    early access requests, profile whitelist, referral settings
libs/domains/contact         contact messages, topic whitelist, team notifications
libs/domains/notifications   email settings, templates, delivery
libs/shared/config           typed environment configuration
libs/shared/database         PostgreSQL / Drizzle, migrations
libs/shared/encryption       encryption of secrets configured at runtime
libs/shared/jobs             background jobs (pg-boss)
libs/shared/http             boundary validation, error envelope, route audiences, OpenAPI helpers
libs/shared/ids              application ID strategy
libs/shared/pagination       one page of a list as plain values, from use case to repository
libs/shared/rate-limit       PostgreSQL rate limiting
libs/shared/testing          disposable PostgreSQL for integration tests
sdks/typescript              TypeScript SDK of the runtime API (generated from the contract)
sdks/go                      Go SDK of the runtime API (generated from the contract)
tools/migrate                one-shot migration runner
tools/architecture           domain boundary and code convention checks
```

## Documentation

Recommended reading order:

1. `CLAUDE.md`
2. `docs/ADR/ADR-015-self-hosted-single-application.md`
3. `docs/ARCHITECTURE.md`
4. `docs/DOMAIN_RULES.md`
5. `docs/STACK.md`
6. `docs/DEVELOPMENT.md`
7. `docs/TESTING.md`
8. `docs/SECURITY.md`
9. `docs/API.md`
10. `docs/SDK.md`
11. `docs/DEPLOY.md`
12. `docs/CONTRIBUTING.md`
13. `docs/ADR/`
