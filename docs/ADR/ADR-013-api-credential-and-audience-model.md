# ADR-013 — Platform API credential and audience model

## Status

Accepted (Issue #72). Refines ADR-007 (admin secret and API keys) and ADR-003 (sessions). Documentation only: it defines the target, implementation is tracked below.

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
- **`ADMIN_SECRET` is a root token**: no caller identity, no permissions, no expiry, no `lastUsedAt`, no individual revocation, a single principal, no audit attribution, rotation only by redeploying the instance.
- **A runtime API key opens the whole runtime audience**: a worker that only reports usage can call everything the main backend can.
- **Session tokens are stored as issued** (Better Auth): a database compromise yields usable sessions.

## Decision

### 1. Audiences

Every route belongs to exactly one audience, and each audience accepts its own credentials only:

| Audience | Credential | Authorization |
| --- | --- | --- |
| Public (`/health/*`) | none | none |
| Anonymous product flows (sign-up, sign-in, password reset…) | runtime API key with the matching scope | rate limits |
| User flows | runtime API key with the matching scope **and** the person's session | domain authorization (memberships, permissions) and row level security |
| Machine runtime (usage events, reservations…) | runtime API key with the matching scope | scope and domain rules |
| Instance admin (`/v1/admin/*`) | **admin service credential** with the matching permission | per-action permission, default deny |
| Bootstrap / recovery | `ADMIN_SECRET` | admin credential management only (§ 2) |

A credential of one audience is never accepted by another.

### 2. `ADMIN_SECRET` is a bootstrap and recovery credential

```text
ADMIN_SECRET is a bootstrap credential, not the normal production identity of an admin caller.
```

- It may only manage admin service credentials: create the first one, list, revoke. That is how Pilo, or a founder recovering access, regains control.
- It can no longer call the rest of the admin API.
- Every use is recorded in the audit log, distinctly.
- It stays injected by Pilo, compared in constant time and never logged.
- Rotating it still means redeploying the instance, which is acceptable for a recovery credential.

### 3. Admin service credentials

One credential per admin caller: Pilo Console's BFF, a customer's automation, a support operation.

```text
AdminServiceCredential
├── id, name
├── secret hash (random secret, distinct prefix from runtime keys, shown once)
├── permissions (admin permission catalog)
├── createdAt, expiresAt?, lastUsedAt, revokedAt
└── createdBy (the credential or the bootstrap that created it)
```

- **Permissions** come from a catalog by admin area, each with a read variant:
  - `catalog.write`;
  - `billing.configure`, which includes provider credentials;
  - `api-keys.manage`;
  - `organizations.admin`;
  - `settings.write`;
  - `usage.admin`;
  - `credentials.manage`.

  A credential holds the least it needs.
- Optional expiry; individual revocation; `lastUsedAt`.
- Every admin operation is attributed to its credential in the audit log.

### 4. Scoped runtime API keys

```text
ApiKey
├── identity (id, name, prefix)
├── scopes        e.g. auth.flows, users.act, projects.read, projects.write, usage.write, usage.read, billing.read, billing.manage
├── expiresAt?    (optional: long-lived keys stay possible)
├── lastUsedAt
└── revokedAt
```

- A route requires one scope; a key without it is refused (403).
- Long-lived keys remain possible: forcing every SaaS on Pilo to deploy OAuth to call its own instance would be excessive. A stricter policy (expiry, narrow scopes) is available to those who want it.
- **Compatibility**: keys created before scopes hold every runtime scope, and are flagged as such so that they can be replaced. No behavior changes for existing callers until they do.

### 5. Default deny, declared per route

- Every route declares its audience and its required scope or permission.
- An undeclared route is refused, and an architecture test fails the build if a controller route declares neither.
- Authentication (who calls) and authorization (what this credential, and this person, may do on this object) stay separate.
- An identifier supplied by the caller (organization, project, subscription…) never creates authority: each access checks the caller's authority on that object, with row level security as the second barrier.

### 6. Sessions at rest

Before paid production, session credentials are stored **hashed**, or protected by an equivalent defense, so that a database read does not yield usable sessions. How Better Auth (ADR-003) supports it is an implementation question: a storage hook hashing the token, or a session format verified against a hash. The rest of the session model stays:
- opaque bearer tokens returned once, with PKCE for OAuth and single-use states;
- revocation on password reset;
- no Platform cookie: the customer's backend keeps the session in its own httpOnly cookie.

### 7. Audit

A security audit log records, with the credential (and person) responsible:
- admin operations;
- use of `ADMIN_SECRET`;
- credential and key lifecycle (creation, revocation, expiry);
- authentication failures beyond a threshold.

It records no secret and no credential value.

### 8. Negative security test suite

A permanent suite attacks the API as an outsider would.

Authentication:
- a missing, wrong, revoked or expired credential;
- a credential of another audience: a runtime key on admin, an admin credential on runtime;
- `ADMIN_SECRET` outside credential management.

Function-level authorization:
- a scope or permission that is missing;
- a credential trying to grant itself more.

Object-level authorization (BOLA):
- a member of one organization reaching another organization's projects, subscriptions, credits, invitations, billing or usage by identifier substitution;
- identifiers sent in bodies or queries never widening access.

It runs in CI; each new route adds its cases.

### 9. Later, not now

- **Federated admin access tokens**: OAuth access tokens (RFC 9068, under RFC 9700) issued by Pilo's authorization authority, sender-constrained through ADR-011's mTLS (RFC 8705) or DPoP (RFC 9449), as an additional admin credential type for Pilo's Console. This aligns with Control's access-token profile (Control ADR-014), so Pilo's ecosystem keeps one profile; Platform does not depend on it to function.
- For end users: MFA and step-up authentication for high-impact actions, session and device management, enterprise SSO (generic OIDC already exists), SCIM.

### 10. Gate

Before Platform's documentation is presented as its production security posture, and before the first paying customer:
- admin service credentials;
- `ADMIN_SECRET` limited to bootstrap and recovery;
- runtime key scopes;
- default deny per route;
- sessions at rest;
- the audit of § 7;
- the negative suite of § 8.

## Rejected alternatives

- **Keeping `ADMIN_SECRET` as the admin credential**: a single static root token without identity, permission, expiry or attribution.
- **One admin credential shared by all admin callers**: no least privilege, no individual revocation, no attribution.
- **Requiring OAuth for runtime callers**: excessive for a SaaS's own backend; scoped keys with optional expiry give least privilege without it.
- **Making admin access depend only on an external authorization server**: an instance must stay administrable on its own; federation is additive (§ 9).
- **Security by obscurity** (undocumented routes, hidden scopes): rejected by principle.

## Tracking

- #73 admin service credentials, and `ADMIN_SECRET` limited to bootstrap and recovery;
- #74 runtime API key scopes and optional expiry;
- #75 session credentials hashed at rest;
- #76 security audit log;
- #77 default deny per route and the negative security test suite.

## Consequences

- New admin routes to manage admin credentials, and a migration (additive: new tables and columns; existing keys get every runtime scope).
- Every route gains a scope or permission declaration; the OpenAPI contract documents them.
- Pilo's Console BFF receives an admin service credential with the permissions it needs, created through the bootstrap, instead of using `ADMIN_SECRET`.
- `docs/SECURITY.md` and `docs/API.md` describe the audiences of § 1 as the target.
