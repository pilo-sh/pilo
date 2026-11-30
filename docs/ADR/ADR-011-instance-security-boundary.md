# ADR-011 — Instance security boundary

## Status

Accepted (Issue #61). Completes ADR-010 (§ 5, credential levels) and ADR-012 (deferred decisions 2–4). Documentation only: it defines the production target, not its implementation.

**Amended by ADR-016:** the billing adapter runs in the Platform process. What this ADR decides about the adapter (workload identity, mTLS, `credentialRef` and the secret store, Control's responsibilities towards the adapter) no longer applies; provider secrets stay with Platform, encrypted with `ENCRYPTION_KEY`.

## Context

Pilo now handles the data, subscriptions, API keys and payment credentials of real SaaS. The first boundary to secure exists and has been exercised against the real Stripe sandbox:

```text
Platform 0.1.1 ──billing-provider/v1──▶ billing-stripe 0.1.1 ──▶ Stripe
```

How it works today (**level 1**, ADR-010 § 5):

```text
Platform stores the Stripe credentials, encrypted with ENCRYPTION_KEY
  → decrypts them for each provider operation
  → HTTP on the instance's private network, authenticated by a bearer secret per instance and per adapter
  → sends apiSecret and webhookSecret with every operation (checkout, renewal, webhook verification…)
  → billing-stripe uses them and forgets them
```

Level 1 isolates the provider SDK and the adapter's release cycle. It does not protect the secret:
- a full compromise of Platform (process, database plus `ENCRYPTION_KEY`) yields every provider credential;
- an authenticated private channel is not a confidential one;
- the bearer secret is a static shared secret.

It was accepted for the extraction and for tests, not for the first paying customer.

## Decision

### 1. Trust boundaries

| Party | Trusted for | Never trusted with |
| --- | --- | --- |
| Pilo Control | composing, deploying and running the instance; workload identities; connectivity; secret-store access policies | SaaS business credentials (provider keys, webhook secrets), business configuration |
| Platform (`api`, `worker`, `migration`) | business state and workflows, including « configure Stripe » and the `credentialRef` of each configuration | durable custody of provider credentials (target) |
| Provider adapter (`billing-stripe`) | provider operations, reading its own provider credentials | Platform's database, any other component's secrets, public traffic |
| Secret store | durable custody of provider credentials, access by workload identity | business decisions |
| PostgreSQL | Platform's data under row level security, a non-superuser runtime role | provider credentials (target) |
| Console / Pilo BFF | the founder's journeys over TLS, orchestration of Control and Platform | durable copies of secrets |
| The customer's backend | runtime API with its API keys | admin API |
| Provider webhooks | nothing until verified: an unverified event never enters the inbox | — |

### 2. Workload identity

Platform and each component of an instance have **distinct technical identities**, issued for that instance only:

```text
instance ins_123
├── platform        workload identity A
└── billing-stripe  workload identity B
```

- No identity is shared between components or reused across instances; there is no universal `INSTANCE_COMPONENT_SECRET`.
- Control provisions and delivers these identities (ADR-012). They are technical: they say which workload is speaking, never which Stripe account it may use.

### 3. Transport: confidential and mutually authenticated

The private network is not a security boundary. Every call between Platform and a component is **encrypted and mutually authenticated**. **mTLS is the reference mechanism**, with certificates bound to the workload identities.

Whatever the PKI, the channel guarantees:
- confidentiality;
- server identity;
- client identity;
- rotation;
- revocation;
- expiry.

A connection whose identity is invalid is rejected before any protocol message. The bearer secret of level 1 is transitional, never the production model.

### 4. Provider secret custody: `credentialRef`

Platform's business state holds a reference, never the secret:

```text
providerConfiguration
├── provider = stripe
├── externalAccountId
└── credentialRef = opaque reference      (no apiSecret or webhookSecret, not even encrypted)
```

```text
Platform ──credentialRef──▶ billing-stripe ──▶ secret store ──▶ Stripe credentials
```

- Only the adapter of that provider, through its workload identity, may read the credentials behind its `credentialRef`.
- `credentialRef` is billing data in Platform's domain, meaningless to Control.
- A provider secret appears in none of these: Platform's database, Control, the InstanceSpec, environment variables, logs, release metadata, images.

### 5. How a secret enters the system

Platform keeps the business workflow (« configure Stripe »), not the custody:

```text
Founder → Console ──TLS──▶ Platform configuration API
  raw credentials exist only transiently, in memory
  ──confidential, authenticated component channel──▶ billing-stripe
     verifies them with the provider (account, rights)
     stores them in the secret store
     returns a credentialRef
  Platform persists the credentialRef only
```

The raw secret is never persisted by Platform, never logged, never returned by any API. The exact operation and its place in the protocol are an implementation decision (an additive v1 operation or v2), not taken here.

### 6. Normal operation

After configuration, no operation carries provider credentials:

```text
level 1   Platform → operation + apiSecret + webhookSecret → billing-stripe
target    Platform → operation + credentialRef            → billing-stripe → secret store → Stripe
```

Payments, renewals, plan changes, portal sessions and webhook verifications never move the secret through Platform again.

### 7. Webhooks

Unchanged path; only the custody moves:

```text
Stripe → Platform public ingress → raw body + headers + credentialRef → billing-stripe
billing-stripe reads the webhookSecret behind the credentialRef → verified, normalized event → Platform inbox
```

An unverified webhook never enters the inbox.

### 8. Rotation

Rotating provider credentials needs no redeploy of Platform or of the adapter and no restart of the instance:

```text
validate and store the new credentials → new credentialRef
  → atomic switch of the configuration to the new reference (Platform)
  → old credentials revoked or deleted after the cutover
```

Failure cases:

| Case | Outcome |
| --- | --- |
| New credentials invalid | rejected before storage; the configuration keeps its current reference |
| Secret store unavailable | the rotation fails, nothing switches |
| Adapter unavailable | the rotation fails, nothing switches |
| Interrupted after storage, before the switch | an orphan secret, unreferenced; it is collected or retried, and the configuration stays on the old reference; never two references active for one configuration |

Rotation of workload identities (certificates) is Control's and is independent.

### 9. Revocation: two distinct things

```text
workload identity revocation   (Control, PKI)               a component may no longer speak
provider credential revocation (secret store + Platform)    a Stripe key may no longer be used
```

Neither implies the other; they are never mixed.

### 10. Failure semantics

| Situation | Outcome |
| --- | --- |
| Adapter unavailable | `PROVIDER_ADAPTER_UNAVAILABLE` / `PROVIDER_UNAVAILABLE`, retried according to the operation |
| Secret store unavailable | the provider operation is unavailable; **never** a fallback to plaintext or ciphertext kept by Platform |
| `credentialRef` unknown or revoked | a deterministic provider-credential failure, not a retry loop |
| Invalid workload identity or mTLS | connection rejected before the business protocol |
| Webhook not verifiable | the provider receives a failure and retries; the inbox is unchanged |

The availability of the secret store never justifies bypassing the boundary.

### 11. Control's responsibilities

```text
Control knows where Platform runs.
Platform knows how Platform is doing.
```

Control does:
- deploy Platform and its components;
- supply workload identities, connectivity and security material;
- configure secret-store access policies (which workload may read which scope).

Control never:
- receives SaaS-provider business credentials;
- configures Stripe or chooses a Stripe account;
- reads a provider secret;
- interprets a `credentialRef`.

### 12. Secret store: a contract, not a product

No product is chosen here (Vault, OpenBao, Infisical, a cloud secrets manager…). The secret store must provide:
- opaque references;
- access controlled by workload identity, with least privilege (an adapter reads only its own provider's scope);
- encryption at rest;
- audit of every read and write;
- versioning where rotation needs it;
- rotation and revocation.

Control's secrets architecture (its ADR-015/016) is a candidate provider of this contract; choosing it is an implementation decision.

### 13. Supply chain and runtime hardening

Already in place for `platform` and `billing-stripe`:
- immutable images deployed by digest, never a mutable tag;
- SBOM and build provenance;
- non-root user;
- no provider secret in images or in `release.json`;
- each component's acceptance in CI and before every release;
- no provider SDK in the Platform image.

Required before paid production:
- signed images, with the signature verified by Control before deploying;
- vulnerability scanning in CI, with blocking thresholds;
- read-only filesystem where possible;
- dropped Linux capabilities and `no-new-privileges`;
- no Docker socket;
- CPU, memory and PID limits;
- network policies: `billing-stripe` egress to its provider and, if needed, the secret store only; no access to the instance's other internal services; no ingress except from Platform;
- one generic redaction rule for secrets and short-lived provider URLs and browser tokens (checkout and portal URLs, client secrets).

### 14. Data, access and audit

Already in place:
- non-superuser runtime database role, without `BYPASSRLS`;
- row level security forced on tenant tables;
- admin secret and hashed API keys.

Required before paid production:
- backups encrypted at rest, with a tested restore (Control);
- an audit trail of admin operations and of every deployment (Control and Platform);
- Pilo operator access to instances that is individual, least-privilege and audited.

### 15. Migration from level 1

Existing configurations move once:

```text
encrypted apiSecret / webhookSecret in Platform
  → one-time secure migration through the adapter into the secret store
  → credentialRef
  → the provider ciphertext removed from Platform
```

A configuration never keeps **both** a `credentialRef` and its old encrypted secret permanently. The migration, like every schema change, stays backward compatible across the rollout (ADR-007), and ends with the removal.

### 16. Other instance secrets

OAuth client secrets and email (SMTP) credentials stay encrypted at rest in Platform (`ENCRYPTION_KEY`) for now. They do not move money and are not used by a separate component. Moving them to the same custody model is a later decision; this ADR's gate concerns payment providers.

### 17. Production acceptance gate

> **No paying production customer may use a provider adapter while Platform still persists and transmits the provider's raw credentials on normal provider operations.**

Concretely, before the first paying customer:
- §§ 3–7 are implemented for `billing-stripe`;
- § 15 has run;
- the hardening of §§ 13–14 marked « required » is in place;
- each remaining item is either implemented or tracked with an owner and a deadline before paid production.

## Rejected alternatives

- **Level 1 as the production model** (encrypted in Platform's database, sent on every call): a Platform compromise yields every provider key; no isolation of the secret.
- **Control holds the provider credentials** (for example as adapter environment): Control would carry SaaS business secrets (ADR-012 § 6); rotation would need a redeploy.
- **A static secret in the adapter's environment or image**: same problems, plus secrets in deployment artifacts.
- **The private network as the security boundary**: neither confidentiality nor identity.
- **One secret shared by all the components of an instance**: no least privilege, no per-workload revocation.
- **Adapter-local storage of credentials**: adapters stay stateless and replaceable (ADR-010).
- **Falling back to a Platform-held copy when the secret store is down**: it recreates level 1 under pressure.

## Remaining implementation choices

- The PKI behind mTLS, certificate lifetimes, and how identities are delivered (with the runtime registration ADR, ADR-012 deferred decisions 1–3).
- The secret store product and its deployment.
- The protocol change for credential references: an additive v1 operation or `billing-provider/v2`.
- The exact rotation API and the orphan collection.
- The migration procedure of § 15.

## Tracking (before paid production)

Platform and its components:
- #67, provider credentials held by reference (`credentialRef`, §§ 4–8, 15);
- #68, mTLS between Platform and its components (§§ 2–3); its plumbing is in place (#99: explicit `shared-secret | mtls` mode, configured file paths, exact opaque peer identity, hot reload), the PKI and identity issuance wait for Control's workload-identity ADR;
- #69, signed images and blocking vulnerability scanning (§ 13);
- #70, one redaction rule for secrets and short-lived provider URLs (§ 13).

Pilo Control (its own repository):
- workload identity issuance per instance and component;
- secret-store access policies;
- signature verification before deploying;
- runtime hardening and network policies of § 13;
- encrypted backups with tested restores;
- audit of deployments;
- individual, audited operator access.

## Consequences

- Platform's billing schema will lose its provider ciphertext columns after the migration; `ENCRYPTION_KEY` keeps protecting the other instance secrets (§ 16).
- `billing-stripe` gains a secret-store dependency and an mTLS server identity; Platform gains an mTLS client identity.
- Control gains workload identity issuance, secret-store access policies and the hardening of § 13 in its deployments.
- Until the gate is met, `billing-stripe` 0.1.x is deployable for tests and sandboxes only.
