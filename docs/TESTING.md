# Platform — Testing

## Goals

Tests must protect:

- domain invariants;
- authorization;
- tenant isolation;
- persistence behavior;
- migrations;
- external integration contracts;
- critical deployment behavior.

## Unit tests

Use Vitest.

### Domain

Test:

- entities;
- value objects;
- invariants;
- policies;
- domain errors.

No database or NestJS should be required.

### Application

Test use cases with ports mocked or replaced by in-memory fakes.

Verify:

- orchestration;
- failure behavior;
- authorization decisions;
- idempotency where applicable.

## Integration tests

Use Vitest + Testcontainers + real PostgreSQL.

Use real PostgreSQL for:

- repositories;
- transactions;
- RLS;
- migrations;
- PostgreSQL-specific queries;
- pg-boss integration.

Do not replace a PostgreSQL-dependent test with a Drizzle mock.

## API tests

Use NestJS testing utilities and real application modules where practical.

Verify:

- validation;
- auth;
- authorization;
- HTTP status codes;
- error mapping;
- serialization;
- OpenAPI-sensitive contract behavior.

## Instance and credential tests

Test at least:

- admin routes reject missing, wrong and API-key credentials;
- runtime routes reject missing, unknown and revoked API keys, and the admin secret;
- API key secrets are never stored, returned after creation or logged;
- a new instance starts empty and catalogs/settings only come from the admin API;
- values outside an instance whitelist are rejected.

## Negative security suite

A permanent suite attacks the API as an outsider would (ADR-013 § 11). It runs in CI, and **each new route adds its cases**:

- **route declarations** (`apps/api/src/route-declarations.spec.ts`): reads the routes the running application serves; every route declares an audience, public routes are only the health checks, the API reference and provider webhooks, the console's routes without a credential are only its first run and sign-in, and its session routes require no scope, every admin route requires a scope of the admin catalog and every runtime route a scope of the runtime catalog, and `/admin/*` is exactly the console's audiences (admin, session, sign-in). Express serves exactly the Nest controller routes, and only an explicit allowlist of middleware is mounted outside them: a route added with `app.use` or directly on Express fails the test. A route declaring nothing is refused to everyone (`InstanceAuthGuard`, default deny);
- **authentication** (`apps/api/src/admin-auth.int-spec.ts`, `admin-token-verifier.spec.ts`): every invalid admin token answers the same `401` (issuer, audience or audience list, other instance, dates, lifetime, `typ`, `alg: none`, HMAC, `kid`, signature, attacker `jku`/`x5u` never fetched, principal shapes); runtime keys, revoked keys and sessions never open the admin API, admin tokens never open the runtime API;
- **console sessions** (`apps/api/src/admin-session.int-spec.ts`, `instance-auth.guard.spec.ts`, `libs/domains/admins`, ADR-015 § 4): the owner is created with a setup token only, once, whatever the concurrency, and no token works or is issued once an admin exists; a wrong password and an unknown email answer alike, sign-in attempts are limited, and only JSON signs in; no session, an unknown, idle, expired or signed-out session answer `401`; every unsafe request without the session's CSRF token, or with another one, answers `403`; a read-only admin reads and never writes nor delegates; only owners manage admins, a new role applies to open sessions at once, the last owner is neither demoted nor removed even by two owners at once, a removed admin's sessions end, and changing one's password needs the current one and ends the other sessions; on another host than `CONSOLE_HOST`, the console's routes and the admin API answer `404`; setup, sign-ins (failed ones too) and sign-outs are audited, actions attributed to the admin and the session;
- **function level**: a valid admin token or runtime key without the route's scope answers `403` (a usage-only key acts for no person and reads no organization; a read scope does not write); an expired key answers `401` like a revoked one; a key is created only with the runtime scopes the admin token may delegate (`admin.api-keys.grant.*`: beyond them, without `admin.api-keys.manage`, write from read, or a runtime scope carried directly → `403`); a member cannot raise their own role nor invite above it;
- **object level** (`app.int-spec.ts` → negative security suite): a person of another organization substituting organization A's identifiers on every person-scoped route gets `403` or `404`, A is left unchanged, an organization one cannot see answers exactly like an unknown one (status, code and message), and identifiers in bodies never widen access;
- **audit** (`admin-auth.int-spec.ts` → security audit log, `app.int-spec.ts` → authentication failures of people): a key creation is recorded as a delegation attributed from the token, a refused delegation and other admin operations with their scope, revocations, an admin refused for a missing scope without the route running; the log is append only and never holds the token or the key's secret; failures of the calling service and of people (wrong passwords, invalid sessions) are counted once each and recorded once per window beyond the threshold; an audit write blocked by a lock never holds the answer and leaves no late row;
- **instance identity**: the migration job, the API and the worker refuse another `INSTANCE_ID` (`instance-identity.int-spec.ts`, image acceptance).
- **component transport** (#99; `workload-tls.spec.ts`, `adapter-transport.spec.ts`, `billing-stripe/src/server-mtls.spec.ts`, `config.spec.ts` of `config` and `billing-stripe`, both image acceptances): the security mode is never inferred, `mtls` never starts without complete material and never accepts or falls back to a shared secret, `shared-secret` never accepts workload TLS files; the adapter closes connections without a client certificate, from another CA or with another identity before reading a request; Platform refuses an adapter with another identity, an untrusted certificate or plain HTTP; rotated certificates are used without a restart, and an invalid rotation keeps the current material. The API integration suite runs its billing scenarios over mTLS. Certificates come from `scripts/test-pki.sh`, generated per run: none is committed.

Machine routes (usage events, credit reservations) act for any organization by design: their least privilege comes from runtime key scopes (`usage.write`, `usage.read`), and a usage key is further bound to its usage source.

## Upgrade tests

Pilo upgrades every instance (ADR-007). From the first release on, every schema migration must be tested from the previous released version:

- apply the previous release's migrations and seed representative data;
- apply the new migrations;
- check data preservation and that the previous API version still works against the new schema during rollout.

## Multi-tenant tests

Tenant isolation is mandatory.

Test at least:

- organization A cannot read organization B data;
- organization A cannot mutate organization B data;
- missing tenant context fails safely;
- RLS policies remain active;
- elevated/admin flows are explicit.

The test database user is a superuser, which always bypasses RLS: policies are tested through a role without `SUPERUSER` and `BYPASSRLS` (`SET ROLE`, see `organizations-infrastructure.int-spec.ts`).

Rows seeded by migrations (built-in roles) survive `truncateAllTables`; tests changing them restore them.

## Migration tests

Every schema migration should be tested against disposable PostgreSQL.

For non-trivial migrations, test:

- migration from previous schema;
- data preservation;
- constraints;
- rollback strategy when applicable;
- application compatibility.

## External integrations

Adapters should have contract/integration tests where useful.

Examples:

- Core API adapter;
- billing provider;
- email provider;
- webhook consumers.

Do not make most unit tests depend on live third-party services.

## Jobs

Test:

- idempotency;
- retry behavior;
- failure behavior;
- duplicate delivery;
- job payload validation.

## Test data

Prefer explicit builders/factories over large shared fixtures.

Tenant ownership should always be visible in test setup.

## Benchmarks

Measurements, not tests: `*.bench-spec.ts` files run only on demand in the `benchmark` Vitest project (`BENCHMARK=1`), never with `pnpm test` or in CI, and assert correctness only, never a duration. `pnpm bench:usage` measures usage ingestion (`docs/USAGE.md` → Débit et sérialisation).

## CI

Minimum required checks:

```text
lint
typecheck
unit tests
integration tests
build
```

A task is not complete if relevant tests are skipped without an explicit reason.
