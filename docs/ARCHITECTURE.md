# Pilo Platform — Architecture

> Architecture cible initiale de `pilo-platform`.

## Responsibility

`pilo-platform` is the system of record for the SaaS domain of Pilo.

It owns:

- users' Pilo business profiles;
- organizations;
- memberships;
- roles and permissions;
- invitations;
- projects;
- project ownership;
- references to Core apps;
- plans;
- subscriptions;
- billing;
- entitlements;
- billable usage;
- credits;
- SaaS audit data.

It does not own:

- generated-app chat;
- generation;
- source code;
- commits;
- app versions;
- app migrations;
- publication;
- preview;
- sandbox runtime;
- generated application business data.

Those belong to Pilo Core and its downstream infrastructure.

## Architectural style

Platform is a modular monolith.

It is deployed as one domains service initially, while business domains remain isolated packages.

```text
apps/
  api/

libs/
  domains/
    identity/
    organizations/
    projects/
    subscriptions/
    billing/
    entitlements/
    usage/
    notifications/

  shared/
    config/
    database/
    testing/
```

Packages are created only when a real feature requires them.

## `apps/api`

`apps/api` is the composition root and HTTP facade.

It contains:

- NestJS bootstrap;
- global HTTP configuration;
- global validation;
- error filters;
- serialization;
- OpenAPI;
- health endpoints;
- module composition.

It contains no business rules, use cases, or direct access to business tables.

## Domain package structure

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

Each layer keeps its own `*.types.ts` and `*.constants.ts` so that layering stays visible: domain types never import application ports, and so on. See `docs/DEVELOPMENT.md` → Code conventions.

### Domain

Contains:

- entities;
- invariants;
- value objects;
- domain errors;
- domain events.

It must not depend on NestJS, HTTP, PostgreSQL, Drizzle, or provider SDKs.

### Application

Contains:

- use cases;
- orchestration;
- ports/interfaces.

It depends on abstractions, not technical implementations.

### Infrastructure

Contains:

- Drizzle schemas;
- repositories;
- external service adapters;
- persistence mappings.

### Presentation

Contains:

- controllers;
- HTTP input/output translation;
- boundary validation;
- error mapping.

Controllers must not contain business rules.

## Dependency rules

- A domain never reads or writes another domain's private tables.
- Cross-domain interaction goes through a public package API, a port, or a domain event.
- Internal files from another domain must not be imported directly.
- Persistence models remain internal.
- Shared packages contain only truly cross-cutting concerns.

Nx constraints should enforce these boundaries.

## Initial domains

### identity

Bridges authentication into Pilo's business identity and authorization context.

Authentication mechanisms are handled by Better Auth.

### organizations

Owns:

- Organization;
- Membership;
- roles;
- invitations;
- organization settings.

### projects

Owns the Platform `Project` concept.

Example:

```text
Project
├── id
├── organizationId
├── name
├── slug
├── coreAppId
├── status
├── createdBy
├── createdAt
└── updatedAt
```

`coreAppId` is an external reference only.

Platform must not replicate internal Core app state.

### subscriptions

Owns:

- Plan;
- Subscription;
- trial;
- subscription status;
- billing period;
- plan assignment.

### billing

Owns:

- BillingAccount;
- PaymentMethod;
- Invoice;
- Payment;
- CreditBalance.

Provider-specific billing concepts stay in infrastructure adapters.

### entitlements

Answers:

> What is this organization actually allowed to use?

Examples:

- maximum projects;
- maximum members;
- generation credits;
- models allowed;
- custom domains;
- exports;
- advanced features.

Business code must not scatter checks such as `plan === "PRO"`.

### usage

Stores product- and billing-relevant consumption, not general infrastructure telemetry.

Possible usage dimensions:

- generations;
- LLM consumption;
- build minutes;
- sandbox minutes;
- storage;
- bandwidth.

### notifications

Owns transactional product notifications such as:

- invitations;
- payment failures;
- trial ending;
- subscription changes.

## Project creation and Core

The `projects` domain may initiate creation of the associated Core app as part of project provisioning.

```text
createProject
    ↓
create Platform Project
    ↓
CoreAppsPort.initApp(projectId)
    ↓
coreAppId
    ↓
store coreAppId
```

The integration belongs under:

```text
libs/domains/projects/src/infrastructure/integrations/core/
```

The application layer depends only on a port:

```ts
interface CoreAppsPort {
  initApp(input: { projectId: string }): Promise<{ appId: string }>
}
```

This workflow must be idempotent and retry-safe.

## Project status

Initial statuses:

```text
provisioning
ready
provisioning_failed
archived
```

Do not copy Core lifecycle states into Platform.

States such as `generating`, `building`, `publishing`, or `migration_pending` belong to Core.

## Persistence

Platform uses one PostgreSQL database initially.

Each domain owns its tables and Drizzle declarations.

Persistence rows are not domain entities.

Repositories explicitly map:

```text
Database row
    ↓
Repository
    ↓
Domain entity
```

## Multi-tenancy

`organizationId` is the primary tenant boundary.

Tenant-owned resources carry an explicit `organizationId`.

PostgreSQL Row Level Security is used as an additional isolation layer.

Tenant-aware operations execute in a transaction that sets:

```sql
SET LOCAL app.organization_id = 'org_xxx';
```

## Admin

No admin application is implemented initially.

A future Platform backoffice should reuse the same application use cases rather than manipulating the database directly.

Privileged use cases may later include:

- SuspendOrganization;
- GrantCredits;
- ChangeSubscription;
- RetryProjectProvisioning;
- support/admin-specific actions.

## Principles

1. `apps/api` contains no business logic.
2. One domain does not access another domain's private persistence.
3. Platform does not become a generic proxy for Core.
4. Core does not own the SaaS business model.
5. `Project` belongs to Platform.
6. Generated `App` belongs to Core.
7. `coreAppId` is a reference, not replicated Core state.
8. Cross-system workflows must be idempotent.
9. No distributed transaction between Platform and Core.
10. Do not introduce microservices before a measurable need exists.
11. Database models are not public API contracts.
12. Favor explicit domain boundaries over generic `shared` abstractions.
