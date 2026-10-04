# Pilo Platform — Development

## Requirements

- Node.js 22 LTS
- pnpm
- Docker / Docker Compose

## Install

```bash
pnpm install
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
pnpm lint
pnpm typecheck
pnpm test
```

Prefer Nx affected commands in CI when appropriate.

## Database workflow

Typical commands:

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:reset
```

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
libs/backend/<domain>/src/
  domain/
  application/
  infrastructure/
  presentation/http/
  <domain>.module.ts
  index.ts
```

Only expose the minimum public API through `index.ts`.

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
