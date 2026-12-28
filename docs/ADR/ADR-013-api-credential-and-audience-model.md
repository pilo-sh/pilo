# ADR-013 — Platform API credential and audience model

## Status

Amended by ADR-015: the delegation issuer, delegated admin tokens and their transition (§§ 2, 3, 5, 6, 13) are withdrawn; admins are local accounts of the instance, signed in to its console. The code that still accepted delegated admin tokens, and the trust policy shipped with the release, were removed in #562: the admin API accepts no JWT. The rest stands. Accepted (Issue #72). Refines ADR-007 (admin secret and API keys) and ADR-003 (sessions). Documentation only: it defines the target, implementation is tracked below.

## Context

Platform's API is a public product contract (ADR-007). Its documentation can and should be public: an attacker is assumed to know every route, scope, format, error code and the authentication mechanism. Security must come from credentials and authorization, never from obscurity.

Today an instance has three credentials:

```text
/v1/admin/*                   ADMIN_SECRET          one static bearer secret for the whole admin API
/v1/*                         API key (sk_…)        random, shown once, SHA-256 at rest, revocable, lastUsedAt
routes acting for a person    API key + X-Session-Token (Better Auth session)
```

What already holds:
- end-user authentication;
- OAuth / OIDC with PKCE;
- the API key / user session split, which separates which application calls from which person it acts for;
- tenant authorization that never trusts `organizationId` or roles sent by the client;
- row level security as a second barrier;
- an API key never reaching the admin API.

What does not hold:
- **`ADMIN_SECRET` is a root token**: no caller identity, no permissions, no expiry, no `lastUsedAt`, no individual revocation, a single principal, no audit attribution, rotation only by redeploying the instance. It is also generated and injected by the deployer, so the deployment system holds the root of every customer's instance.
- **A runtime API key opens the whole runtime audience**: a worker that only reports usage can call everything the main backend can.
- **Session tokens are stored as issued** (Better Auth): a database compromise yields usable sessions.

Improving the admin secret (narrowing it to bootstrap and recovery, or having the instance generate a first admin credential claimed with a one-time token) still leaves a long-lived root credential per instance to distribute, store, rotate and recover. Administering an instance is a decision Pilo already makes: which person may administer which instance. Platform only needs a verifiable, short-lived proof of that decision.

## Decision

### 1. Audiences

Every route belongs to exactly one audience, and each audience accepts its own credentials only:

| Audience | Credential | Authorization |
| --- | --- | --- |
| Public (`/health/*`) | none | none |
| Anonymous product flows (sign-up, sign-in, password reset…) | runtime API key with the matching scope | rate limits |
| User flows | runtime API key with the matching scope **and** the person's session | domain authorization (memberships, permissions) and row level security |
| Machine runtime (usage events, reservations…) | runtime API key with the matching scope | scope and domain rules |
| Instance admin (`/v1/admin/*`) | **short-lived delegated access token** (§ 2) with the matching scope | per-action scope, default deny |

A credential of one audience is never accepted by another.

The two non-public kinds of credential answer different problems and stay separate:

```text
customer backend → Platform runtime     scoped sk_ API key (§ 4)          developer experience of the SaaS
Pilo Console   → Platform admin       short-lived delegated token (§ 2)  privileged administration boundary
```

### 2. The admin API is an OAuth resource server

```text
Platform's admin API accepts only short-lived access tokens, issued by a trusted
issuer for this instance, and verifies them locally.
There is no admin secret, no permanent admin credential, no admin bootstrap.
```

```text
browser ── Pilo session ──► Pilo Console BFF
                                 │  asks Pilo's authorization: may this person do X on this instance?
                                 ▼
                              Platform delegation issuer (Pilo)
                                 │  mints a short-lived access token, only for what was proven
                                 ▼
                              Platform instance
                                 verify signature (issuer keys), issuer, audience, lifetime, scope
                                 → execute → audit
```

- **`ADMIN_SECRET` is removed**, together with any root admin credential, admin bootstrap and recovery secret.
- **Who may administer which instance is not Platform's knowledge.** Users, projects, owners, teams and plans of the issuer's side never appear in Platform. Platform knows a trust policy (§ 3), its own instance identifier, and its scope catalog (§ 4).
- **Validation is local**: no call to the issuer per request, only key discovery (§ 3).
- **The token never reaches browser code**: the caller is a backend (Pilo's Console BFF) that obtains a token per operation or per short window.
- **No refresh token, no long-lived token**: an expired token is replaced by a new delegation.

### 3. Trust policy

Platform's engine stays generic (ADR-007: Platform knows nothing about Pilo). It trusts admin tokens through a **trust policy**:

```text
AdminTrustPolicy
├── issuer             exact issuer identifier
├── jwks source        where the issuer's keys are fetched (rotation by kid)
├── algorithms         accepted signature algorithms
├── audience           derived from the instance identifier
├── token profile      § 5, including the accepted principal shapes
└── scope namespace    admin.*
```

- **The policy is part of the distribution, not of the deployment.** Pilo's distribution of Platform ships its official policy (issuer `https://auth.pilo.io/platform`) inside the release, covered by the image digest and its signature. It is not an environment variable: the deployment system transports runtime material (instance identifier, endpoints, secrets) but never decides who may mint admin authority. Otherwise replacing a secret with a token would hand the same power back to the deployer through configuration.
- **What this protects, honestly**: an operator of the deployment system can no longer administer an instance through its API, nor make an instance trust another issuer without deploying an unregistered digest, which the registry and image signatures make visible. It does not make the deployer untrusted regarding data: it still injects database and encryption material. Removing raw secrets from that path is ADR-011's subject.
- **The token never chooses where keys come from.** Issuer, key source and algorithms come exclusively from the trust policy: a token's `jku`, `x5u` or `x5c` header, a key URL in its payload, or an issuer read from the token and trusted dynamically are ignored, and no outbound request ever follows them. A token can only designate, by `kid`, a key of the already trusted source.
- **Keys are discovered, never baked**: the instance fetches the issuer's JWKS from the policy's source, caches it, refetches on an unknown `kid` (rate limited), and keeps the cached keys while the issuer is briefly unreachable, up to a hard maximum stale age (1 hour) after the last successful refresh. Refreshing after a while and expiring after a maximum are distinct: past the maximum, the instance fails closed, so that a key the issuer withdrew after a compromise does not keep verifying tokens during a prolonged outage. It never fails open: without a valid key, admin requests are refused.
- **The issuer is distinct per trust domain**: the Platform delegation issuer signs with its own keys, separate from the keys of Control's access tokens and from the workload PKI (ADR-011). Compromising one never grants the others.
- **Development and tests** use a test policy with a local issuer, selected at build time for the workspace and test builds only. A production image accepts no other issuer, and the image acceptance checks it.
- **Platform's invariant: an instance identifier, once recorded as this instance's identity, is immutable.** The deployer transports it (`INSTANCE_ID`) but cannot change it:
  - the first migration job records it in the instance's database;
  - on every later start, the migration job, the API and the worker compare the configured value with the recorded one and fail closed, before serving any traffic, on a mismatch;
  - the identity is part of what Control verifies after a deployment.

  This guards against a configuration error or a mix-up silently changing which tokens an instance accepts. It does not guard against a deployer that deliberately rewrites the database, which the trust policy does not claim to remove either.
- **Restore and clone are different operations.** A restore brings an instance's backup back under the same identity. A clone (a backup of one instance becoming a new instance) is an explicit re-identification procedure, deferred and to be designed, because re-identifying touches audit, URLs, credentials and other data tied to the instance; setting another `INSTANCE_ID` on a restored database is never enough, it is refused.
- **Control's invariant: an instance identifier is globally unique and never reused after destruction**, so that no token minted for an old instance can target a new one. An isolated Platform cannot guarantee it; Control, which creates instance identifiers, does, and documents it on its side.

### 4. Admin scopes

Scopes are Platform's vocabulary, by admin area, each with a read variant:

```text
admin.catalog.read           admin.catalog.write              catalog, markets, offers, prices, groups
admin.billing.read           admin.billing.configure          provider and its credentials, billing settings, adapters
admin.subscriptions.read     admin.subscriptions.manage       subscriptions, purchases, webhook events
admin.identity.read          admin.identity.write             identity settings, OAuth providers, accounts, roles, permissions
admin.organizations.read     admin.organizations.write        organizations, organization and project settings
admin.api-keys.read          admin.api-keys.manage            runtime API keys
admin.usage.read             admin.usage.manage               meters, pricing versions, sources, usage settings
admin.content.read           admin.content.write              early access, contact
admin.email.read             admin.email.write                email settings, templates, test sends
admin.data.read              admin.data.write                 application data collections (ADR-014)
```

- Every admin route requires one scope; the exact route mapping is part of the implementation (#73) and of the default deny (§ 7).
- The issuer's side maps its own permissions (owner, member, plan…) to Platform scopes; Platform never sees them.
- A token carries the least it needs for the operation.
- **Delegation scopes.** Creating a runtime API key is a durable delegation issued from a short authorization, so it needs two dimensions:
  - the operation: `admin.api-keys.manage`;
  - for each runtime scope the key will hold, the matching delegation scope `admin.api-keys.grant.<runtime scope>` (e.g. `admin.api-keys.grant.usage.write`).

  Platform enforces `requested runtime scopes ⊆ scopes the token may delegate`, in the use case itself, so no caller bypasses the ceiling; otherwise `403`. It does not check which runtime scopes the person holds: it checks what the issuer explicitly allowed to delegate. The namespaces stay apart: a runtime scope (`usage.write`) in an admin token delegates nothing. Delegation scopes protect no route; they are derived one-to-one from the runtime catalog, and read never implies write. *Amended by ADR-014 § 5*: data scopes (`data.<collection>.read|write`) and their delegation scopes form a dynamic namespace recognized by grammar; the target instance checks at key creation that the collection exists and is not deprecated. Listing and revoking keys need no delegation scope. The transitional admin secret may delegate every runtime scope.

### 5. Token profile

Platform accepts a JWT access token (RFC 9068), under the OAuth security BCP (RFC 9700), only if:

- header `typ` is `at+jwt`;
- `alg` is in a closed list of asymmetric algorithms (`ES256`, `EdDSA`); never `none`, never a symmetric algorithm;
- the signature verifies with a key of the issuer's JWKS, selected by `kid`;
- `iss` equals the trust policy's issuer exactly;
- `aud` is a single value, exactly this instance's audience, `urn:pilo:platform:instance:<INSTANCE_ID>`: never a list, so that one token targets exactly one instance; the instance is targeted through `aud` only, never through a custom claim;
- `exp` and `iat` are present, the token is not expired, and its lifetime (`exp - iat`) is at most 10 minutes (the issuer normally issues 5 minutes), with a clock skew of at most 60 seconds;
- `sub`, `client_id` and `jti` are present, and the principal has one of the shapes the trust policy accepts:
  - **delegated**: `sub` is a person (an opaque identifier of the issuer's side), `client_id` the service that obtained the token, and `act.sub` (RFC 8693) the acting service, which must be that same service (`act.sub = client_id`), with no nested actor, e.g. the Console BFF acting for a person; a chain of actors would be a later, explicit profile;
  - **machine**: `sub` is a machine principal equal to `client_id`, without `act`, e.g. a future automation acting for no person; no actor is fabricated.

  Pilo's policy for version 1 accepts the delegated shape only; any other shape is refused;
- `scope` contains the scope the route requires.

Anything else is refused with `401` (no valid token) or `403` (valid token, missing scope), without revealing which check failed.

- Tokens travel only in the standard `Authorization: Bearer` header, never in a query string or a custom header, and are never logged: neither the token nor its signature appears in logs, errors or traces.
- The admin API is rate limited, and authentication failures are rate limited per caller address, like the runtime API.
- Nothing outside these standards is invented: no custom delegation header, signed payload or token format.

`jti` identifies the token in the audit; tokens are reusable during their short lifetime and Platform keeps no replay cache. Binding tokens to the caller (mTLS, RFC 8705, through ADR-011, or DPoP, RFC 9449) is a later step (§ 12).

### 6. Delegation issuer: Pilo's side

The issuer is Pilo's, outside this repository, and decided in Pilo's own architecture; its contract with Platform is `docs/STS_CONTRACT.md`. Platform relies on these invariants:

```text
Requested delegation ≠ granted delegation.
The issuer may only mint scopes proven by Pilo's authoritative authorization decision.

authenticated calling service + authenticated person + target instance + requested scopes  ≠  authority
Pilo's authorization decision for (person, instance)  →  maximum scopes
granted scopes  =  requested scopes ∩ maximum scopes
```

- The request (subject, instance, scopes) is an intention, not a proof. The authority comes from the authenticated person, the authenticated calling service, and Pilo's business authorization for that instance.
- In Platform's terms: **requested delegation is intent, not authority; the trusted issuer may mint only authority established by an authoritative authorization decision.** Platform sets the ceiling (maximum lifetime, the scope each route requires); the issuer sets its policy (normal lifetime, which proof suffices for which scope).
- The issuer verifies that decision against Pilo's source of truth; it does not own the user → project → instance relation.
- **No confused deputy**: the calling service can never merely assert a subject and an instance and obtain a token; the person's identity must be proven to the issuer (a Pilo session or token of that person), not stated by the service.
- **Narrow tokens per journey**: the Console requests the scopes of the current admin journey, never every `admin.*` scope; opening billing settings does not yield `admin.identity.write` or `admin.api-keys.manage`. A short-lived token is not enough if every token is a global administrator.
- Version 1 is a narrow internal token service (Token Exchange, RFC 8693, is the candidate), not a general authorization server: no login pages, consent screens, refresh tokens or third-party clients.
- Customer automation of the admin API, if needed later, goes through the same issuer (a machine client declared in Pilo), never through a Platform secret.

### 7. Default deny, declared per route

- Every route declares its audience and its required scope.
- An undeclared route is refused, and an architecture test fails the build if a controller route declares neither.
- Authentication (who calls) and authorization (what this credential, and this person, may do on this object) stay separate.
- An identifier supplied by the caller (organization, project, subscription…) never creates authority: each access checks the caller's authority on that object, with row level security as the second barrier.

### 8. Scoped runtime API keys

```text
ApiKey
├── identity (id, name, prefix)
├── scopes        e.g. auth.flows, users.act, projects.read, projects.write, usage.write, usage.read, billing.read, billing.manage,
│                 and data scopes of existing collections, data.<collection>.read|write (ADR-014 § 5)
├── expiresAt?    (optional: long-lived keys stay possible)
├── lastUsedAt
└── revokedAt
```

- A route requires one scope; a key without it is refused (403).
- Long-lived keys remain possible: forcing every SaaS on Pilo to deploy OAuth to call its own instance would be excessive. A stricter policy (expiry, narrow scopes) is available to those who want it.
- **Explicit scopes only**: a key holds only the scopes stored with it; no absent scope ever means "every scope". A key may receive every current scope, but enumerated and delegated (§ 4): it never gains a scope added to the catalog later. Platform being deployed nowhere when scopes arrived, no key from before them is kept (#83).
- **Amended with Issue #389 — `organizations.read`.** Every organization route acted for a signed-in person (`users.act` and their session), so an application's backend could not read an organization on its own, for example to resynchronize after missed events (ADR-018). Giving it a read-only admin access would have mixed the admin and runtime audiences (§ 1). A runtime scope is added instead, `organizations.read`: an organization, its members with their roles, its pending invitations, and the organizations of an account, with the key alone. It is read only. It has **routes of its own** (`/v1/directory/…`) rather than a second way into the person's routes: a route requires one scope (§ 7), and a route that answered both a person and a bare key would decide per request whose authority applies, which is what the declared scope exists to avoid. The key names its application, and row level security bounds what it reads. The runtime API has no publishable key; should one exist, it could not hold this scope.
- Runtime keys are created through the admin API (`admin.api-keys.manage` and the delegation scope of each runtime scope, § 4), so they too descend from a delegated decision and never exceed it.

### 9. Sessions at rest

Before paid production, session credentials are stored **hashed**, or protected by an equivalent defense, so that a database read does not yield usable sessions. Implemented (#75) by wrapping Better Auth's database adapter (ADR-003): every session read, write, update and deletion hashes the token (`sha256:<hex>`), the stored value is never accepted as a token, and existing sessions were hashed in place by a migration. The rest of the session model stays:
- opaque bearer tokens returned once, with PKCE for OAuth and single-use states;
- revocation on password reset;
- no Platform cookie: the customer's backend keeps the session in its own httpOnly cookie.

### 10. Audit

A security audit log records:
- admin operations: issuer, subject (`sub`), calling service (`client_id`), acting service (`act.sub`, when delegated), audience, `jti`, the required scope that authorized the operation, action and resource, request identifier, result, timestamp;
- runtime key lifecycle (creation, revocation, expiry), attributed the same way; a creation, being a durable delegation, records the requested and granted runtime scopes and the expiry;
- authentication failures beyond a threshold.

Platform records the subject as given, an identifier of the issuer's side: it never links it to the instance's own users. The log records no secret, no token and no credential value.

Implemented (#76): table `security_audit_events` (`libs/shared/audit`), append only (a trigger refuses updates and deletions); admin operations recorded by an interceptor after the guard, successes and failures alike, and authenticated admin credentials refused for a missing scope by the guard itself (`admin.access_denied`, with the missing scope); key creation (`api_key.created`: requested, delegable and granted scopes, expiry, key id) and revocation (`api_key.revoked`) named by the controller; authentication failures counted wherever they are refused (the guard, or the identity domain: wrong password or code, invalid session or reset token), apart for the calling service (per caller address) and the person (per visitor address), more than 20 within 10 minutes recorded once per window, after the answer. The audit is best-effort, not transactional, and bounded so that its failure never weighs on Platform: admission (at most 8 writes in flight, beyond dropped), its own one-connection pool with a bounded wait, no write once its caller gave up, lock and statement timeouts in the database, and at most 16 authentication failures counted at once. A lost event is logged, and the answer never waits on a blocked audit nor changes because of it. A key's expiry is recorded at its creation: expiring is passive, and using an expired key is an authentication failure.

### 11. Negative security test suite

A permanent suite attacks the API as an outsider would.

Authentication (`401`):
- a missing or malformed token;
- a wrong issuer, a wrong audience, a token minted for another instance;
- an expired token, an `iat` in the future, a lifetime above the maximum;
- a wrong `typ`, `alg: none`, a symmetric algorithm;
- an unknown `kid`, a bad signature;
- a token signed by a key published at an attacker-controlled `jku` or `x5u`, with no outbound request to that URL;
- a subject, client or actor outside the accepted principal shapes;
- a runtime key or a user session on the admin API; an admin token on the runtime API;
- a revoked or expired runtime key;
- an instance whose configured identifier differs from its recorded one refuses to start.

Function-level authorization (`403`):
- a valid token missing the route's scope (`admin.billing.read` calling a billing configuration route);
- a credential trying to grant more than it may (an admin token creating a runtime key with a scope it has no delegation scope for; a runtime scope carried directly in an admin token; read implying write).

Object-level authorization (BOLA):
- a member of one organization reaching another organization's projects, subscriptions, credits, invitations, billing or usage by identifier substitution;
- identifiers sent in bodies or queries never widening access.

It runs in CI; each new route adds its cases.

### 12. Later, not now

- Sender-constrained admin tokens: mTLS (RFC 8705, through ADR-011) or DPoP (RFC 9449).
- A break-glass path, if ever needed, is another cryptographic authority: a separate issuer with its own keys, kept offline and heavily protected, minting narrow emergency scopes under strong audit. Never a resurrected admin secret.
- For end users: MFA and step-up authentication for high-impact actions, session and device management, enterprise SSO (generic OIDC already exists), SCIM.

### 13. Transition and gate

- `ADMIN_SECRET` keeps working until the delegation issuer exists, then it is removed: the variable disappears from the runtime contract; an instance that still receives it ignores it and reports it at startup, so that a forgotten secret is noticed without breaking the upgrade.
- Instances deployed before that receive their trust policy with the release that removes `ADMIN_SECRET`; their first migration job under `INSTANCE_ID` records their identity. Admin tokens are never stored, so nothing else is migrated.

Before Platform's documentation is presented as its production security posture, and before the first paying customer:
- the admin API accepts delegated tokens only, `ADMIN_SECRET` is removed;
- runtime key scopes;
- default deny per route;
- sessions at rest;
- the audit of § 10;
- the negative suite of § 11.

## Rejected alternatives

- **Keeping `ADMIN_SECRET` as the admin credential**: a single static root token without identity, permission, expiry or attribution, held by the deployer.
- **`ADMIN_SECRET` narrowed to bootstrap and recovery, plus permanent admin service credentials**: still a root credential per instance, and long-lived admin credentials to distribute, store, rotate and recover.
- **An admin credential generated by the instance and claimed once with a bootstrap token**: removes the secret from the deployer, but keeps a permanent root credential stored by Pilo for every instance.
- **Keeping a root admin secret as a fallback in case the issuer is unavailable**: it would restore exactly the root credential this decision removes.
- **A trusted issuer configured by environment variable**: lets the deployment system choose who mints admin authority.
- **A general-purpose authorization server for version 1**: more surface than one narrow delegation service needs.
- **Requiring OAuth for runtime callers**: excessive for a SaaS's own backend; scoped keys with optional expiry give least privilege without it.
- **Security by obscurity** (undocumented routes, hidden scopes): rejected by principle.

## Tracking

- #73 the admin API as an OAuth resource server: trust policy, token validation, admin scopes, removal of `ADMIN_SECRET`;
- #74 runtime API key scopes and optional expiry;
- #75 session credentials hashed at rest;
- #76 security audit log;
- #77 default deny per route and the negative security test suite;
- the delegation issuer itself is tracked on Pilo's side.

## Consequences

- Admin access depends on Pilo's delegation issuer: if it is unavailable, no new admin token is issued and the instance cannot be administered until it recovers; runtime traffic is unaffected. This is accepted for a managed product, whose Console depends on Pilo anyway, and is preferred to keeping a permanent root credential as a fallback.
- Platform makes one outbound call outside the request path: the issuer's key discovery. It is not a customer system (rule 15) and returns only public keys.
- The runtime contract gains `INSTANCE_ID`, immutable once recorded, and, after the transition, loses `ADMIN_SECRET`.
- Every route gains a scope declaration; the OpenAPI contract documents the admin token scheme and the scopes.
- `docs/SECURITY.md`, `docs/API.md` and ADR-007 describe the audiences of § 1 as the target.
