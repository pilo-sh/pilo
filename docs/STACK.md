# Pilo — Stack

> Technical stack of reference for Pilo.

## Runtime

- Node.js 22 LTS
- TypeScript 6
- ESM

## Package manager

- pnpm

## Monorepo

- Nx 23

Nx is used for:

- domain/package boundaries;
- dependency constraints;
- task orchestration;
- cache;
- affected builds;
- `build`, `test`, `lint`, and `typecheck` targets.

## Backend

- NestJS 12

NestJS is used for:

- HTTP bootstrap;
- dependency injection;
- module composition;
- guards;
- interceptors;
- filters;
- health endpoints;
- OpenAPI exposure.

Business logic does not live in `apps/api`.

## Console

The admin console (`apps/console`) administers its own instance only.

- React 19 and Vite, a single-page app built to static files (`apps/console/.output/public`) that the API serves from the same image under `/console/`; no server rendering, no Node server of its own.
- React Router for the pages (the router's basename is `/console`), TanStack Query for the API's reads and writes.
- Tailwind CSS 4.
- Recharts for the charts (the overview's KPI trends): SVG, axes and tooltips, no canvas.
- shadcnstack: the components of `@shadcnstack/react` and the `console` theme of `@shadcnstack/themes` (neutral, Geist, black and white, compact), both private npm packages pinned to an exact version. Installing them needs an npm read token for the `@shadcnstack` scope.
- A few page patterns (`src/components/patterns`: page, list, form in a sheet, settings card, confirmation, tabs) shared by every screen, instead of a component per screen.
- Geist through `@fontsource`, bundled at build time: no font request leaves the instance at runtime.
- English and French: the message files in `src/i18n/locales`, read by a small `t()` (`{name}` interpolation, `one | many` plurals); no i18n library.

The console talks to the API over HTTP only, on its own origin; it imports no Pilo package (architecture test). In cloud mode (`CONSOLE_PLATFORM_URL`, ADR-022 § 3) it also calls the operator's platform API, at another origin, for the developers' sign-up, sign-in and applications (`docs/CONSOLE_PLATFORM.md`).

## API

Pilo exposes an internal HTTP API.

Frontend contracts are not derived directly from Pilo persistence or DTOs.

## API documentation

- OpenAPI 3.1
- `@nestjs/swagger`
- Scalar API Reference

Scalar is used for:

- API reference;
- schemas;
- examples;
- authentication;
- interactive requests;
- snippets;
- search.

Redocly CLI may be added later for stronger OpenAPI governance and CI linting.

## Database

- PostgreSQL

PostgreSQL is the source of truth.

## ORM

- Drizzle ORM
- Drizzle Kit

Drizzle is used for:

- typed SQL schemas;
- queries;
- transactions;
- repositories;
- migrations.

Drizzle models remain infrastructure models.

## Authentication

- Better Auth

Better Auth owns authentication mechanisms such as:

- accounts;
- sessions;
- credentials;
- OAuth;
- MFA.

Admin access tokens (ADR-013) are verified with `jose` (already a dependency of Better Auth): JWT signature, issuer, audience, type and dates, against the release's trust policy.

Pilo owns business authorization:

- organizations;
- memberships;
- roles;
- permissions.

## Validation

- Zod
- Standard Schema where useful

Used mainly at boundaries:

- HTTP inputs;
- configuration;
- external payloads;
- events;
- integrations.

Do not use schema validation as a substitute for domain invariants.

## Background jobs

- pg-boss (consumed by `apps/worker`)

## Payments

- Stripe's official Node.js SDK (`stripe`), the first adapter behind the `BillingProvider` port of the billing domain (ADR-009). Chosen over hand-written HTTP calls: webhook signatures, request encoding, errors, API versions and idempotency keys are where payment code must not be home-made. Confined to the Stripe adapter of the billing domain's infrastructure (`libs/domains/billing/src/infrastructure/stripe`, ADR-016), with a pinned API version and the `fetch` HTTP client.
- Each instance plugs in the SaaS's own provider account; Pilo never processes payments.

## Email

- Nodemailer (SMTP), behind the `EmailTransport` port of the notifications domain
- Mailpit for local development and integration tests

Used for:

- notifications;
- webhooks;
- retries;
- provisioning;
- billing jobs;
- usage aggregation;
- external synchronization.

Do not introduce Redis/BullMQ/Kafka/RabbitMQ unless a measured need appears.

## Testing

### Unit

- Vitest

### Console

- Vitest, in a browser-like environment (jsdom)
- Testing Library (`@testing-library/react`, `@testing-library/user-event`)

### Integration

- Vitest
- Testcontainers
- real disposable PostgreSQL

### Frontend E2E

Handled in frontend repositories, not as Pilo's primary testing strategy.

## Observability

- OpenTelemetry

Used for:

- traces;
- metrics;
- log correlation;
- trace propagation.

## Logging

Structured JSON logs.

Relevant fields may include:

- requestId;
- traceId;
- userId;
- organizationId;
- projectId;
- jobId.

Never log credentials, tokens, passwords, or secrets.

## Lint

- oxlint

## Format

- oxfmt

Do not add ESLint or Prettier unless a concrete unsupported requirement exists.

## Deployment foundation

- OCI images
- GitHub Actions
- GHCR

Compute, PostgreSQL, DNS and the deployment tooling are chosen by whoever runs the instance, outside this repository (`docs/DEPLOY.md`).

The application remains provider-independent.

## Stack summary

```text
Node.js 22 LTS
TypeScript 6

Nx 23
pnpm

NestJS 12

React 19, Vite, Tailwind CSS 4 (console)
shadcnstack (`@shadcnstack/react`, `@shadcnstack/themes`)
Recharts (console charts)

PostgreSQL
Drizzle ORM
Drizzle Kit
PostgreSQL RLS

Better Auth
jose (admin access tokens)

Zod / Standard Schema

pg-boss

Stripe SDK (billing adapter)

OpenAPI 3.1
Scalar

Vitest
Testcontainers

OpenTelemetry

oxlint
oxfmt

OCI
GitHub Actions
GHCR
```

## Explicitly not used initially

- microservices;
- Redis;
- BullMQ;
- RabbitMQ;
- Kafka;
- generalized CQRS;
- Event Sourcing;
- Kubernetes;
- service mesh;
- database per domain;
- GraphQL inside Pilo;
- generic global repository abstraction.

A new technology is added only when it solves a concrete problem not covered well by the current stack.
