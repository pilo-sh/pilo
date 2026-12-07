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

Billing providers run inside the `api` and `worker` processes (ADR-016): selling through Stripe needs no other image, no setting in the environment, and only egress to Stripe's API. The SaaS connects its Stripe account from the console; its secrets are stored encrypted with `ENCRYPTION_KEY` (`docs/BILLING.md`).

## Release pipeline

A release of `platform` is a semver git tag `vX.Y.Z` on `main`:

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
- **The digest is the identity.** Instances run `ghcr.io/pilo-sh/pilo@sha256:…`, never `pilo:X.Y.Z`; the version tag is for human discovery. Nothing deploys `latest` or a mutable tag.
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
    "bundle": "ghcr.io/pilo-sh/pilo:v1.14.0.sigstore",
    "mediaType": "application/vnd.dev.sigstore.bundle.v0.3+json"
  },
  "componentId": "platform",
  "kind": "core",
  "version": "1.14.0",
  "digest": "sha256:…",
  "image": "ghcr.io/pilo-sh/pilo@sha256:…",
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

`provides` and `requires` map protocols to versions. `platform` declares none yet: a release never claims a protocol it does not serve.

Publishing uses the workflow's own short-lived `GITHUB_TOKEN` (`packages: write`, release job only): the repository and the image both live in the `pilo-sh` organization, so the release chain stores no credential. The image also carries build provenance and an SBOM.

## Supply chain

**Scan** (`scripts/image-scan.sh`, Trivy pinned by digest), the same on every pull request (`Container images` job) and in each release workflow, on the digest about to be published:

- **blocking**: any CRITICAL or HIGH vulnerability with a fix available, in system packages or Node dependencies, and any secret found in the image;
- **reported, not blocking**: vulnerabilities without a fix and lower severities;
- **exceptions**: `.trivyignore.yaml`, each with a statement and an expiry date (an expired one blocks again); empty.

**Image hardening** (both components):

- the base system's security fixes are applied at build;
- no package manager at runtime: npm, corepack and yarn are removed (the image only runs `node`);
- no development tool: better-auth's optional peers drizzle-kit and vitest (its CLI and test helpers, unused by Platform) are removed from its manifest at install (`.pnpmfile.cjs`, #94), so no production install brings development tools; the image acceptance checks it.

**Private dependency**: the console's design system (`@shadcnstack/react`, `@shadcnstack/themes`) is a private npm scope, pinned to exact versions in the lockfile. Its read-only token (`NPM_TOKEN`, a repository secret) reaches the build as a BuildKit secret, written for the install and removed in the same step: no image layer keeps it, and the image only carries the console's static output, never the package.

**Provenance and SBOM**: attached to the image by the build (`provenance: true`, `sbom: true`).

**Signature** (keyless, decided with Control). The release workflow signs the published digest with its own GitHub OIDC identity (cosign `sign-blob` on the image's manifest, whose sha256 is the digest; no stored key). The Sigstore bundle v0.3 (signature, certificate, transparency log entry, timestamp) is self-contained and published next to the image, with the manifest it signs: `ghcr.io/pilo-sh/pilo:v<version>.sigstore`, annotated `dev.pilo.signed-digest`. `release.json` gives `sourceCommit` and `signature.bundle`.

**What Control verifies, before deploying** (offline: no call to Rekor, Fulcio or TUF; cosign and the Sigstore trusted root belong to the Control host, never to the artifact). The expected identity comes from Control's own policy and the release's version, never from the artifact:

```text
oras pull ghcr.io/pilo-sh/pilo:v<version>.sigstore        → signature.sigstore.json, manifest.json
sha256(manifest.json) == release.json digest

cosign verify-blob --offline --trusted-root <host trusted root> \
  --bundle signature.sigstore.json \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity https://github.com/pilo-sh/pilo/.github/workflows/release.yml@refs/tags/v<version> \
  --certificate-github-workflow-repository pilo-sh/pilo \
  --certificate-github-workflow-ref refs/tags/v<version> \
  --certificate-github-workflow-sha <release.json sourceCommit> \
  manifest.json
```

The certificate also states a GitHub-hosted runner (Fulcio's runner environment extension), which Control's policy requires. **Control does not verify signatures today**: implementing it belongs to its repository (with the Instance work); a release it cannot verify is not deployed.

**Public transparency log (accepted).** Keyless signing records, permanently and publicly, the repository's name, the workflow, the tag, the commit and the digest in Sigstore's log; never code nor secrets. It was explicitly accepted for this repository as `pilo-sh/pilo` (formerly `pilo-platform`), in exchange for having no long-lived signing key and sharing Control's trust model. The repository is now `pilo-sh/pilo` (#300): that name would be recorded from the next release, and the acceptance is to be confirmed again before it.

**Pinned actions.** Every action of the workflows is pinned to a full commit SHA (an architecture test checks it): the release jobs hold `contents`, `packages` and `id-token` write permissions, and a moved tag must never change the code that builds, pushes and signs.

**What CI proves, and what only a release proves**: every pull request proves the build, the acceptance and the blocking scan of both images. Pushing by digest, tagging that digest, signing it and publishing its bundle run only in a real release (a tag on `main`, decided explicitly).

## Runtime hardening

The image supports the runtime hardening Control applies (ADR-011 § 13). Its acceptance runs every process (migration job, API, worker) under it, and check it is in effect:

- **read-only root filesystem** (`--read-only`): no process writes to disk, so no `tmpfs` is needed;
- **no Linux capability** (`--cap-drop=ALL`; the bounding set is empty);
- **no privilege escalation** (`no-new-privileges`);
- **CPU, memory and PID limits**. Tested with `api` and `worker`: 1 CPU, 512 MB, 256 PIDs. These are test values, not a sizing recommendation: Control sizes instances.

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

`scripts/image-acceptance.sh <image>` checks the contract Control relies on, without knowing what the application does. CI runs it on every pull request, and the release workflow before publishing:

```text
fresh PostgreSQL
  → migration job applies every migration
  → api and worker start as the non-superuser application role
  → api ready; first run: the setup token from the logs creates the owner, whose console session reads the database and changes something with its CSRF token only
  → api serves the console (root → /console/, client-side routes, immutable assets), API paths unaffected
  → worker stays up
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
CONSOLE_SIGN_IN_URL
SETUP_TOKEN
LOG_LEVEL
OTEL_SERVICE_NAME
OTEL_EXPORTER_OTLP_ENDPOINT
```

- `INSTANCE_ID`: the instance's identifier, chosen by Control, globally unique and never reused. The audience of the instance's admin tokens (ADR-013). The migration job records it on its first run; afterwards the migration job, the API and the worker refuse to start if it differs, so a configuration error never changes which tokens an instance accepts. Restoring a backup keeps the instance's identifier; cloning an instance under another identifier is a separate procedure, not yet defined. Optional until Control provides it: without it, the instance accepts no admin token.
- `ADMIN_SECRET` (transitional, optional): still accepted on the admin API with every admin scope until its removal (ADR-015 § 5).
- `PORT`: the API's port (default `3000`). Optional for the worker: set, the worker serves `/health/live` and `/health/ready` on it, and nothing else (→ Health).
- `CONSOLE_HOST` (optional): the host name alone (`admin.example.com`) the admin console, its sign-in and the admin API answer on (`404` on any other host). Unset, they answer on every host the API serves. Set, the console lives at the root of that host (`https://admin.example.com/customers`) for every page request outside the API's own paths (`/v1`, `/health`, `/openapi.json`, `/docs`); a page asked under `/console/…` is redirected there, while the console's files stay under `/console/` (#323).
- `CONSOLE_SIGN_IN_URL` (optional, HTTPS): where the console sends a visitor without a session, or whose session ended, instead of its own sign-in page: the cloud operator's sign-in (#327). The console reads it from `GET /v1/admin/console`. Unset (self-hosted), the console's sign-in page is unchanged.
- `SETUP_TOKEN` (optional, secret, 32 to 256 characters): a setup token the operator chooses, accepted at first run next to the one written to the logs, for platforms whose logs are hard to read (#318). Open `<console>/setup#<SETUP_TOKEN>`. The API never logs its value, only that it is accepted; once the owner exists it stops working like every setup token, and it can be removed from the configuration.

First run (ADR-015 § 4): while the instance has no admin, the API writes a link to the console's first-run page to its logs at start, holding a one-time setup token after its `#` (warn level: keep `LOG_LEVEL` at `warn` or more verbose for the first start). The link is `https://<CONSOLE_HOST>/setup#<token>`, or `/console/setup#<token>` when `CONSOLE_HOST` is not set. Open it, create the owner account, and the token stops working. Browsers never send a fragment, so the token stays out of request lines and proxy logs. The console's session cookie is `Secure`: serve the console over HTTPS (TLS at the proxy or load balancer), or on `http://localhost` in development.
- The admin trust policy is not configuration: it ships with the release (`apps/api/admin-trust-policy.json`, covered by the digest), and the acceptance checks the image carries it.

No provider-specific variable (`DIGITALOCEAN_*`, `GCP_*`, `AWS_*`…) appears in application code.

## Secrets

Injected at runtime by Control; Platform does not know which secret store provides them. Never in Git, images, Dockerfiles or logs. Rotating a secret never requires a rebuild.

Secrets configured through the admin API (OAuth clients, email settings) are instance data, encrypted at rest with `ENCRYPTION_KEY`; Control never receives them. Payment provider credentials are the same: entered by the admin, encrypted with `ENCRYPTION_KEY`, decrypted only for a call to the provider (ADR-016). Neither Control nor any deployment artifact ever carries them.

## Database

Standard PostgreSQL, no provider-specific extension.

- The API and the worker connect with a user that is neither superuser nor `BYPASSRLS`, otherwise row level security does not apply (`docs/SECURITY.md` → Multi-tenancy). It may own the tables: row level security is forced on tenant-owned tables. The migration job may use a more privileged user.
- Connection budget: `api replicas × (DATABASE_POOL_MAX + 1) + worker replicas × (DATABASE_POOL_MAX + JOBS_POOL_MAX) + migration` stays under the server's limit. The `+ 1` is the API's own audit connection (ADR-013 § 10), kept apart so that a saturated business pool never holds the security audit.

### Cloud functions

An operator serving several applications from one instance (Pilo's cloud) manages them through SQL functions in the `cloud` schema, never through the tables or an HTTP route (#325). They are inert on a self-hosted instance: **nobody may run them**, not even the database user that owns them.

To use them, the operator's infrastructure creates its own role and grants it these functions alone. The image never does:

```sql
GRANT USAGE ON SCHEMA cloud TO <operator role>;
GRANT EXECUTE ON FUNCTION
  cloud.create_application(text, text),
  cloud.create_admin(text, text, text, text, text),
  cloud.set_admin_role(text, text, text),
  cloud.remove_admin(text, text),
  cloud.open_session(text),
  cloud.list_applications(text)
TO <operator role>;
```

That role reaches no table: the functions run as their owner (`SECURITY DEFINER`, fixed `search_path`), check their inputs, act within the application they name, and record each success in the security audit log (`event = 'cloud.operation'`, `credential = 'cloud'`, the calling role as `actor`).

| Function | Does | Raises |
|---|---|---|
| `create_application(slug, name)` → id | an application, with its own copy of the built-in roles. The slug names it in the console's address, so the console's own words (`settings`, `sign-in`, `products`…) are refused | `23505` slug taken, `22023` invalid or reserved slug |
| `create_admin(application_id, external_id, email, name, role)` → admin id | makes the person the operator knows as `external_id` an admin of the application, without a password; creates them the first time, refreshes their email and name otherwise | `P0002` unknown application, `23505` already an admin there or email taken, `22023` |
| `set_admin_role(application_id, external_id, role)` | their role there (`owner`, `admin`, `read-only`) | `P0002` not an admin there, `23514` the application's last owner |
| `remove_admin(application_id, external_id)` | takes them out of the application; a person left without any application is removed, with their sessions | `P0002`, `23514` |
| `open_session(external_id)` → token | a one-time sign-in token for the person, valid one minute and stored as its digest only. The operator hands it to the console, which exchanges it for the person's session (`POST /v1/admin/session/exchange`); never log it | `P0002` the person administers no application |
| `list_applications(external_id)` → rows `(id, slug, name, role, created_at)` | the applications the person administers, with their role in each; none for an unknown person. Read only, not audited | `22023` invalid external id |

Admins created this way never sign in with a password. They do not count as the instance's admins at first run: the setup token is still issued until an admin with a password exists. The functions' signatures and behaviour follow the migrations' backward-compatibility rule.

## Health

```text
/health/live    the process is alive
/health/ready   able to serve traffic (PostgreSQL reachable)
```

Platform is authoritative for its semantic health when reachable; external reachability is Control's (ADR-012). The worker must make visible: process alive, PostgreSQL reachable, pg-boss connected, consumers initialized.

The worker serves the same two paths when `PORT` is set (#316), for platforms that health-check over HTTP: ready when PostgreSQL is reachable and it is not shutting down. It only starts serving once pg-boss and its consumers are started, and exits if they fail. Without `PORT`, it serves no HTTP at all.

## Graceful shutdown

API and worker handle `SIGTERM` and `SIGINT`.

- API: report unready, stop accepting requests, finish active ones, close the PostgreSQL pool, flush telemetry, exit.
- Worker: stop consuming, finish or safely release active jobs, stop pg-boss, close the pool, flush telemetry, exit.

## Network exposure

The worker's outbound events go to addresses only the instance's admin knows: its egress cannot be a list of hosts. Platform itself refuses private, loopback, link-local and metadata addresses at each attempt (`docs/SECURITY.md` → Outbound events); a network policy that blocks the instance's private ranges from the worker is a second guard.

```text
api        ingress (API, and the console on CONSOLE_HOST when set); egress to Stripe
worker     no ingress but its health on PORT when set; egress to Stripe, and to the public HTTPS endpoints the admin registers (ADR-018)
migration  no ingress
database   private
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
