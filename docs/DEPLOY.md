# Platform — Deployment

> What Platform publishes and what it guarantees at runtime. Platform never deploys itself (ADR-012).

## Who does what

```text
Control knows where Platform runs.
Platform knows how Platform is doing.
Console composes both views.
```

```text
this repository
  → one immutable OCI image per release of the `platform` component
  → the release's technical metadata (version, digest, processes, migration job)
  → the runtime contract below: commands, environment, health, migration rules

Pilo Control (separate repository)
  → owns the Component Registry: releases, channels, lifecycle
  → composes and deploys each instance: placement, network, PostgreSQL, secrets, DNS, TLS
  → runs the migration job, then the processes, by image digest
  → decides upgrades and rollbacks: a channel selects a release, it never authorizes an upgrade
```

Platform contains no deployment mechanism and no knowledge of its host: no image pulls, restarts, cloud provider APIs, hosts, nodes, regions or placement. It never asks Control for anything. This repository holds no customer- or instance-specific deployment configuration.

## The `platform` component

Platform is one component of an instance (Control's Component Registry: `componentId = platform`, `kind = core`). One release is **one image**, run three ways:

```text
api        long-running HTTP process          node apps/api/dist/main.js
worker     long-running job consumer          node apps/worker/dist/main.js
migration  one-shot job, before api/worker    node tools/migrate/dist/migrate.js
```

The API and the worker are independent processes, scaled independently. The migration is never a service. The API also serves the admin console's static files (`/console/`): the console is part of the image, not a process of its own.

Optional components of an instance are separate components with their own images and releases; Platform consumes them as runtime capabilities through versioned protocols (ADR-012).

## The `billing-stripe` component

The Stripe adapter (ADR-010): `componentId = billing-stripe`, `kind = billing-provider`, `provides: billing-provider/v1`. One image, one process:

```text
adapter    long-running HTTP process (private)   node apps/billing-stripe/dist/main.js
```

- Deployed by Control only on instances that sell through Stripe; Platform receives its endpoint and how to authenticate to it (`BILLING_ADAPTER_STRIPE_*`, below).
- Environment: `PORT` (default 8080), `LOG_LEVEL`, and the explicit `SECURITY_MODE` with its settings (→ Component transport security).
- No database, no public route, egress to Stripe only. In `shared-secret` mode `GET /health/live` is its only unauthenticated route. In `mtls` mode no route is served outside an authenticated connection, `/health/live` included; how Control probes the component in that mode is not decided here (Control's workload-identity ADR), and this is not a liveness contract.
- Stateless: Stripe credentials arrive with each call and are forgotten. First credential level only: not the production secret boundary (ADR-010, ADR-011).
- Released independently: tag `billing-stripe-vX.Y.Z` on `main` → `ghcr.io/pilo-sh/billing-stripe` (`.github/workflows/release-billing-stripe.yml`), same rules as `platform`.

## Component transport security

How Platform and a component authenticate each other (ADR-011 §§ 2–3, #99) is one explicit mode on each side, never inferred and never a fallback:

| Mode | Use | Platform (`api`, `worker`) | `billing-stripe` |
| --- | --- | --- | --- |
| `shared-secret` | level 1, tests and sandboxes only, transitional | `BILLING_ADAPTER_STRIPE_SECURITY_MODE=shared-secret`, `BILLING_ADAPTER_STRIPE_SECRET` | `SECURITY_MODE=shared-secret`, `BILLING_ADAPTER_SECRET` (the same secret, distinct per instance and per adapter) |
| `mtls` | the production target | `BILLING_ADAPTER_STRIPE_SECURITY_MODE=mtls`, `BILLING_ADAPTER_STRIPE_PEER_IDENTITY`, `WORKLOAD_TLS_*`, an `https` URL | `SECURITY_MODE=mtls`, `PEER_IDENTITY`, `WORKLOAD_TLS_*` |

In `mtls` mode:

- Each workload reads its own certificate, private key and trust bundle from files whose paths are configuration: `WORKLOAD_TLS_CERT_FILE`, `WORKLOAD_TLS_KEY_FILE`, `WORKLOAD_TLS_TRUST_FILE`. Platform imposes no location; read-only mounts work (the image never writes them).
- Each side verifies that the peer's certificate chains to its trust bundle and carries the configured peer identity, compared exactly. The identity is opaque to Platform: no scheme or form is assumed, and DNS names in the certificate prove nothing. Platform's `PEER_IDENTITY` is the adapter's identity; the adapter's is Platform's.
- **Provisional carrier, not a contract:** until Control's workload-identity ADR decides where an identity is carried in the certificate, it is read from the URI subject alternative names. Only `hasPeerIdentity` (`libs/shared/workload-tls`) knows this, and it changes when the ADR is accepted; Control should not build on it before then.
- The `WORKLOAD_TLS_*` files belong to `mtls` mode only: set in `shared-secret` mode (or without an adapter) they are refused at startup, on both sides.
- A process does not start when its mode is missing or incomplete, when the files cannot be read, when the key is not the certificate's, or when the other mode's settings are present (no shared secret in `mtls` mode).
- A connection without a client certificate, from another trust bundle or with another identity is closed by the adapter before any request is read; Platform refuses an adapter that does not present the expected identity. Either way the operation is `PROVIDER_UNAVAILABLE`, never retried with a secret. TLS 1.3 only.
- Short-lived certificates: the files are re-read every 30 seconds and rotated material is taken into use without a restart (new connections use it; Platform opens a connection per call). A rotated set that is incomplete or invalid, e.g. caught mid-replacement, is ignored and logged without its content; the current material stays in use until the next read.
- Not decided here (Control's workload-identity ADR): the PKI, the identity format and carrier, the certificate lifetime, revocation, and how files are delivered. A CA exists only in tests (`scripts/test-pki.sh`, generated per run); no certificate or CA is in an image.

## Release pipeline

A release of `platform` is a semver git tag `vX.Y.Z` on `main` (`billing-stripe-vX.Y.Z` for the adapter):

```text
git tag vX.Y.Z (on main)
  ↓
Release workflow (.github/workflows/release.yml)
  ↓
build the image once, push it untagged      ← the digest is the deployment identity
  ↓
acceptance and blocking scan of that digest, pulled from the registry
  ↓
tag X.Y.Z on that digest (by reference, never rebuilt; checked to be the same digest)
  ↓
keyless signature of that digest, bundle published next to the image
  ↓
release.json + GitHub release
  ↓
registration in Control's Component Registry   (when Control's routes exist)
  ↓
optional channel promotion by the pipeline     (when Control's routes exist)
```

Rules:

- **One version, one digest, forever.** `X.Y.Z` designates exactly one digest. The authority is Control's Component Registry, which refuses a second digest for a registered version; the workflow's own check is only a guard (two pipelines racing, or a manual push, could still reach the registry). A new artifact needs a new version.
- **The digest is the identity.** Instances run `ghcr.io/pilo-sh/platform@sha256:…`, never `platform:X.Y.Z`; the version tag is for human discovery. Nothing deploys `latest` or a mutable tag.
- **Accepted and scanned before published.** The image is pushed once, untagged; the acceptance (below) and the blocking scan run on that exact digest, pulled back from the registry. Only then does the version tag point at it. A refused digest stays untagged and unregistered: nothing deploys it.
- **Build once.** The image accepted, scanned, tagged and described is the one built once: nothing is rebuilt after validation, nor for an environment.
- **Publishing deploys nothing.** Registering a release and moving a channel are separate from any instance: an instance changes version only when Control's desired state changes explicitly.
- **The pipeline publishes, never the runtime.** A running Platform registers nothing in Control.
- Pull requests and `main` build the image in CI (`Container image` job) without pushing it.

`release.json`, the technical release as Control's registry knows it:

```json
{
  "schemaVersion": 1,
  "sourceCommit": "…",
  "signature": {
    "bundle": "ghcr.io/pilo-sh/platform:v1.14.0.sigstore",
    "mediaType": "application/vnd.dev.sigstore.bundle.v0.3+json"
  },
  "componentId": "platform",
  "kind": "core",
  "version": "1.14.0",
  "digest": "sha256:…",
  "image": "ghcr.io/pilo-sh/platform@sha256:…",
  "provides": {},
  "requires": {},
  "processes": {
    "api": "node apps/api/dist/main.js",
    "worker": "node apps/worker/dist/main.js"
  },
  "jobs": { "migration": "node tools/migrate/dist/migrate.js" },
  "source": { "repository": "…", "commit": "…", "run": "…" }
}
```

`schemaVersion` versions this format, so that its readers (Control, Console, audit) never guess which generation they read. `source.commit` links an installed digest back to its source revision.

`provides` and `requires` map protocols to versions (`billing-stripe` provides `{ "billing-provider": "v1" }`). `platform` declares none yet: a release never claims a protocol it does not serve.

Publishing uses the workflow's own short-lived `GITHUB_TOKEN` (`packages: write`, release job only): the repository and the image both live in the `pilo-io` organization, so the release chain stores no credential. The image also carries build provenance and an SBOM.

## Supply chain

**Scan** (`scripts/image-scan.sh`, Trivy pinned by digest), the same on every pull request (`Container images` job) and in each release workflow, on the digest about to be published:

- **blocking**: any CRITICAL or HIGH vulnerability with a fix available, in system packages or Node dependencies, and any secret found in the image;
- **reported, not blocking**: vulnerabilities without a fix and lower severities;
- **exceptions**: `.trivyignore.yaml`, each with a statement and an expiry date (an expired one blocks again); empty.

**Image hardening** (both components):

- the base system's security fixes are applied at build;
- no package manager at runtime: npm, corepack and yarn are removed (the image only runs `node`);
- no development tool: better-auth's optional peers drizzle-kit and vitest (its CLI and test helpers, unused by Platform) are removed from its manifest at install (`.pnpmfile.cjs`, #94), so no production install brings development tools; the image acceptance checks it.

**Provenance and SBOM**: attached to the image by the build (`provenance: true`, `sbom: true`).

**Signature** (keyless, decided with Control). Each release workflow signs the published digest with its own GitHub OIDC identity (cosign `sign-blob` on the image's manifest, whose sha256 is the digest; no stored key). The Sigstore bundle v0.3 (signature, certificate, transparency log entry, timestamp) is self-contained and published next to the image, with the manifest it signs: `ghcr.io/pilo-sh/platform:v<version>.sigstore` (`billing-stripe:v<version>.sigstore`), annotated `dev.pilo.signed-digest`. `release.json` gives `sourceCommit` and `signature.bundle`.

**What Control verifies, before deploying** (offline: no call to Rekor, Fulcio or TUF; cosign and the Sigstore trusted root belong to the Control host, never to the artifact). The expected identity comes from Control's own policy and the release's version, never from the artifact:

```text
oras pull ghcr.io/pilo-sh/platform:v<version>.sigstore        → signature.sigstore.json, manifest.json
sha256(manifest.json) == release.json digest

cosign verify-blob --offline --trusted-root <host trusted root> \
  --bundle signature.sigstore.json \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity https://github.com/pilo-sh/pilo-platform/.github/workflows/release.yml@refs/tags/v<version> \
  --certificate-github-workflow-repository pilo-sh/pilo-platform \
  --certificate-github-workflow-ref refs/tags/v<version> \
  --certificate-github-workflow-sha <release.json sourceCommit> \
  manifest.json
```

For `billing-stripe`: workflow `release-billing-stripe.yml`, ref `refs/tags/billing-stripe-v<version>`. The certificate also states a GitHub-hosted runner (Fulcio's runner environment extension), which Control's policy requires. **Control does not verify signatures today**: implementing it belongs to its repository (with the Instance work); a release it cannot verify is not deployed.

**Public transparency log (accepted).** Keyless signing records, permanently and publicly, the repository's name, the workflow, the tag, the commit and the digest in Sigstore's log; never code nor secrets. Pilo explicitly accepted it for `pilo-platform`, in exchange for having no long-lived signing key and sharing Control's trust model.

**Pinned actions.** Every action of the workflows is pinned to a full commit SHA (an architecture test checks it): the release jobs hold `contents`, `packages` and `id-token` write permissions, and a moved tag must never change the code that builds, pushes and signs.

**What CI proves, and what only a release proves**: every pull request proves the build, the acceptance and the blocking scan of both images. Pushing by digest, tagging that digest, signing it and publishing its bundle run only in a real release (a tag on `main`, decided explicitly).

## Runtime hardening

Both components support the runtime hardening Control applies (ADR-011 § 13). Their acceptances run every process (migration job, API, worker, billing-stripe) under it, and check it is in effect:

- **read-only root filesystem** (`--read-only`): no process writes to disk, so no `tmpfs` is needed;
- **no Linux capability** (`--cap-drop=ALL`; the bounding set is empty);
- **no privilege escalation** (`no-new-privileges`);
- **CPU, memory and PID limits**. Tested with `api` and `worker`: 1 CPU, 512 MB, 256 PIDs; `billing-stripe`: 0.5 CPU, 256 MB, 128 PIDs. These are test values, not a sizing recommendation: Control sizes instances.

Applying them, with network policies, is Control's (ADR-011 § 13).

## Image

`Dockerfile`, multi-stage:

- built from sources only (`.dockerignore` keeps local state, build output and env files out);
- runtime dependencies only, no sources or tests; install scripts disabled (no git hooks in an image);
- the console as its static output only (`apps/console/.output/public`): no source, server bundle or dependency;
- runs as the non-root `node` user;
- contains no secret and no instance configuration: everything is injected at runtime;
- default command: the API; the worker and the migration job override the command.

## Acceptance

`scripts/image-acceptance.sh <image> [billing-stripe image]` checks the contract Control relies on, without knowing what the application does; `scripts/billing-stripe-acceptance.sh <image>` does the same for the adapter (no Platform code, its own secret only, protocol v1, non-root, graceful stop). CI runs both on every pull request, then Platform with its adapter (Platform reaches it, compatible); each release workflow runs its component's acceptance before publishing:

```text
fresh PostgreSQL
  → migration job applies every migration
  → api and worker start as the non-superuser application role
  → api ready; first run: the setup token from the logs creates the owner, whose console session reads the database and changes something with its CSRF token only
  → api serves the console (root → /console/, client-side routes, immutable assets), API paths unaffected
  → worker stays up
  → no provider SDK in the image
  → both run as non-root
  → both stop gracefully (exit 0)
```

This is also the shape of the component's manifest for Control: artifact (digest), roles (`api`, `worker`), deployment job (`migration`), health (liveness, readiness), protocols (none yet), configuration (the runtime contract).

## Migration job

Executed once per deployment, before the processes start:

```text
migration job
  ↓
success? ── no → abort, the previous release keeps running
  ↓ yes
api + worker
```

- It applies the versioned SQL migrations, then installs or upgrades the pg-boss schema. API and worker replicas never change the schema.
- Migrations are backward compatible: the previous release keeps working on the new schema (Pilo upgrades every instance; a rollback redeploys a previous release on the migrated schema).
- Prefer expand → deploy compatible code → backfill → switch → contract later; never a destructive migration and its code adoption in the same release.

## Environment contract

Runtime configuration comes from environment variables, typed and validated at startup (`libs/shared/config`); business code never reads `process.env`.

```text
NODE_ENV
PORT
DATABASE_URL
DATABASE_POOL_MAX
JOBS_POOL_MAX
INSTANCE_ID
AUTH_SECRET
ENCRYPTION_KEY
CONSOLE_HOST
LOG_LEVEL
OTEL_SERVICE_NAME
OTEL_EXPORTER_OTLP_ENDPOINT
```

- `INSTANCE_ID`: the instance's identifier, chosen by Control, globally unique and never reused. The audience of the instance's admin tokens (ADR-013). The migration job records it on its first run; afterwards the migration job, the API and the worker refuse to start if it differs, so a configuration error never changes which tokens an instance accepts. Restoring a backup keeps the instance's identifier; cloning an instance under another identifier is a separate procedure, not yet defined. Optional until Control provides it: without it, the instance accepts no admin token.
- `ADMIN_SECRET` (transitional, optional): still accepted on the admin API with every admin scope until its removal (ADR-015 § 5).
- `CONSOLE_HOST` (optional): the host name alone (`admin.example.com`) the admin console, its sign-in and the admin API answer on (`404` on any other host). Unset, they answer on every host the API serves.

First run (ADR-015 § 4): while the instance has no admin, the API writes a link to the console's first-run page to its logs at start, holding a one-time setup token after its `#` (warn level: keep `LOG_LEVEL` at `warn` or more verbose for the first start). The link is `https://<CONSOLE_HOST>/console/setup#<token>`, or the path alone when `CONSOLE_HOST` is not set. Open it, create the owner account, and the token stops working. Browsers never send a fragment, so the token stays out of request lines and proxy logs. The console's session cookie is `Secure`: serve the console over HTTPS (TLS at the proxy or load balancer), or on `http://localhost` in development.
- The admin trust policy is not configuration: it ships with the release (`apps/api/admin-trust-policy.json`, covered by the digest), and the acceptance checks the image carries it.

Optional, per billing provider adapter (ADR-010), in one explicit security mode (→ Component transport security):

```text
BILLING_ADAPTER_STRIPE_URL             where the billing-stripe component listens (https in mtls mode)
BILLING_ADAPTER_STRIPE_SECURITY_MODE   shared-secret | mtls, required with the URL
BILLING_ADAPTER_STRIPE_SECRET          shared-secret only: this instance's secret for that adapter (min. 32 characters)
BILLING_ADAPTER_STRIPE_PEER_IDENTITY   mtls only: the adapter's exact workload identity
WORKLOAD_TLS_CERT_FILE                 mtls: this workload's certificate (chain), set together with
WORKLOAD_TLS_KEY_FILE                  its private key
WORKLOAD_TLS_TRUST_FILE                and the trust bundle peers must chain to
```

No provider-specific variable (`DIGITALOCEAN_*`, `GCP_*`, `AWS_*`…) appears in application code.

## Secrets

Injected at runtime by Control; Platform does not know which secret store provides them. Never in Git, images, Dockerfiles or logs. Rotating a secret never requires a rebuild.

Secrets configured through the admin API (OAuth clients, email settings) are instance data, encrypted at rest with `ENCRYPTION_KEY`; Control never receives them. Payment provider credentials are encrypted in Platform only at level 1; in production Platform keeps an opaque `credentialRef` and the adapter reads them from a secret store (ADR-011). Neither Control nor any deployment artifact ever carries them.

## Database

Standard PostgreSQL, no provider-specific extension.

- The API and the worker connect with a user that is neither superuser nor `BYPASSRLS`, otherwise row level security does not apply (`docs/SECURITY.md` → Multi-tenancy). It may own the tables: row level security is forced on tenant-owned tables. The migration job may use a more privileged user.
- Connection budget: `api replicas × (DATABASE_POOL_MAX + 1) + worker replicas × (DATABASE_POOL_MAX + JOBS_POOL_MAX) + migration` stays under the server's limit. The `+ 1` is the API's own audit connection (ADR-013 § 10), kept apart so that a saturated business pool never holds the security audit.

## Health

```text
/health/live    the process is alive
/health/ready   able to serve traffic (PostgreSQL reachable)
```

Platform is authoritative for its semantic health when reachable; external reachability is Control's (ADR-012). The worker must make visible: process alive, PostgreSQL reachable, pg-boss connected, consumers initialized.

## Graceful shutdown

API and worker handle `SIGTERM` and `SIGINT`.

- API: report unready, stop accepting requests, finish active ones, close the PostgreSQL pool, flush telemetry, exit.
- Worker: stop consuming, finish or safely release active jobs, stop pg-boss, close the pool, flush telemetry, exit.

## Network exposure

```text
api             ingress (API, and the console on CONSOLE_HOST when set)
worker          no ingress
migration       no ingress
billing-stripe  no ingress; reached by api and worker only; egress to Stripe only
database        private
```

Network location alone is never trusted: service-to-service calls are authenticated.

## Observability

Structured JSON logs, metrics and traces through OpenTelemetry; the backend is Control's or an optional component's concern (ADR-012). Logs never contain credentials, tokens, keys, secrets, checkout or portal URLs, except the first-run setup token, by design (→ First run).

## What Control validates after a deployment

Platform makes these verifiable: migration job succeeded, API ready, worker healthy, the expected release running, a basic authenticated request answered. A provider reporting « deployed » is not enough.

## Rollback

Redeploying a previous release (its digest) is Control's explicit decision. It never implies a database rollback: backward-compatible migrations keep the previous release working.

The baseline of backward compatibility is the first release actually deployed to an instance. Releases from before it are never rollback targets, in particular those that store session tokens in clear (before #75): on a database with hashed sessions they would accept a stored hash as a session token (`docs/SECURITY.md` → Sessions at rest).

## Not owned by this repository

Infrastructure tooling and provider implementations, placement, environments, DNS and TLS, backups and restores, database provider migrations, rollout and rollback decisions: Pilo Control (ADR-005, ADR-012).

## Local development

`docker compose up` provides PostgreSQL and Mailpit; the API and the worker run from the workspace with the same environment contract (`docs/DEVELOPMENT.md`). The image can be built and run locally with `docker build -t platform .`. The console runs with `pnpm nx serve console` on port 3001 (`/console/`), and reaches the local API on port 3000 through its development proxy.

## Agent rules

1. Never add a deployment mechanism or host knowledge to Platform.
2. Never deploy, select a channel or upgrade an instance from this repository or the runtime.
3. One version, one digest: never re-push an existing version, never deploy a mutable tag.
4. Build once; never rebuild for an environment.
5. Run migrations only from the migration job; keep them backward compatible.
6. Never commit secrets; never log them.
7. Keep the API and the worker independently scalable; never expose the worker or the migration job.
8. Never depend on a fixed hostname.
9. Declare only the protocols the release actually serves.
