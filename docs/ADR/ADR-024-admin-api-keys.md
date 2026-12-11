# ADR-024 — Admin API keys: per application, scoped, revocable

## Status

Accepted with Issue #449. Amends ADR-015 § 4 ("there are no admin API keys in version 1"). Builds on ADR-013 (credentials and audiences) and ADR-022 §§ 8–9 (several applications per operated instance, roles through groups). Keeps `ADMIN_SECRET` and the transitional delegated admin token (ADR-015 § 5) unchanged.

## Context

The admin API serves the console only: every admin route requires a console session. Tools that act for a developer outside a browser (the MCP server, the CLI, a CI job publishing the catalog) have nothing to present but `ADMIN_SECRET`, which exists on a self-hosted instance only, acts for the default application only, and holds every scope. On an operated instance (Pilo's cloud) a developer has no way at all to script their application's administration.

## Decision

### 1. An admin API key belongs to one application

- An owner or admin of an application creates it **from a console session**, for that application. It is application-owned like a runtime API key (`admin_api_keys`, row level security forced, the same "presented by hash" policy for authentication).
- It is a bearer credential of the **admin audience only**. The runtime API, the operator API and the console's session routes never read it; a runtime key (`sk_…`) never opens the admin API.
- It acts for **its own application only**. Without `x-pilo-application`, that application applies. A request naming another application answers `401 UNAUTHENTICATED`, exactly like an unknown key: a key does not tell which applications exist. Self-hosted and operated instances behave the same.

### 2. Format and storage

- `pak_` followed by 40 Crockford base32 characters (200 random bits), the length of a runtime key. The distinct prefix lets a secret scanner tell an admin key from a runtime key (`sk_`).
- Shown once, in the creation response (`Cache-Control: no-store`). Stored as its SHA-256 digest only; after the lookup by digest the stored value is compared again in constant time.
- Its first 12 characters (`pak_` + 8) are kept in clear as its visible prefix, for listings and the audit log. Its id is `adk_…`.
- `lastUsedAt` is refreshed at most every five minutes, like a runtime key.

### 3. Scopes, bounded by the creator's role

- Creation takes a name, an explicit subset of admin scopes and an optional expiry in the future. Without `scopes`, the key holds the **read scopes** its creator's role gives (`*.read`).
- Each requested scope must be one the creator's role in the application holds (`ADMIN_ROLE_SCOPES`, from the existing abilities: no new table), and one a key may hold at all (§ 5). Otherwise `403 INSUFFICIENT_SCOPE`, and nothing is created.
- The admin key area (`admin.admin-keys.read`, `admin.admin-keys.manage`) and the audit log (`admin.audit.read`) belong to owners and admins, never read-only admins.

### 4. Evaluated at each request

- The creator's role is read **at each request**, with the same group-aware read that gives a console session its role (ADR-022 § 9): a direct membership, or a membership of the application's group.
- The key may use **its scopes within what that role allows now**. A demoted creator narrows the key at the next request; a role given back widens it again, up to the key's own scopes, which never change.
- A creator with **no role in the application** makes the key unusable (`401`, like an unknown key). A creator removed from the instance leaves the key naming nobody (`created_by` set to null), refused, and still listed for the audit.
- The listing shows, for each key, what it may use now (`usableScopes`) and its `status`: `active`, `expired`, `revoked`, or `creator_removed`.

### 5. What a key never opens (deny-list)

Checked in the guard, before the route's scope, whatever the key holds (a row changed by hand included). Each refusal answers `403 ADMIN_KEY_NOT_ALLOWED` and is recorded as `admin.access_denied`:

- a route about the **instance as a whole** (`@InstanceLevel`, ADR-022 § 8), e.g. `PUT /v1/admin/webhooks/settings`;
- **managing the application's admins**: any route requiring `admin.admins.read` or `admin.admins.manage` (`/v1/admin/admins*`);
- **the admin keys**: any route requiring `admin.admin-keys.*` (these routes are session-only anyway, § 6);
- **creating or revoking runtime API keys**: any route requiring `admin.api-keys.manage`, as its own scope or an additional one (`POST /v1/admin/api-keys`, `DELETE /v1/admin/api-keys/{id}`). Listing them (`GET`, `admin.api-keys.read`) stays open: it shows no secret.

A key holds no delegation scope (`admin.api-keys.grant.*`) either. The list of refused routes is pinned by a test (`route-declarations.spec.ts`).

### 6. Managing keys: a console session only

`POST`, `GET /v1/admin/admin-keys` and `DELETE /v1/admin/admin-keys/{id}` are **session-only** (`@AdminSessionOnly`): the guard reads no bearer credential there, neither an admin key, `ADMIN_SECRET` nor the delegated token. Their OpenAPI security names the session scheme only, so the MCP generator leaves them out. Revoking is immediate and kept: a revoked key stays listed with its date.

### 7. Audit

- A key is recorded as its own actor: credential `admin_key`, `actor` its prefix, `token_id` its id, `subject` its creator ("admin key `pak_…` (created by `adm_…`)"). Creating and revoking a key are recorded as `admin_key.created` and `admin_key.revoked`, with the scopes granted; never a secret.
- Each audit event now records the application it acted for (`request_application_id`, null for what concerns the instance: operator operations, sign-ins). The column is deliberately not `application_id`: the audit log is append-only and outlives a deleted application, so it stays outside row level security and the application purge.

### 8. Reading the audit log

`GET /v1/admin/audit-log` lists the application's events, newest first, paginated like every list (`limit`, `cursor`), with filters `actor` (an admin id: their own operations and their keys'; or a key id), `event`, `action`, and a time range `from` (inclusive) and `to` (exclusive). It requires `admin.audit.read`, held by owners and admins, and an admin key may hold it. Events recorded before this change carry no application and are not listed. An application's events carry admin ids, key prefixes, request paths and operation details; no secret, password, token or email is recorded in them (sign-ins, which carry an email, concern the instance and have no application).

### 9. Rate limiting

As for runtime keys: an unknown, revoked, expired or foreign key answers `401` and counts in the authentication failures of the calling address (`AuthenticationFailures`). There is no request throttle per key.

## Consequences

- The MCP server and the CLI authenticate with an admin key, on any instance, self-hosted or operated; the "local instance only" restriction is lifted. The OpenAPI `admin-token` scheme documents both bearer forms, so the generator needs no change.
- A leaked key is bounded three ways: its own scopes, its creator's role now, and the deny-list. Revoking it, removing its creator's role, or letting it expire stops it at the next request.
- Nothing changes for `ADMIN_SECRET` and the delegated admin token.
