# Pilo — Architecture

> Target architecture of Pilo (called "Platform" in older documents), a generic SaaS backend product with its console (ADR-015).

## Responsibility

Pilo is the system of record for the SaaS domain of **one application**. One instance serves one application: its users, organizations and configuration (ADR-015).

It owns, for that application:

- users' business profiles;
- organizations;
- memberships;
- roles and permissions;
- invitations;
- early access requests and waitlist;
- contact messages;
- projects and project ownership;
- generic references to objects of the application's other systems;
- plans;
- catalog: products, prices, entitlements, subscriptions and purchases;
- billing;
- entitlements;
- billable usage;
- credits;
- the instance's API keys, admins and settings;
- SaaS audit data.

It does not own:

- anything specific to the application built on it (its own features, data and workflows);
- the synchronization with the application's other systems: the application's backend calls them;
- provisioning, DNS and upgrades: whoever runs the image does them, the developer when self-hosted or the hosted offer, which lives outside this repository.

## Instance model

```text
Operator (the developer, or Pilo's hosted offer)
  runs the image as api, worker and migration, with one PostgreSQL per application
        │
        ▼
Pilo instance (one per application)
  API + console (/console, admin API /v1/admin/*) + worker + migration runner
        ▲
        │  runtime API (/v1/*, API keys)
Application backend
```

- The **console** and the **admin API** manage the instance: API keys, business catalogs, settings. Admins are local accounts of the instance, signed in to the console by session (ADR-015 § 4).
- The **runtime API** serves the application. It is authenticated by API keys created through the console, Stripe-style: the secret is shown once at creation, only its hash is stored, keys can be revoked.
- Business catalogs are instance data, never code. A new instance starts empty and is configured through the console.
- Pilo never depends on its operator: it only receives an image, a database, secrets and its hosts.

## Architectural style

Pilo is a modular monolith.

It is deployed as one domains service initially, while business domains remain isolated packages.

```text
apps/
  api/
  console/

libs/
  domains/
    identity/
    organizations/
    projects/
    catalog/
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
- authentication and authorization of every route (`InstanceAuthGuard`), and the security audit of admin operations (`AdminAuditInterceptor`, `libs/shared/audit`);
- module composition.

It contains no business rules, use cases, or direct access to business tables.

## `apps/console`

The admin console: a React single-page app (Vite) built to static files. The API serves them under `/console/` (`ConsoleController`, public routes holding no data; `/` leads there), with the app's page for every client-side route, hashed assets cached for good and everything else revalidated. The files are listed once at start, so no request path reaches the file system; without a build, the console routes answer 404. With `CONSOLE_HOST` set, the console answers on that host only. The page may call its own origin only (`Content-Security-Policy: connect-src`), plus the platform's in cloud mode: with `CONSOLE_PLATFORM_URL` set, the console shows the developers' sign-up, sign-in and "new application" screens and calls the operator's platform API for them, while every screen of an application keeps calling the admin API (ADR-022 § 3, `docs/CONSOLE_PLATFORM.md`).

The console has two modes, read once from the instance (`GET /v1/admin/console`, `apps/console/src/mode`): self-hosted, where admins manage the instance and its application, and cloud, on an operated instance, where a developer manages an application and never the instance (ADR-022 § 8). In cloud mode nothing instance-level is a page, a menu entry or a word: no health of the API or the database, no first run, no password, no admin management. The API holds the same rule (`@InstanceLevel()`, enforced by the instance guard): those routes do not exist on an operated instance.

The console administers its own instance. It calls the API on its own origin and holds no business rule: it imports no Pilo package, and everything it shows comes from authorized API routes. Its screens are assembled from Trame blocks (docs/STACK.md → Console).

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
    postgres-<entity>.repository.ts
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
- A domain never imports another domain. When one needs another (e.g. `contact` notifying the team by email), it declares a port; the composition root (`apps/api/src/bridges`) implements it with the other domain's public API.
- Internal files from another domain must not be imported directly.
- Persistence models remain internal.
- Shared packages contain only truly cross-cutting concerns.

Nx constraints should enforce these boundaries.

## Domains

Implemented:

- `api-keys`: the instance's API keys (admin API) and their verification (runtime API);
- `identity`: accounts, sign-up with an emailed code, password sign-in with attempt limits, password reset, the person's own password, email address and account deletion, OAuth (8 built-in providers and generic OIDC) with instance-configured clients, sessions; Better Auth embedded behind the `Authenticator` port (ADR-003);
- `admins`: the instance's admins (ADR-015 § 4), separate from the application's users: accounts and roles, the first-run setup token, the console's sessions;
- `early-access`: early access requests with personal referral codes, the instance's profile whitelist and referral link settings; an admin invites a request, which grants the address's account (now, or at sign-up through identity's `SIGN_UP_INVITATIONS` port) and emails it the settings' sign-up URL (#221);
- `contact`: contact messages, the instance's topic whitelist and team notification recipients;
- `notifications`: the instance's email settings (SMTP) and template overrides, email delivery by the worker;
- `organizations`: organizations (the tenant), memberships, configurable roles and permissions, automatic first organization, invitations and access requests (emailed through `notifications`), organization settings, and what an application's backend reads of them without a person (`organizations.read`, `/v1/directory`); row level security on tenant-owned tables;
- `catalog`: product groups (`SINGLE`/`MULTIPLE`), products (plans, bundles, modules, add-ons, services) with immutable revisions and editable translations, markets and prices, entitlements (`SET`/`INCREMENT`), allocation definitions, subscriptions and one-time purchases created by the admin API, transitions within a group with an allocation differential, revision migrations, group default products, lazy renewal, a machine-to-machine catalog for pricing pages (ADR-008, `docs/CATALOG.md`);
- `usage`: meters, usage sources and the API keys allowed to report for them (one source per key), idempotent usage events rated by versioned rating rules, credit grants imported from the catalog's allocations (through the `ALLOCATION_SOURCE` port) or granted by hand, debt repaid by the next grant, lazy expiry, an append-only credit ledger, daily aggregates and included meter quantities (ADR-008, `docs/USAGE.md`); credit reservations (authorizations outside the ledger, owned by a usage source) settled against the usage events attributed to them;
- `billing`: a capability of each instance with the SaaS's own payment provider (ADR-009, `docs/BILLING.md`): provider configurations with secrets encrypted in Pilo (ADR-016) (one active for new payments, every one operational for its customers, addressed by its own webhook URL), instance billing policies, price mappings checked against the provider, billing customers, and a verified, idempotent webhook inbox per configuration, without provider payloads, processed by the worker; Stripe is the first adapter behind the `BillingProvider` port, in Pilo's process (ADR-010, ADR-016); one-time checkouts that become catalog purchases once the provider confirms the payment, never from the browser (D2); paid subscriptions whose catalog periods advance only on periods the provider confirms, with grace after failed renewals and provider-first cancellation (D3); plan changes asked to the provider first, applied now with a differential or at the renewal (D4); the provider's customer portal, configured by Pilo without plan changes (D5); the catalog published to the provider (its products and prices created by Pilo, marked as its own and kept up to date by the worker) and tax handling per provider configuration, by the provider's tax computation or with the provider as merchant of record (ADR-023);
- `projects`: projects of an organization with an external reference and metadata, visibility (`organization` or `restricted`), project members with a project role (including guests from outside the organization, invited by email), project access requests, personal pins, soft deletion, the access check of a project; memberships and roles come from `organizations` through the `OrganizationDirectory` port, emails go through `notifications`.
- `data`: application data defined by the SaaS (ADR-014): collections defined through the admin API (fields, owner, a `service` policy, uniqueness, additive evolution, deprecation), stored in generic tables whose static constraints enforce every collection's uniqueness, with row level security forced on records. Records and their runtime routes, per-collection scopes and owner checks arrive with the next slices of D12 (#103);

Planned:

### identity

Bridges authentication into the application's business identity and authorization context.

Authentication mechanisms are handled by Better Auth.

### organizations

Owns:

- Organization;
- Membership;
- roles;
- invitations and access requests;
- organization settings.

It resolves the signed-in person and members' profiles, and gives access to invited people on the waitlist, through ports (`PersonResolver`, `AccountDirectory`, `AccessGranter`) that apps/api implements with the identity domain; its emails go through `OrganizationNotifier`, implemented with the notifications domain.

### projects

Owns the Pilo `Project` concept.

```text
Project
├── id
├── organizationId
├── name
├── visibility        organization | restricted
├── externalReference
├── metadata
├── createdBy
├── createdAt
├── updatedAt
└── deletedAt / deletedBy
```

`externalReference` is a free reference set by the caller to relate the project to any object of its own application. `metadata` holds caller-defined JSON.

Pilo never calls the referenced system and never replicates its state.

Effective permissions on a project: the project permissions (and custom ones) of the person's organization role when the project is visible to them (visibility `organization`, `projects.view_all`, or project membership), plus their project role. Without `project.view`, the project is not found.

### catalog

What a customer buys and obtains (ADR-008, `docs/CATALOG.md`):

- products (`plan` or `add_on`) and their prices (recurring or one-time);
- entitlements and allocation definitions;
- subscriptions and one-time purchases, created by the admin API until a payment provider triggers them;
- plan transitions (`IMMEDIATE` with an allocation differential, `NEXT_PERIOD`).

### billing

A capability of each instance, with the SaaS's own payment provider; Pilo is never a financial intermediary. Billing says why an organization owns what it owns, financially (ADR-009, `docs/BILLING.md`):

- provider configurations (the SaaS's own account: provider choice, secrets (level 1: encrypted in Pilo; production: credential reference, ADR-011); one active for new payments, previous ones still operational) and billing customers (the SaaS's end customers);
- price mappings from catalog prices to provider prices, checked against the provider (the catalog never carries provider ids);
- checkouts, paid subscriptions (linked to, not the same as, catalog subscriptions), payments and refunds;
- a webhook inbox: verified, idempotent, out-of-order tolerant, processed by the worker;
- instance policies for payment failures and cancellation.

The provider never creates entitlements: billing changes the catalog through its public use cases after a confirmed financial state. Credits stay in `usage`. Provider-specific concepts stay in infrastructure adapters (one adapter per provider, chosen by the instance; Stripe first, behind a `BillingProvider` port).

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

What a customer consumes (ADR-008, `docs/USAGE.md`): meters, usage sources, idempotent usage events, rating rules converting usage into credits, grants, reservations, ledger and aggregates. Optional: a SaaS without measured usage uses none of it. Stores product- and billing-relevant consumption, not general infrastructure telemetry.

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

It also sends the emails the application writes itself (`POST /v1/emails`), as they are: no template, no recipient list, no campaign.

### webhooks

Outbound events (ADR-018): the HTTPS endpoints an admin registers, the event types each one subscribes to (no wildcard), their Standard Webhooks signing secrets (encrypted, shown once) and the instance's setting for private addresses. 

Delivery: emitting domains write events into the outbox (`webhook_events`) through `PostgresWebhookOutbox`, in their own transaction, from `apps/*/bridges`. Every 10 seconds the worker's tick fans undispatched events out to the enabled endpoints subscribed to their type (one `webhook_deliveries` row each), claims the due deliveries and enqueues one `webhooks.deliver` job per attempt; it also purges what is older than 30 days. Locks and claims make several workers safe. A failed attempt is tried again after 1 min, 5 min, 30 min, 2 h, 6 h, 12 h, 24 h and 24 h (about 3 days); an endpoint failing for 5 days in a row is disabled (`FAILING`). The admin reads the delivery log and resends a finished delivery, or an endpoint's failed deliveries of a period (`WebhookDeliveryLog`, `PostgresWebhookDeliveryLog`): a resent delivery is `PENDING` again, due at once, and the next tick picks it up. The catalog emits its subscription and purchase events from `PostgresCommerceStore`: saving a subscription or a purchase compares it with the stored row and writes the events of that transition (`catalog-events.ts`), through the `CATALOG_EVENT_WRITER` port that apps/* bridges to `PostgresWebhookOutbox`. Saving the same state again emits nothing. So that the renewal or end of an autonomous subscription leaves on time without a read, the catalog's worker module sweeps every minute the organizations holding one whose period is over (`RenewDueSubscriptions`) and brings each up to date as a read would, under its organization lock. Billing does the same in `PostgresSalesStore` for what only it sees (`outbound-events.ts`, `BILLING_EVENT_WRITER`): a subscription becoming past due, a cancellation asked at the provider, an expired checkout. Both ports are bridged by `WebhooksDomainEvents`. The organizations domain emits what happens to members (joined, role changed, removed) and the deletion of an organization from its repositories, where it writes the organization's activity (ADR-021), in the same transaction (`PostgresOrganizationEvents`), through the `ORGANIZATION_EVENT_WRITER` port bridged by `OrganizationsWebhookEvents`.

## Project status

Pilo keeps no project status for now: projects are live or deleted. Statuses of objects in the application's other systems (for example `building` or `publishing`) do not belong to Pilo.

## Processes

```text
apps/api      HTTP API: admin and runtime routes; enqueues background jobs; serves the console's files
apps/worker   consumes background jobs (pg-boss): email delivery today
tools/migrate one-shot: database migrations and the pg-boss schema
```

A domain exposes a Nest module for the API and, when it has background work, a worker module that registers its job consumers (`NotificationsWorkerModule`). Jobs are declared by the domain that owns them (name and retry policy) and are idempotent where duplicate execution would be harmful.

## Persistence

Pilo uses one PostgreSQL database initially.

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

Tenant-aware operations execute in a transaction that sets the tenant context (`withTenantContext` in `libs/shared/database`):

```sql
select set_config('app.organization_id', 'org_xxx', true), set_config('app.account_id', 'usr_xxx', true);
```

Row level security is forced on tenant-owned tables; see docs/SECURITY.md → Multi-tenancy.

Above organizations, every application-owned table carries `application_id`. Removing everything an application owns is therefore no domain's work: `purgeApplicationRows` (`libs/shared/database`) finds those tables in PostgreSQL's catalog and empties them under row level security, without knowing any domain, and `removeApplicationJobs` (`libs/shared/jobs`) removes its queued jobs. The `admins` domain, which owns applications' admins, deletes an application through a port (`ApplicationDataPurger`) that an `apps/api` bridge connects to both, so no domain writes another's tables (#384).

## Admin

Pilo's admin user interface is the console, shipped in the same image (ADR-015): it administers its own instance and calls the admin API.

Admin endpoints live under `/v1/admin/*` and reuse the same application use cases as everything else; nothing manipulates the database directly.

Privileged use cases may later include:

- SuspendOrganization;
- GrantCredits;
- ChangeSubscription;
- support/admin-specific actions.

## Principles

1. `apps/api` contains no business logic.
2. One domain does not access another domain's private persistence.
3. Pilo is generic: no concept, value or integration specific to one application.
4. Business catalogs are instance data managed through the admin API.
5. `Project` belongs to Pilo; its `externalReference` is a reference, not replicated state.
6. Pilo never integrates with the application's other systems (no reads, no writes, no credentials of theirs); it only sends signed events to endpoints an admin registers, and a failing endpoint changes nothing in Pilo (ADR-018).
7. Retried operations must be idempotent.
8. Every instance, self-hosted or hosted, is upgraded in place: migrations stay backward compatible.
9. Nothing depends on a fixed hostname.
10. Do not introduce microservices before a measurable need exists (billing provider adapters were extracted, then brought back into the process: ADR-010, ADR-016).
11. Database models are not public API contracts.
12. Favor explicit domain boundaries over generic `shared` abstractions.
13. Pilo has no deployment mechanism and no knowledge of where it runs: no image pulls, restarts, cloud provider APIs, hosts, nodes or placement in its code. Whoever runs an instance (the developer, or the hosted offer) deploys its API, worker and migration runner by immutable image digest (ADR-012, kept by ADR-015).
