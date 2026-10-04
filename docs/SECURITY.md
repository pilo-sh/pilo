# Platform — Security

## Security model

Platform handles:

- authentication context;
- organizations;
- memberships;
- permissions;
- billing;
- project ownership;
- multi-tenant data.

Security rules are part of correctness, not optional hardening.

## Authentication

Better Auth owns authentication mechanisms.

Platform must not reimplement password/session/OAuth logic inside business domains.

## Authorization

Platform owns business authorization.

Never trust a client-provided `organizationId`, `userId`, `role`, or ownership relation without authorization checks.

Use a validated business actor context.

Example:

```ts
type ActorContext = {
  userId: string
  organizationId: string
  membershipId: string
  role: string
}
```

## Multi-tenancy

Tenant boundary:

```text
organizationId
```

Every tenant-owned resource must be scoped to an organization.

Use PostgreSQL RLS as an additional isolation boundary.

Tenant-aware database operations use:

```sql
SET LOCAL app.organization_id = 'org_xxx';
```

Never disable RLS to simplify repository implementation.

## Cross-tenant operations

Any operation crossing tenant boundaries must be explicit and privileged.

Future admin/support capabilities must use dedicated use cases and auditing.

## Secrets

Never store secrets in:

- Git;
- logs;
- Docker images;
- committed config files.

Never log:

- passwords;
- access tokens;
- refresh tokens;
- private keys;
- service credentials.

## Instance credentials

Each instance has two kinds of credentials (ADR-007):

- the **admin secret** (`ADMIN_SECRET`), injected by Pilo at deployment, protects the admin API. It is rotated by redeploying the instance with a new secret;
- **API keys**, created through the admin API, protect the runtime API.

API keys:

- are high-entropy random secrets with a visible prefix (`sk_`);
- are returned once at creation and stored only as a SHA-256 hash (a slow hash is unnecessary for random keys);
- are compared through their hash, never in clear;
- can be revoked; revoked keys are kept for audit and always rejected;
- are never logged.

Network location is never sufficient trust: every request carries a credential, over TLS.

## Secrets configured at runtime

Secrets configured through the admin API (for example email provider credentials) are encrypted at rest with a key injected by Pilo, never returned by the API after creation, and never logged.

- Encryption: AES-256-GCM (`libs/shared/encryption`), a random IV per secret, stored as `enc:v1:…`.
- Key: `ENCRYPTION_KEY`, 32 random bytes in base64, one per instance, injected at deployment and never stored in the database.
- Losing the key makes stored secrets unreadable: they must be configured again. Key rotation (re-encryption with a new key) is not supported yet; the `v1` version prefix leaves room for it.
- Provider errors are reduced to a code (e.g. `EAUTH`, `ECONNECTION`) before leaving the adapter, so credentials never reach logs or responses.

## Webhooks

Webhook consumers must:

- verify provider signatures;
- reject invalid timestamps/signatures;
- be idempotent;
- tolerate duplicate delivery;
- log correlation IDs without logging sensitive payloads unnecessarily.

## Billing

Billing provider payloads are external input.

Validate all relevant fields.

Do not use provider state blindly as authorization state without mapping it into Platform's own subscription/entitlement model.

## Input validation

Validate all external boundaries:

- HTTP;
- webhooks;
- jobs;
- environment configuration;
- third-party payloads.

Validation does not replace domain invariants.

## Error handling

Do not expose:

- stack traces;
- SQL details;
- secrets;
- internal service credentials;
- unnecessary provider details.

Use stable error codes.

## Logging

Logs are structured and correlation-friendly.

Sensitive fields must be excluded or redacted.

## Database

Production DB access should be restricted with:

- TLS;
- private networking/firewalls where supported;
- least-privilege credentials;
- separate environment credentials.

## Dependency security

CI should support:

- dependency vulnerability scanning;
- container scanning;
- secret scanning.

Critical vulnerabilities may block production deployment.

## Security-sensitive changes

Require extra review for:

- authentication;
- authorization;
- RLS;
- billing;
- migrations affecting ownership;
- secret handling;
- service authentication;
- webhook verification.
