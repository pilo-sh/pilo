# ADR-015 — Self-hostable Platform: one application per instance, with its console

## Status

Accepted with Issue #109 (vision note: `docs/VISION.md`). Supersedes ADR-007 (generic product per instance). Amends ADR-012 (deployment boundary) and ADR-013 (credentials and audiences). Withdraws ADR-014 (application data).

**Note (2026-12-06):** the project is renamed Pilo (#300). "Platform" below is Pilo, and "Pilo Cloud" is Pilo's hosted offer.

**Note (2026-12-09):** ADR-022 amends § 3 and § 4: an instance serves several applications in Pilo's cloud (one when self-hosted), and the hosted offer is a private platform behind the console's cloud mode.

**Note (2026-12-11):** ADR-024 amends § 4: an owner or admin creates admin API keys for one application, scoped, revocable, and bounded by their role at each request.

## Context

ADR-007 made Platform a product that Pilo deploys and operates as one dedicated instance per customer, and ADR-012 gave every deployment to Pilo Control. Most of the recent complexity followed from that model:

- **A central console administering N remote instances.** This required a delegation issuer (the STS), delegated admin tokens verified against a remote key set, a trust policy shipped with each release, and `ins_pilo`, the instance Pilo itself runs on, where operators are proven (ADR-013 §§ 2, 3, 5, 6).
- **Generic application data** (ADR-014), designed largely so that `ins_pilo` could hold its instances.
- **Billing outside the process.** The `billing-stripe` image, its protocol, and mTLS between workloads (ADR-010, ADR-011). Two issues are blocked on Control's contracts.
- **A dependency on Control** for every deployment.

None of it serves the target customers: indie developers and startups building a SaaS. For them, an instance someone deploys on their behalf is too heavy to sell and to operate. The first customers are our own products: Pilo, Example, sample-app and example.

The admin console built so far (console-app) has never reached a Platform instance: every admin screen ran on demo data, because the delegated tokens it needed were never issued.

## Decision

### 1. One instance is one application

A Platform instance serves exactly one application: one product, its users, its organizations and its configuration.

- Platform has no tenant level above organizations. Multi-tenancy across applications never enters the domain.
- Hosting four products means running four instances.

### 2. One image holds the API, the worker and the console

The release stays one immutable image, run as `api`, `worker` and the one-shot `migration`.

- The API also serves the admin console. The console is a single-page app built to static files, under `/console/` (Issue #107).
- The console administers its own instance only. It talks to the API over HTTP on its own origin, and imports no Platform package.
- Domains are configuration, never code:
  - the runtime API on one host;
  - the console, with the admin API, on another (`CONSOLE_HOST`), or both on one host.

### 3. Two ways to run it, one code base

- **Self-hosted.** The developer runs the image with their PostgreSQL, on any infrastructure. A `docker compose` file and an installation guide make this the default path.
- **Pilo Cloud, later.** A separate layer outside this repository. It handles developer accounts, application creation, routing and developers' billing, and runs instances of the same image. The first shape is one container and one database per application, on a shared PostgreSQL cluster.
- **Enterprise isolation:** a dedicated cluster, with the same image.

What Platform guarantees to stay runnable that way is already its rule:

- no provider-specific code;
- no fixed host name;
- backward-compatible migrations;
- configuration injected at runtime;
- the application role is never a superuser.

### 4. Admin access is local to the instance

- **Admins are local accounts** of the instance, separate from the application's users. Each has a role (owner, admin, read-only), and each role holds a set of admin scopes (ADR-013 § 4).
- **They sign in to the console.** The session is a cookie on the console's host, with CSRF protection.
- **The admin API serves the console only.** It is not a public API, and there are no admin API keys in version 1. Exporting and importing configuration may come later.
- **First run.** While no admin exists, the console offers to create the owner account. Doing so requires a one-time setup token, which the API writes to its logs at start. Whoever reaches the instance first cannot claim it.
- **Backends are unchanged.** The application's backends keep using the runtime API with scoped keys (ADR-013 § 8).

### 5. What is withdrawn

- **Delegation:**
  - the delegation issuer and the delegated admin tokens: the token profile, the trust policy and the remote key set (ADR-013 §§ 2, 3, 5, 6);
  - the transition through `ADMIN_SECRET` (ADR-013 § 13);
  - `docs/STS_CONTRACT.md` and `ins_pilo`.
- **Generic application data (ADR-014):** the `data` domain is removed. A Supabase-like data layer is not Platform's product.
- **The instance identity as a token audience.** `INSTANCE_ID` stays only if another use remains for it, decided in the removal issue.

Each removal is its own issue and pull request. Platform is deployed nowhere, so nothing needs a migration path.

### 6. What is kept

- **From ADR-012:** Platform never deploys itself, and holds no provider or host concept. Control is no longer required: any operator runs the image against the runtime contract (`docs/DEPLOY.md`).
- **From ADR-013:**
  - the separation of the runtime and admin audiences;
  - admin scopes;
  - default deny, declared per route;
  - scoped runtime keys;
  - sessions at rest;
  - the audit;
  - the negative security suite.

### 7. Not decided here

- **Billing outside the process** (ADR-010, ADR-011): whether the Stripe adapter returns into the process, so that self-hosting stays a single image. Settled by ADR-016: it does.
- **The license:** open source or source-available. It also governs the Trame blocks copied into the console.
- **Pilo Cloud's design and pricing:** outlined in the vision note only.

## Consequences

- Platform becomes a product a developer can run alone. The console is part of it and is reviewed, tested and released with the API.
- The admin authentication path gets simpler: no issuer, no remote keys, no cross-instance identity.
- Work blocked on Control's contracts (#67, #68) loses its reason to exist, unless the billing decision (§ 7) keeps the adapter separate.
- A future Pilo Cloud is built around Platform and does not change it. If shared compute across applications ever becomes necessary, it will need its own decision.
