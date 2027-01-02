# ADR-030 — Connecting an agent to a cloud application: admin keys made through the operator API

## Status

Accepted on 2027-01-02 with Issue #35. Amends ADR-024 § 6 (admin keys are managed from a console session only) for operated instances. Stays within ADR-013 § 6: the instance gains no authorization server. Concerns operated instances only (ADR-022); a self-hosted instance is unchanged.

## Context

An AI agent (Claude, or any client of the Model Context Protocol) can already administer one application through `sdks/mcp`. That server runs on the developer's machine and authenticates with an admin API key (ADR-024), which the developer creates in the console and pastes into the agent's configuration. Three problems follow:

- the secret passes through hands and files;
- the setup has to be done again on every machine;
- an agent hosted by its vendor (a connector on claude.ai, for example) has no local process to run it in.

MCP clients expect a remote server protected by OAuth 2.1, as the MCP authorization specification describes. The person clicks "Connect", authorizes in a browser window, and the client holds short tokens that it refreshes.

ADR-013 § 6 keeps the instance free of a general-purpose authorization server: no sign-in pages, no consent screens, no refresh tokens, no third-party clients. That remains right for the open core:

- a self-hosted instance does not have to carry that surface;
- on Pilo's cloud, developers already sign in to the platform (pilo.sh), not to the instance (ADR-022).

## Decision

### 1. The authorization server and the remote MCP server are the cloud's

The platform hosts both (pilo-cloud, private):

- the OAuth endpoints and their metadata;
- the authorization screen;
- the remote MCP endpoint and its tools.

pilo-cloud's design note describes them. An instance never sees an OAuth token, a client or a consent screen.

### 2. What the agent acts with on the instance: an admin API key

When a developer authorizes a client for one application, the platform asks the instance, through the operator API, for an **admin API key (ADR-024) for that developer**:

- **its application**: the one authorized;
- **its creator**: the principal of the developer (`externalId`), exactly as if they had created it in the console;
- **its scopes**: those the developer chose on the authorization screen. Read scopes are offered by default; write scopes only when the developer ticks them.
- **its name**: given by the platform, e.g. "Claude (connected through pilo.sh)". The console lists the key under that name.

Everything ADR-024 guarantees therefore holds without a new mechanism:

- the developer's role is read again at each request, and the key narrows or stops with it (§ 4);
- the same deny-list applies (§ 5): no admins, no admin keys, no creation or revocation of runtime keys, nothing instance-wide;
- the audit records "admin key `pak_…` (created by …)" (§ 7);
- the key is revocable in the console like any other.

### 3. Three operator routes

- `POST /v1/operator/applications/{applicationId}/principals/{externalId}/admin-keys`
  - Body: `{ name, scopes, grantId, expiresAt? }`.
  - The rules of § 3 of ADR-024 apply: each scope must be one the principal's role in the application holds now and one a key may hold, otherwise `403 INSUFFICIENT_SCOPE`.
  - `grantId` is an identifier the platform chooses for this authorization, unique per application. A second request with the same `grantId` answers `409` and creates nothing. This makes the exchange of an authorization code single-use without any storage on the platform.
  - Answers the key and its secret, once (`Cache-Control: no-store`).
- `GET /v1/operator/principals/{externalId}/admin-keys`
  - Lists the keys made this way for the principal, across their applications: id, application, name, scopes, `usableScopes`, status, `lastUsedAt`, `grantId`.
  - It never returns a secret.
- `DELETE /v1/operator/applications/{applicationId}/admin-keys/{id}`
  - Revokes the key, at once; the revocation is kept.
  - Only a key made through the operator: any other key of the application answers `404`, like an unknown one. The application is in the path because every key is read under its application's row level security; the listing gives it.

These routes live behind `OPERATOR_API_KEY` like the rest of the operator API: without that key they do not exist. They are audited:

- `admin_key.created` and `admin_key.revoked`;
- the operator as the actor, the principal as the subject;
- never a secret.

A key made by the operator is marked as such (`origin: operator`). The console shows it among the other keys and can revoke it; it cannot be made or listed through the operator API otherwise than above.

### 4. What does not change

- The console's own routes for admin keys stay session-only (ADR-024 § 6).
- Neither a key nor the admin secret ever makes, lists or revokes a key.
- The operator key opens nothing of the admin API (ADR-022 § 5). It makes a key; it never acts with it.
- No new credential type, audience, scope or table: one nullable `origin` column and one nullable `grant_id` column (unique per application) on `admin_api_keys`, in an additive migration.

## Consequences

- On Pilo's cloud, a developer connects an agent with one click and never handles a secret. They disconnect it from pilo.sh, or by revoking the key in the console; either ends it at the next request.
- The trust is the operator's.
  - Whoever holds `OPERATOR_API_KEY` can already open a console session for any principal (ADR-022 § 5). Making a key for a principal gives no more than that, and less: it is bounded by the role and by the deny-list.
  - The platform must make a key only after the developer authorized it on pilo.sh, signed in and with their second factor if they have one.
- Self-hosted users keep the local MCP server and an admin key they create themselves. A remote, OAuth-protected MCP server for self-hosted instances would need its own decision.

## Alternatives set aside

- **The authorization server in the instance** (the console as sign-in and consent screen). It would bring sign-in pages, consent screens, refresh tokens and third-party clients into the open core, against ADR-013 § 6, for a need that only the cloud has today.
- **A short-lived delegated token minted by the instance for each MCP call** (the token exchange of ADR-013 § 6). It would avoid a long-lived key. But it would add an issuer, a new credential and a per-request round trip, where an admin key already carries the role re-evaluation, the deny-list, the audit and the revocation.
- **Asking developers to paste an admin key into a hosted connector.** That is the problem this decision removes.
