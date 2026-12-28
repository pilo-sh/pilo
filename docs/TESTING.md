# Pilo — Testing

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

A test file that creates a database of its own and drops it `with (force)` closes every pool pointing at that database with `closePool` (`@pilo/testing`) before the drop (#409). `pool.end()` resolves while the pool's connections are still closing: the drop can find one, the server terminates it (`57P01`), and a pool nobody listens to raises that error outside any test, which fails a run whose tests all passed.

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

- **route declarations** (`apps/api/src/route-declarations.spec.ts`): reads the routes the running application serves; every route declares an audience, public routes are only the health checks, the API reference and provider webhooks, the console's routes without a credential are only its first run and sign-in, and its session routes require no scope, every admin route requires a scope of the admin catalog and every runtime route a scope of the runtime catalog, and `/admin/*` is exactly the console's audiences (admin, session, sign-in), and `/operator/*` exactly the operator's listed routes, without a scope. Express serves exactly the Nest controller routes, and only an explicit allowlist of middleware is mounted outside them: a route added with `app.use` or directly on Express fails the test. A route declaring nothing is refused to everyone (`InstanceAuthGuard`, default deny);
- **authentication** (`apps/api/src/admin-auth.int-spec.ts`, `instance-auth.guard.spec.ts`): a bearer that is neither an admin API key nor the admin secret answers the same `401`, a well-formed JWT of any issuer included (#562); the admin secret is refused when none is configured; runtime keys, revoked keys and sessions never open the admin API, and the admin secret never opens the runtime API; the security audit log is append only, records repeated authentication failures once per window, and never delays an answer;
- **console sessions** (`apps/api/src/admin-session.int-spec.ts`, `instance-auth.guard.spec.ts`, `libs/domains/admins`, ADR-015 § 4): the owner is created with a setup token only, once, whatever the concurrency, and no token works or is issued once an admin exists; a wrong password and an unknown email answer alike, sign-in attempts are limited, and only JSON signs in; no session, an unknown, idle, expired or signed-out session answer `401`; every unsafe request without the session's CSRF token, or with another one, answers `403`; a read-only admin reads and never writes nor delegates; only owners manage admins, a new role applies to open sessions at once, the last owner is neither demoted nor removed even by two owners at once, a removed admin's sessions end, and changing one's password needs the current one and ends the other sessions; on another host than `CONSOLE_HOST`, the console's routes and the admin API answer `404`; setup, sign-ins (failed ones too) and sign-outs are audited, actions attributed to the admin and the session;
- **operator API** (`apps/api/src/operator-api.int-spec.ts`, `instance-auth.guard.spec.ts`, ADR-022 § 5), on a database whose owner is neither superuser nor `BYPASSRLS`: on an instance without an operator key every operator route answers `404` whatever is presented; with one, a missing or wrong key, a console session, the admin secret and a runtime API key answer `401`, and the operator key answers `401` on admin and runtime routes; an application is created with its roles and its owner or not at all; its last owner is neither demoted nor removed, even by two requests at once; a one-time token is stored as its digest only, spent once, and opens a session on the person's own applications only; deleting an application leaves no row of it in any table carrying `application_id`, read from the catalog so that a table added later is checked without touching the test, nor any of its queued jobs, and leaves the other applications' rows as they were; its slug is free again, the people who administered nothing else are gone with their sessions and tokens, those who administer another application and admins with a password stay; an unknown application, the default one and a malformed id are refused, and a deletion that a row it cannot see blocks removes nothing; a person as a whole (#411): `soleOwner` follows the roles of each application (a second owner, an admin, a role change, an owner with a password), their display copy is changed one field or both at once for every application and collides with nobody's email, their removal leaves none of their memberships, sessions and sign-in tokens in three applications and nothing else changed, is refused with the exact list of the applications whose only owner they are (the ones the listing marks) removing nothing, removes everything or nothing when a statement of it fails, and leaves an owner when a role change or another removal races it; an admin with a password is reached by neither route; every operation is audited under the operator credential, never with the token or the key, nor with an email;
- **instance-level routes** (`apps/api/src/operator-api.int-spec.ts`, `instance-auth.guard.spec.ts`, `route-declarations.spec.ts`, ADR-022 § 8): the routes about the instance as a whole are the listed ones and no other; on an operated instance each answers `404 NOT_ON_OPERATED_INSTANCE` without a credential, to a developer's session, to a password admin's session, to the admin secret, to the operator key and to a runtime API key, on and off the console's host, and changes nothing; the same routes work on a self-hosted instance sharing the database; a developer still reads and changes their application within their role;
- **outbound connections** (`apps/api/src/operator-api.int-spec.ts`, `libs/shared/outbound`, `gated-smtp-destinations.spec.ts`, `gated-oauth-destinations.spec.ts`, `node-webhook-transport.spec.ts`, #393): the classifier refuses every private and reserved range, IPv4 inside IPv6 and the spellings that hide an address; on an operated instance a developer saving a private SMTP server, a port that is not a mail submission port, a private OIDC discovery document or GitLab, or a private webhook endpoint gets `422` and nothing is stored; settings stored before the rule are refused when the connection would be made, and a server listening on the loopback address sees no connection; a name that resolves to a public address when saved and to a private one when connecting is refused (injected resolver, no DNS); no redirect is followed; the same destinations are accepted on a self-hosted instance sharing the database. No test connects to a host other than its own loopback server;
- **function level**: a valid admin credential or runtime key without the route's scope answers `403` (a usage-only key acts for no person and reads no organization; a read scope does not write; `organizations.read` reads organizations without a person and nothing else: without it `403` whatever else the key holds, with it no person's route and no write, unknown, malformed and deleted ids `404`, and, on a database whose owner is neither superuser nor `BYPASSRLS`, another application's organization or account answers exactly like an unknown one, `operator-api.int-spec.ts`); an expired key answers `401` like a revoked one; a key is created only with the runtime scopes the admin credential may delegate (`admin.api-keys.grant.*`: beyond them, without `admin.api-keys.manage`, write from read, or a runtime scope carried directly → `403`); a member cannot raise their own role nor invite above it;
- **object level** (`app.int-spec.ts` → negative security suite, and → invitations for accepting one by its id: another account, the inviter included, gets exactly the answer of an unknown id, an unverified address is refused whatever the id, and a revoked, expired or used invitation attaches nobody): a person of another organization substituting organization A's identifiers on every person-scoped route gets `403` or `404`, A is left unchanged, an organization one cannot see answers exactly like an unknown one (status, code and message), and identifiers in bodies never widen access;
- **the person's own account** (`app.int-spec.ts` → account self-service, #404; `account-self-service.spec.ts`): the password, the email address and the deletion act on the session's account only, and a body naming another account is refused; without a session, with an unknown one or with a deleted account's, `401`; a key without `users.act`, no credential and the admin secret never reach them; a wrong current password answers `403` whatever the address asked for, is counted per account across the three routes and per visitor address, and locks; the other sessions end and the one used stays; a code is single use, expires, is spent after three attempts, is throttled, belongs to one account (another session gets `409` like without any pending change) and dies when the change is replaced, cancelled or the account deleted; an address taken when asking or between asking and verifying is refused and nothing changes; a blocked deletion lists what blocks and cascades nothing; an account without a password is refused before any count;
- **the person's sign-in methods** (`app.int-spec.ts` → OAuth → sign-in methods, #424; `sign-in-methods.spec.ts`; `identity-infrastructure.int-spec.ts`): the routes act on the session's account only (another person's session lists, links and unlinks nothing of it); without a session, with an unknown one, with a key without `users.act`, without a credential or with the admin secret they are refused; an account with a password links and unlinks only with it, a missing one is not counted, wrong ones are counted with the other account routes and lock; a link is completed only by the session and the account that started it (another account's session, another session of the same account and the sign-in callback are refused and leave the state to its owner, which then completes it), once, before it expires, and a sign-in's state never links; a link planted in another person's session links nothing to anybody; a cancelled link, an address the provider did not verify, a provider already linked, a provider disabled meanwhile and an identity that signs another account in link nothing, and the last one never says which account; two accounts linking one identity at once leave it to one at most; linking never changes the account's address, creates no account and opens no session; the only way to sign in is never unlinked, even by two requests at once, nor the password through this route; an account created by a provider sets a password by a reset, then unlinks;
- **two-factor authentication** (`app.int-spec.ts` → two-factor authentication, #432; `two-factor.spec.ts`; `totp.spec.ts`; `identity-infrastructure.int-spec.ts`): the RFC 6238 vectors, the three accepted time steps and nothing further; with two-factor on, a right password, a provider's return and a completed password reset open no session (none is written, the last sign-in date does not move) and answer a pending token, which is stored as a digest, is no session and no reset link, opens no route by itself, expires, is spent by its use, by five wrong codes and by the account's lock, and is held to its account (another person's code or recovery code opens nothing and costs them nothing); a code is accepted once, the same or an earlier one never again, by two requests at once neither; a recovery code is spent once, even by two requests at once, and regenerating replaces them all; wrong codes are counted per account across the second step, turning on and turning off, lock for 15 minutes even the right code and a recovery code, and per visitor address; attempts and a pending token's tries are counted before the check, so of a burst sent at once only the limit's number is checked; a reset sets the password and still needs the second step, and ends the sign-ins that waited; turning off needs the password and the second factor; the routes act on the session's account only, need `users.act` (the second step: `auth.flows`), a session and the visitor address, and refuse no credential and the admin secret; the admin's turn-off is an admin route only, audited, and tells the person; the secret is encrypted at rest and the recovery codes hashed; a suspended account is refused at both steps; an account without two-factor signs in exactly as before;
- **audit** (`admin-auth.int-spec.ts` → security audit log, `app.int-spec.ts` → authentication failures of people): a key creation is recorded as a delegation attributed from the token, a refused delegation and other admin operations with their scope, revocations, an admin refused for a missing scope without the route running; the log is append only and never holds the token or the key's secret; failures of the calling service and of people (wrong passwords, invalid sessions) are counted once each and recorded once per window beyond the threshold; an audit write blocked by a lock never holds the answer and leaves no late row;
- **instance identity**: the migration job, the API and the worker refuse another `INSTANCE_ID` (`instance-identity.int-spec.ts`, image acceptance).
- **Stripe adapter** (`stripe-billing-provider.spec.ts`, ADR-016): Stripe's states become Pilo's, a refused key is `ProviderCredentialsRejectedError` and a restricted key lacking reads is refused with every missing permission at once, the webhook endpoint is created for the translated events on the pinned API version (an address Stripe refuses is `WebhookUrlRejectedError`), only Stripe's error kind leaves the adapter, never its message, and a webhook verifies only with its configuration's signing secret. The API integration suite runs its billing scenarios against a fake Stripe intercepted at `fetch`.
- **catalog publication and tax handling** (`publication-and-tax.spec.ts`, `stripe-publication-and-tax.spec.ts`, `app.int-spec.ts` → catalog publication and tax handling, `billing-infrastructure.int-spec.ts`, ADR-023, #437): a publication repeated, or completed after it stopped halfway, leaves one product and one price at the provider; the mapping is recorded through the manual link's comparison, and a provider that answers something else leaves none; a batch goes on after one price fails and stops on a key lacking rights; a hand-linked price is never changed, replaced in place or withdrawn; the Checkout Session of each tax handling is the exact parameter set, in payment and subscription mode, with and without a trial and a coupon: `none` is, request for request, what was sent before, and `merchant_of_record` carries none of the parameters the provider documents as forbidden; `provider_tax` is refused when the provider says tax is not set up; a change of tax behaviour is refused or republishes, and leaves every existing subscription untouched and resolvable; revenue is recorded net of tax, for tax added to a price or included in it; the new tables show another application nothing and fail closed without one, row level security forced; the seven new admin routes refuse no credential, a wrong one, a runtime API key and a person's session.

Machine routes (usage events, credit reservations) act for any organization by design: their least privilege comes from runtime key scopes (`usage.write`, `usage.read`), and a usage key is further bound to its usage source.

## Upgrade tests

Every instance, self-hosted or hosted, is upgraded in place (ADR-015). From the first release on, every schema migration must be tested from the previous released version:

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

## Console tests

The console's tests (`apps/console/src/**/*.spec.{ts,tsx}`) are the `console` Vitest project and run with `pnpm test:unit`, in a browser-like environment (jsdom) with Testing Library. A test opens the whole console at an address (`src/testing/console.tsx`) and drives it as a person would, by labels, roles and words; the two APIs it calls sit behind `fetch`, in memory (`src/testing/backends.ts`): the instance's admin API, and a platform that follows `docs/CONSOLE_PLATFORM.md` to the letter.

They cover the cloud mode (ADR-022 § 3): each screen against every documented answer of the platform (success, each error code, a limit and its countdown, a platform out of reach), the flows from a first sign-up to an open application, sign-out on both sides, and that the password and the one-time token are sent where they belong and kept nowhere. They also prove that without `CONSOLE_PLATFORM_URL` the admins' sign-in is unchanged and none of the cloud screens is reachable.

They cover both modes of the console (ADR-022 § 8, `src/mode`, `src/pages/auth/self-hosted.spec.tsx`): in cloud mode the overview has no health of the instance, the instance-level addresses show the not-found page (the sign-in to a visitor), no password, first run or admin management is offered or asked of the instance, and no message names the instance in any language (`src/i18n/messages.spec.ts`); in self-hosted mode the health line, the first run, the password page, admin management and the instance's words are all there. The stub of the instance refuses the instance-level routes when it is operated, as the API does.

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
