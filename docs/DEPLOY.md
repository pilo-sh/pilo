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

The API and the worker are independent processes, scaled independently. The migration is never a service.

Optional components of an instance (for example a billing provider adapter, ADR-010) are separate components with their own images and releases; Platform consumes them as runtime capabilities through versioned protocols (ADR-012).

## Release pipeline

A release is a semver git tag on `main`:

```text
git tag vX.Y.Z (on main)
  ↓
Release workflow (.github/workflows/release.yml)
  ↓
build the image once
  ↓
push ghcr.io/pilo-sh/platform:X.Y.Z
  ↓
registry returns the digest   ← deployment identity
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
- **Accepted before published.** The release workflow runs the image acceptance (below) before pushing anything.
- **Build once.** The same image goes to every instance; nothing is rebuilt for an environment.
- **Publishing deploys nothing.** Registering a release and moving a channel are separate from any instance: an instance changes version only when Control's desired state changes explicitly.
- **The pipeline publishes, never the runtime.** A running Platform registers nothing in Control.
- Pull requests and `main` build the image in CI (`Container image` job) without pushing it.

`release.json`, the technical release as Control's registry knows it:

```json
{
  "schemaVersion": 1,
  "componentId": "platform",
  "kind": "core",
  "version": "1.14.0",
  "digest": "sha256:…",
  "image": "ghcr.io/pilo-sh/platform@sha256:…",
  "provides": [],
  "requires": [],
  "processes": {
    "api": "node apps/api/dist/main.js",
    "worker": "node apps/worker/dist/main.js"
  },
  "jobs": { "migration": "node tools/migrate/dist/migrate.js" },
  "source": { "repository": "…", "commit": "…", "run": "…" }
}
```

`schemaVersion` versions this format, so that its readers (Control, Console, audit) never guess which generation they read. `source.commit` links an installed digest back to its source revision.

`provides` and `requires` list protocols (e.g. `platform-component-host/v1`). They stay empty until Platform implements one; the release never claims a protocol it does not serve.

Publishing to `pilo-io` from this repository uses a short-lived token of a release GitHub App installed on `pilo-io` with the `packages: write` permission only (repository secrets `PILO_RELEASE_APP_ID`, `PILO_RELEASE_APP_PRIVATE_KEY`), not a long-lived personal token. Its key is rotated explicitly; release-chain credentials belong to ADR-011. GitHub documents only `GITHUB_TOKEN` and classic personal tokens for the container registry, so the first tag verifies that the registry accepts this App token. If it does not: `GITHUB_TOKEN` cannot push outside `pilo-ai`, so the fallback is a dedicated machine identity holding a classic token with `write:packages` only, rotated explicitly (ADR-011, #61). The image also carries build provenance and an SBOM.

## Image

`Dockerfile`, multi-stage:

- built from sources only (`.dockerignore` keeps local state, build output and env files out);
- runtime dependencies only, no sources or tests; install scripts disabled (no git hooks in an image);
- runs as the non-root `node` user;
- contains no secret and no instance configuration: everything is injected at runtime;
- default command: the API; the worker and the migration job override the command.

## Acceptance

`scripts/image-acceptance.sh <image>` checks the contract Control relies on, without knowing what the application does. CI runs it on every pull request, and the release workflow before publishing:

```text
fresh PostgreSQL
  → migration job applies every migration
  → api and worker start as the non-superuser application role
  → api ready, an authenticated request reads the database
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
ADMIN_SECRET
AUTH_SECRET
ENCRYPTION_KEY
LOG_LEVEL
OTEL_SERVICE_NAME
OTEL_EXPORTER_OTLP_ENDPOINT
```

No provider-specific variable (`DIGITALOCEAN_*`, `GCP_*`, `AWS_*`…) appears in application code. Endpoints of optional components (e.g. billing adapters) join this contract when their extraction ships (ADR-010).

## Secrets

Injected at runtime by Control; Platform does not know which secret store provides them. Never in Git, images, Dockerfiles or logs. Rotating a secret never requires a rebuild.

Secrets configured through the admin API (provider credentials, OAuth clients, email settings) are instance data, encrypted at rest with `ENCRYPTION_KEY`; Control never receives them.

## Database

Standard PostgreSQL, no provider-specific extension.

- The API and the worker connect with a user that is neither superuser nor `BYPASSRLS`, otherwise row level security does not apply (`docs/SECURITY.md` → Multi-tenancy). It may own the tables: row level security is forced on tenant-owned tables. The migration job may use a more privileged user.
- Connection budget: `api replicas × DATABASE_POOL_MAX + worker replicas × (DATABASE_POOL_MAX + JOBS_POOL_MAX) + migration` stays under the server's limit.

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
api        ingress
worker     no ingress
migration  no ingress
database   private
```

Network location alone is never trusted: service-to-service calls are authenticated.

## Observability

Structured JSON logs, metrics and traces through OpenTelemetry; the backend is Control's or an optional component's concern (ADR-012). Logs never contain credentials, tokens, keys, secrets, checkout or portal URLs.

## What Control validates after a deployment

Platform makes these verifiable: migration job succeeded, API ready, worker healthy, the expected release running, a basic authenticated request answered. A provider reporting « deployed » is not enough.

## Rollback

Redeploying a previous release (its digest) is Control's explicit decision. It never implies a database rollback: backward-compatible migrations keep the previous release working.

## Not owned by this repository

Infrastructure tooling and provider implementations, placement, environments, DNS and TLS, backups and restores, database provider migrations, rollout and rollback decisions: Pilo Control (ADR-005, ADR-012).

## Local development

`docker compose up` provides PostgreSQL and Mailpit; the API and the worker run from the workspace with the same environment contract (`docs/DEVELOPMENT.md`). The image can be built and run locally with `docker build -t platform .`.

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
