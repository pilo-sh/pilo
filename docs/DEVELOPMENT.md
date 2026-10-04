# Pilo Platform — Development

## Requirements

- Node.js 22 LTS
- pnpm
- Docker / Docker Compose

## Install

```bash
pnpm install
cp .env.example .env
```

## Local infrastructure

Start required local infrastructure:

```bash
pnpm infra:up
```

Stop it:

```bash
pnpm infra:down
```

## Development processes

Typical targets:

```bash
pnpm nx serve api
pnpm nx serve worker
```

Exact Nx target names in the repository are authoritative.

## Quality checks

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:integration   # needs Docker (Testcontainers PostgreSQL)
pnpm build
```

Unit tests are `*.spec.ts`, integration tests `*.int-spec.ts`.

`tools/architecture` checks domain boundaries as part of the unit tests.

Prefer Nx affected commands in CI when appropriate.

## Database workflow

Typical commands:

```bash
pnpm db:generate   # new SQL migration from the Drizzle schemas
pnpm db:migrate    # apply migrations (tools/migrate, one-shot process)
```

Drizzle schemas live in each domain's `src/infrastructure/*.schema.ts`; the single migration history lives in `libs/shared/database/migrations`.

Rules:

- `drizzle-kit push` is for disposable local databases only;
- staging and production use versioned migrations;
- schema changes require migration review.

## Configuration

Configuration is centralized under:

```text
libs/shared/config
```

Do not scatter direct `process.env` reads throughout the codebase.

## New domain

When adding a domain:

```text
libs/domains/<domain>/src/
  domain/
    <entity>.ts                  entity, invariants
    <domain>.types.ts            entity state, inputs
    <domain>.constants.ts        business values (enums, limits, patterns, ID prefix)
    errors.ts                    domain errors
  application/
    <use-case>.ts                one use case per file
    <domain>.types.ts            ports (repositories, generators…), use case inputs/results
    <domain>.constants.ts        injection tokens, rate limits
  infrastructure/
    <domain>.schema.ts           Drizzle tables
    <domain>.types.ts            persistence row types
    <domain>.constants.ts        constraint names
    drizzle-<entity>.repository.ts
  presentation/http/
    <resource>.controller.ts
    <domain>.schemas.ts          Zod boundary schemas and their OpenAPI form
    <domain>.types.ts            request bodies, responses
    <domain>.constants.ts        error codes, OpenAPI examples
    <domain>.mapper.ts           domain → HTTP response
  <domain>.module.ts
  index.ts
```

Only expose the minimum public API through `index.ts`.

## Code conventions

For readability, types and constants never sit inside code files:

- interfaces and type aliases live in `*.types.ts` files;
- constants (values, patterns, limits, injection tokens, error codes, examples) live in `*.constants.ts` files;
- Zod schemas live in `*.schemas.ts` files, and Drizzle tables in `*.schema.ts` files;
- code files (entities, use cases, repositories, controllers, mappers, modules) only contain functions and classes.

The same rule applies in every domain layer, in shared libraries, in `apps/*` and in `tools/*`, with one file of each kind per layer (see `docs/ARCHITECTURE.md` → Domain package structure).

Exceptions:

- test files (`*.spec.ts`, `*.int-spec.ts`) may keep local fixtures;
- Nest parameter decorators built with `createParamDecorator` are declared as constants.

`tools/architecture` enforces these conventions as part of the unit tests.

## HTTP contract

The OpenAPI 3.1 contract is committed in `apps/api/openapi.json`. Regenerate it after any HTTP change:

```bash
pnpm nx openapi api
```

The interactive reference (Scalar) is served on `/docs` when `API_DOCS_ENABLED` is true (default outside production).

## Dependency rule

Do not import another domain's internal files.

If interaction is needed, use:

- its public API;
- an application port;
- a domain event where appropriate.

## New external integration

Define a port in application code.

Implement the provider/HTTP adapter in infrastructure.

Do not place provider SDKs in domain or application layers.

## Before opening a change

Run:

- lint;
- typecheck;
- relevant unit tests;
- relevant integration tests;
- migration tests when persistence changed.
