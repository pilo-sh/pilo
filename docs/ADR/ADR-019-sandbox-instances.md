# ADR-019 — Sandbox and production are separate instances

## Status

Accepted with Issue #120. Builds on ADR-007 (one deployment per customer) and ADR-015 (a self-hosted single application).

## Context

A SaaS wants to try offers, prices, emails, API keys and test payments without touching its live customers, then go live. Competitors offer either a test mode inside one account (Stripe, RevenueCat's sandbox data) or separate environments (Kinde).

Platform holds every business table of an instance: organizations, accounts, catalog, usage and billing. A test mode inside one instance would split each of them, and every query would carry the mode. Since ADR-016, a connection also knows whether its Stripe key is live or test, so test and live payments could mix in one database without anyone choosing it.

## Decision

1. **Sandbox and production are two Platform instances.** Each has its own database, catalog, admins, API keys, users and provider keys. Nothing is shared and nothing is copied between them automatically. There is no test mode inside an instance.
2. **Where a sandbox runs is not Platform's concern.** Pilo may host sandboxes on its own domain, and a self-hosted developer may run one locally. Platform still knows no hostname (principle 9).
3. **An instance declares its environment:** `PLATFORM_ENVIRONMENT=production | sandbox`.
   - It defaults to `production`. The example `.env` and the local `docker compose` set `sandbox`.
   - A production instance refuses a provider's test key, and a sandbox refuses a live key, with `422 PROVIDER_MODE_MISMATCH` before the key is saved. Test payments therefore never count as revenue, and a sandbox never charges a real card.
   - The admin API exposes the environment. The console shows a permanent **Sandbox** banner on a sandbox and nothing on production.
4. **Going live is reconfiguring, not promoting.** The catalog, settings and emails of the production instance are set through its own admin API. A catalog export and import between instances may come later, as its own decision.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| Separate instances (chosen) | nothing in the domains changes; test data never reaches live tables; fits one deployment per customer | two instances to configure; no promotion yet |
| A test mode inside one instance | one console, one switch | every table and query carries the mode; a missed filter mixes test and live data |
| Nothing declared, the key's mode decides | no setting | a test key in production silently takes no real payment; a live key in a sandbox charges real cards |

## Consequences

- Config gains `PLATFORM_ENVIRONMENT`. The billing configuration use case checks the key's mode against it. A new error code, `PROVIDER_MODE_MISMATCH`.
- DEPLOY.md documents the variable, and API.md the environment read and the new code. The console gains its Sandbox banner.
- #120 is closed by this decision once implemented.
