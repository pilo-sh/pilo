# Pilo — Development

## Requirements

- Node.js 22 LTS
- pnpm
- Docker / Docker Compose
- Go 1.22+, only to regenerate or test the Go SDK (`docs/SDK.md`)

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

Only expose the minimum public API through `index.ts`.

## Code conventions

For readability, types and constants never sit inside code files:

- interfaces and type aliases live in `*.types.ts` files;
- constants (values, patterns, limits, injection tokens, error codes, examples) live in `*.constants.ts` files;
- Zod schemas live in `*.schemas.ts` files, and Drizzle tables in `*.schema.ts` files;
- code files (entities, use cases, repositories, controllers, mappers, modules) only contain functions and classes.

Naming:

- a port is named after the business concept (`EarlyAccessRequestRepository`);
- its implementation is prefixed by the technology it relies on (`PostgresEarlyAccessRequestRepository`, `PostgresRateLimiter`, `CryptoApiKeySecrets`);
- in-memory test fakes are prefixed by `InMemory`.

The same rule applies in every domain layer, in shared libraries, in `apps/*` and in `tools/*`, with one file of each kind per layer (see `docs/ARCHITECTURE.md` → Domain package structure).

Exceptions:

- test files (`*.spec.ts`, `*.int-spec.ts`) may keep local fixtures;
- Nest parameter decorators built with `createParamDecorator` are declared as constants.

`tools/architecture` enforces these conventions as part of the unit tests.

## Local instance

A local instance starts empty, like any new instance. Configure it through the admin API with the `ADMIN_SECRET` of your `.env`. In production, the admin API takes short-lived admin tokens from the issuer of the release's trust policy (ADR-013); the admin secret is transitional and accepted with every admin scope until that issuer exists:

```bash
ADMIN="Authorization: Bearer $ADMIN_SECRET"

# API key for your backend (the secret is returned once)
curl -s -X POST localhost:3000/v1/admin/api-keys -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"name":"Local BFF","scopes":["auth.flows","forms.submit","users.act","organizations.read","projects.read","projects.write","catalog.read","billing.read","billing.manage","usage.read","usage.write"]}'

# Catalogs and settings
curl -s -X POST localhost:3000/v1/admin/early-access/profiles -H "$ADMIN" -H 'content-type: application/json' -d '{"code":"FREELANCE"}'
curl -s -X POST localhost:3000/v1/admin/contact/topics -H "$ADMIN" -H 'content-type: application/json' -d '{"code":"PROJECT"}'
curl -s -X PUT localhost:3000/v1/admin/early-access/settings -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"referralUrlTemplate":"http://localhost:3001/r/{code}"}'
```

Runtime routes then use `Authorization: Bearer <sk_… key>` and `X-Client-IP`.

Emails go through the worker (`pnpm nx serve worker`) to the local Mailpit started by `pnpm infra:up` (received emails on http://localhost:8025):

```bash
curl -s -X PUT localhost:3000/v1/admin/email/settings -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"smtpHost":"localhost","smtpPort":1025,"smtpSecure":false,"smtpUsername":null,"fromAddress":"hello@localhost.test","fromName":"Local","defaultLocale":"fr"}'
curl -s -X PUT localhost:3000/v1/admin/contact/settings -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"notificationRecipients":["team@localhost.test"]}'
```

Password reset links point to the customer's front:

```bash
curl -s -X PUT localhost:3000/v1/admin/identity/settings -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"signUpAccess":"GRANTED","passwordResetUrlTemplate":"http://localhost:3001/reset-password?token={token}"}'
```

OAuth providers use the instance's own clients (register the callback page of the front at the provider):

```bash
curl -s -X PUT localhost:3000/v1/admin/identity/oauth-providers/github -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"type":"github","clientId":"…","clientSecret":"…","redirectUri":"http://localhost:3001/auth/callback","enabled":true}'

# Any OpenID Connect provider, under an id of your choice
curl -s -X PUT localhost:3000/v1/admin/identity/oauth-providers/acme-sso -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"type":"oidc","displayName":"Acme SSO","clientId":"…","clientSecret":"…","discoveryUrl":"https://sso.acme.com/.well-known/openid-configuration","redirectUri":"http://localhost:3001/auth/callback","enabled":true}'
```

Built-in types: `google`, `github`, `microsoft` (`tenantId`), `apple` (`teamId`, `keyId`, `privateKey` instead of `clientSecret`), `gitlab` (`issuer` for a self-hosted GitLab), `linkedin`, `discord`, `slack`.

Roles and organization settings (built-in roles are seeded by the migrations):

```bash
curl -s localhost:3000/v1/admin/permissions -H "$ADMIN"
curl -s -X POST localhost:3000/v1/admin/roles -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"name":"Client","scope":"project","permissions":["project.view"]}'
# Settings left out keep their value. Invitation and access request emails link to your front.
curl -s -X PUT localhost:3000/v1/admin/organizations/settings -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"autoCreateOrganization":true,"defaultOrganizationName":"{firstName}","invitationUrlTemplate":"http://localhost:3001/invitations?token={token}","accessRequestUrlTemplate":"http://localhost:3001/o/{organizationId}/access-requests/{requestId}"}'
```

Projects are visible to the whole organization by default; project invitations and access requests link to your front (settings left out keep their value):

```bash
curl -s -X PUT localhost:3000/v1/admin/projects/settings -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"defaultVisibility":"organization","invitationUrlTemplate":"http://localhost:3001/project-invitations?token={token}","accessRequestUrlTemplate":"http://localhost:3001/p/{projectId}/access-requests/{requestId}"}'
```

The catalog starts empty: create a group, products, prices and descriptions, then attribute them (no payment):

```bash
curl -s -X POST localhost:3000/v1/admin/catalog/groups -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"key":"main","name":"Main plan","selection":"SINGLE"}'
curl -s -X PUT localhost:3000/v1/admin/catalog/settings -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"primaryGroupKey":"main","defaultLocale":"fr-FR","supportedLocales":["fr-FR","en-US"]}'
curl -s -X POST localhost:3000/v1/admin/catalog/products -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"key":"FREE","kind":"plan","name":"Free","groupKey":"main","entitlements":[{"key":"projects.max","type":"limit","value":3}],"allocations":[{"unit":"credits","amount":500,"cadence":"month","expiration":"end_of_period"}]}'
curl -s -X POST localhost:3000/v1/admin/catalog/products/FREE/prices -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"type":"recurring","amount":0,"currency":"EUR","interval":"month"}'
curl -s -X PUT localhost:3000/v1/admin/catalog/products/FREE/revisions/1/translations/fr-FR -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"name":"Gratuit","shortDescription":"Pour démarrer","highlights":["3 projets"]}'
curl -s -X PATCH localhost:3000/v1/admin/catalog/groups/main -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"defaultProduct":{"productKey":"FREE","priceId":"prc_…"}}'

# Pricing page (API key)
curl -s 'localhost:3000/v1/catalog/products?locale=fr-FR' -H "Authorization: Bearer $KEY"
```

Usage is optional: declare meters, a usage source linked to the reporting API key and a pricing version, then report consumption with that key (it determines the source). Credits come from the catalog's allocations or from a manual grant:

```bash
curl -s -X POST localhost:3000/v1/admin/usage/meters -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"key":"llm.tokens","unit":"token"}'
curl -s -X POST localhost:3000/v1/admin/usage/sources -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"key":"product-backend","displayName":"Product backend"}'
curl -s -X PUT localhost:3000/v1/admin/usage/sources/product-backend/credentials/key_… -H "$ADMIN"
curl -s -X POST localhost:3000/v1/admin/usage/pricing-versions -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"rules":[{"meter":"llm.tokens","dimensions":{},"rate":0.001}]}'
curl -s -X POST localhost:3000/v1/usage-events -H "Authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"id":"task_1","organizationId":"org_…","occurredAt":"2026-10-05T10:00:00Z","items":[{"meter":"llm.tokens","quantity":5000}]}'
curl -s localhost:3000/v1/admin/organizations/org_…/credits -H "$ADMIN"

# Billing: plug a Stripe test account into the local instance. Stripe cannot reach localhost, so the
# webhook secret comes from `stripe listen` (`--print-secret`), which forwards only the events Pilo
# handles. A public instance sends `publicBaseUrl` instead: Pilo creates the endpoint itself.
stripe listen --forward-to localhost:3000/v1/billing/webhooks/stripe/stripe-dev \
  --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed
curl -s -X PUT localhost:3000/v1/admin/billing/provider -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"key":"stripe-dev","provider":"stripe","apiSecret":"sk_test_…","webhookSecret":"whsec_…"}'
curl -s -X PUT localhost:3000/v1/admin/billing/prices/prc_… -H "$ADMIN" -H 'content-type: application/json' \
  -d '{"externalPriceId":"price_…"}'

# Pay for a credit pack (member with billing.manage): redirect to `url`; the worker grants it
# once Stripe confirms the payment (`stripe listen` forwards the webhooks)
curl -s -X POST localhost:3000/v1/organizations/org_…/checkouts -H "Authorization: Bearer $KEY" \
  -H "X-Session-Token: $SESSION" -H 'content-type: application/json' -d '{"priceId":"prc_…"}'

# Reserve before an operation, report usage against the reservation, then settle (API key)
curl -s -X POST localhost:3000/v1/organizations/org_…/credit-reservations -H "Authorization: Bearer $KEY" \
  -H 'content-type: application/json' -d '{"amount":500,"idempotencyKey":"op_1"}'
curl -s -X POST localhost:3000/v1/organizations/org_…/credit-reservations/crs_…/settle -H "Authorization: Bearer $KEY"
```

## Billing lifecycle acceptance (Stripe Test Clocks)

Before production billing (#53), and after any change to billing or its Stripe adapter: replay the subscription lifecycle against a Stripe **sandbox**, through the containers, with a Stripe test clock. Keys stay on the instance (admin API) and in a local `0600` env file; never in commands, logs, issues or PRs.

Bench:

1. Build the image (`docker build -t platform .`); run PostgreSQL, the migration job, `api` and `worker` (as the non-superuser `app` role) on one network.
2. `stripe listen --forward-to localhost:<api port>/v1/billing/webhooks/stripe/<key> --events …` (DEVELOPMENT.md → Local instance).
3. Configure the catalog (FREE default, PRO, TEAM), the provider, the price mappings and `gracePeriodDays`.
4. `stripe test_helpers test_clocks create --frozen-time $(date +%s)`; for each organization, a customer on that clock (`stripe customers create -d test_clock=<clock>`), recorded as the organization's billing customer **on the bench only** (`insert into billing_customers …`): Pilo reuses an existing billing customer, so the checkout's subscription lives on the clock.
5. Create the PRO checkouts and pay them (card `4242 4242 4242 4242`).

Scenarios (advance with `stripe test_helpers test_clocks advance <clock> --frozen-time <t>`, then wait until the clock is `ready` and the inbox is processed):

| # | Action | Expected |
| --- | --- | --- |
| 1 | advance one period | the period advances once in billing and the catalog, only after `invoice.paid` |
| 2 | change to TEAM `effective: NEXT_PERIOD`, advance | TEAM pending until the renewal, then TEAM in billing and the catalog; no differential |
| 3 | `stripe payment_methods attach pm_card_chargeCustomerFail`, set it on the subscription, advance | `PAST_DUE`, the period stays the paid one, one grace action due at its end + grace |
| 4 | attach `pm_card_visa`, `stripe invoices pay <latest invoice>`; then make the grace job due (`update pgboss.job set start_after = now() …`) | `ACTIVE`, the action `CANCELLED`; the job completes with no effect |
| 5 | fail again, make the grace job due | Stripe cancels first, then `ENDED (PAYMENT_FAILURE)`, the catalog ends it, FREE back |
| 6 | `stripe subscriptions cancel <sub> --confirm` (another organization) | `ENDED (PROVIDER_CANCELLED)`, FREE back |

Limits: a test clock moves Stripe's time only. Pilo keeps the real clock, so a renewed period starts in the real future: check its period, not its credits (CI covers the grant); and the grace deadline is made due by hand, which simulates Pilo's time passing.

## HTTP contract

The OpenAPI 3.1 contract is committed in `apps/api/openapi.json`. Regenerate it after any HTTP change:

```bash
pnpm nx openapi api
```

The interactive reference (Scalar) is served on `/docs` when `API_DOCS_ENABLED` is true (default outside production).

The SDKs of the runtime API (`sdks/typescript`, `sdks/go`) are generated from that contract and committed too. After a change of a runtime route, regenerate them. The SDKs take their names from the contract: a runtime route declares its public `operationId` (`ApiOperation({ operationId: 'organizations.listMembers' })`), its error codes (`ApiErrorCodes`), and a model several routes answer is named on its schema (`.meta({ id: 'Organization' })`); `apps/api/src/openapi-runtime.spec.ts` fails otherwise (docs/SDK.md → Generation):

```bash
pnpm sdks:generate   # needs Go installed, for gofmt (https://go.dev/dl)
cd sdks/go && go vet ./... && go test ./...
```

The public documentation's API reference (`apps/docs/api-reference/openapi.json`) is the same contract without the operator API: refresh it with `pnpm docs:openapi` (the Docs workflow fails when it is out of date).

CI regenerates both and fails on any difference. The TypeScript SDK is checked by the usual commands (`pnpm typecheck`, `pnpm test:unit`, `pnpm build`). See `docs/SDK.md` → Generation.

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
