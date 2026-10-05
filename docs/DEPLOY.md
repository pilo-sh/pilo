# Platform — Deployment

> Deployment, operations and provider-portability contract of a Platform instance.

## Who deploys

Platform is deployed by **Pilo**, one dedicated instance per customer (ADR-007):

```text
this repository
  → immutable OCI image (one per commit, pushed to the registry)
  → runtime contract: commands, environment, health checks, migration job

Pilo (control plane, separate repository)
  → provisions each instance: API, migration job, worker, PostgreSQL, DNS, TLS, secrets
  → upgrades every instance to a new image version
  → monitors instances and gives the founder an admin interface
```

This repository never contains customer- or instance-specific deployment configuration. The rest of this document is the contract Pilo relies on.

## Objectives

Platform must be deployable on different infrastructure providers without application-code changes.

The provider is an infrastructure choice, not a business dependency.

Provider changes must not require changes to:

- domain code;
- application use cases;
- controllers;
- repositories;
- the application Docker contract.

Stateless migration should be highly automated. Stateful migration remains controlled.

## Hostnames

Each instance gets its own hostname from Pilo, for example:

```text
api.pilo.pilo.sh
```

Custom domains may follow. Platform never depends on its hostname, and consumers never depend on provider-generated hostnames.

## Runtime topology

```text
pilo-platform
├── api       # NestJS HTTP service
├── worker    # pg-boss consumers
└── migration # one-shot migration runner
```

Persistent dependency:

```text
PostgreSQL
```

API and worker are independent deployment/scaling units.

## Container-first

All application workloads are distributed as standard OCI images.

```text
source
  ↓
CI
  ↓
OCI image
  ↓
registry
  ↓
provider
```

## Immutable artifact

Build once per commit.

Example:

```text
ghcr.io/pilo/platform:sha-abc123
```

Promote the exact same image from staging to production.

Never rebuild application code during promotion.

## Process commands

API:

```bash
node apps/api/dist/main.js
```

Worker:

```bash
node apps/worker/dist/main.js
```

Migration:

```bash
node tools/migrate/dist/migrate.js
```

A provider configures only:

- image;
- command;
- environment;
- resources;
- replicas.

## Environment contract

Application runtime configuration is exposed through stable environment variables.

Typical variables:

```text
NODE_ENV
PORT
DATABASE_URL
ADMIN_SECRET
ENCRYPTION_KEY
JOBS_POOL_MAX
AUTH_SECRET
LOG_LEVEL
OTEL_SERVICE_NAME
OTEL_EXPORTER_OTLP_ENDPOINT
```

Actual definitions live in `libs/shared/config`.

Configuration must be typed and validated at startup.

Application business code must not read arbitrary `process.env`.

Provider-specific variables such as `DIGITALOCEAN_*`, `GCP_*`, or `AWS_*` must not appear in application code.

## Secrets

Secrets are injected at runtime.

Platform must not know whether secrets come from DigitalOcean, GCP, AWS, Vault, or another secret store.

Secrets must never be committed to:

- Git;
- `deploy/*.yaml`;
- committed tfvars;
- Docker images;
- Dockerfiles;
- logs.

Secret rotation must not require an application rebuild.

## Infrastructure as Code

Infrastructure is provisioned by Pilo with OpenTofu, outside this repository. The target structure of that tooling is:

```text
infra/
├── modules/
│   ├── api/
│   ├── worker/
│   ├── database/
│   ├── networking/
│   ├── dns/
│   ├── secrets/
│   └── observability/
├── providers/
│   ├── digitalocean/
│   ├── gcp/
│   └── local/
└── environments/
    ├── staging/
    └── production/
```

Provider differences remain inside `infra/providers/<provider>`.

## Provider capabilities

Every supported provider must provide:

- OCI container runtime;
- HTTP ingress;
- TLS;
- persistent worker runtime;
- PostgreSQL connectivity;
- secret injection;
- health checks;
- structured logs;
- OpenTelemetry connectivity;
- configurable resources;
- configurable replica count.

## Provider configuration

Provider selection is configuration-driven.

Example:

```yaml
provider: digitalocean
region: fra1

api:
  replicas: 2
  cpu: 1
  memory: 1024

worker:
  replicas: 1
  cpu: 1
  memory: 1024

database:
  engine: postgres
  managed: true
```

Changing the provider selects another infrastructure implementation.

## Portability contract

Platform runtime contract:

```text
OCI container
+
PostgreSQL
+
HTTP
+
environment variables
+
OpenTelemetry
```

Provider-specific optimizations are allowed only when they remain confined to infrastructure.

## Deployment configuration

Per-instance deployment configuration is generated and stored by Pilo, never in this repository.

Example of what Pilo keeps for one instance:

```yaml
provider: digitalocean
region: fra1

image:
  repository: ghcr.io/pilo/platform
  tag: sha-abc123

api:
  hostname: api.pilo.pilo.sh
  replicas: 2

worker:
  replicas: 1

database:
  managed: true

observability:
  enabled: true
```

No secrets in these files.

## Environments

Standard environments:

```text
local
staging
production
```

Each environment owns:

- API deployment;
- worker deployment;
- PostgreSQL;
- secrets;
- IaC state;
- configuration.

Staging and production never share PostgreSQL.

## Local development

Use Docker Compose or equivalent for infrastructure.

Minimum local topology:

- PostgreSQL;
- Platform API;
- Platform Worker.

Local development should preserve the same application environment contract as production.

## Database

Platform depends on standard PostgreSQL.

Possible providers include:

- DigitalOcean Managed PostgreSQL;
- Google Cloud SQL;
- AWS RDS;
- Neon;
- self-managed PostgreSQL.

Avoid unnecessary provider-specific PostgreSQL extensions.

Database user: the API and the worker connect with a user that is neither superuser nor `BYPASSRLS`, otherwise row level security does not apply (docs/SECURITY.md → Multi-tenancy). It may own the tables: row level security is forced on tenant-owned tables. Managed providers' default admin users are often superusers or `BYPASSRLS`: create a dedicated user for the instance.

## Stateless vs stateful portability

Stateless:

- API;
- worker;
- migration runner.

These should be recreatable automatically.

Stateful:

- PostgreSQL.

Changing database provider requires an explicit data migration workflow.

## Database provider migration

```text
old PostgreSQL
    ↓
backup / replication / controlled migration
    ↓
new PostgreSQL
    ↓
data validation
    ↓
application validation
    ↓
cutover
```

Never destroy the old production database automatically.

## Database backups

Production must have:

- automatic backups;
- a retention policy;
- restore capability;
- a documented restore procedure.

A backup strategy is incomplete if restore has never been validated.

## Database migrations

Migrations run in one dedicated process. It applies the versioned SQL migrations, then installs or upgrades the pg-boss schema; API and worker replicas never change the schema.

Never run migrations automatically from every API replica.

```text
release
   ↓
single migration job
   ↓
success?
├── no → abort
└── yes
      ↓
   deploy API
      ↓
   deploy workers
```

## Backward-compatible migrations

Prefer:

```text
expand
  ↓
deploy compatible code
  ↓
backfill
  ↓
switch
  ↓
contract later
```

Avoid destructive migration and code adoption in the same release.

## CI

Provider-independent pipeline:

```text
checkout
   ↓
pnpm install
   ↓
lint
   ↓
typecheck
   ↓
unit tests
   ↓
integration tests
   ↓
build
   ↓
OCI image
   ↓
security checks
   ↓
push registry
```

## Registry

Initial registry:

```text
GHCR
```

Use immutable Git SHA tags as the release source of truth.

## CD

Inputs:

```text
artifact
+
environment
+
provider
```

Pipeline:

```text
select provider
      ↓
OpenTofu plan/apply
      ↓
database migration
      ↓
deploy API
      ↓
deploy workers
      ↓
health checks
      ↓
smoke tests
      ↓
traffic validation
```

## Deployment interface

Deployments are triggered by Pilo (instance creation, upgrade, rollback). Platform's CI only builds, tests and publishes the image.

Pilo's own staging environment is a regular Pilo instance.

## Initial provider

Initial implementation:

```text
DNS
└── Cloudflare

Registry
└── GHCR

Compute
└── DigitalOcean App Platform
    ├── Platform API
    └── Platform Worker

Database
└── DigitalOcean Managed PostgreSQL

IaC
└── OpenTofu

CI/CD
└── GitHub Actions

Observability
└── OpenTelemetry
```

DigitalOcean is the first provider, not an architectural dependency.

## DNS

DNS stays independent from compute.

Instance hostnames (`api.<slug>.pilo.sh`) are managed by Pilo.

Cloudflare DNS is the initial DNS provider.

## TLS

Staging and production use HTTPS.

Public certificates are handled by ingress/provider/DNS infrastructure.

## Service authentication

Network location alone is not trusted.

Service-to-service requests use TLS plus explicit service authentication.

Avoid mandatory dependence on a cloud-provider IAM mechanism if that would block future provider migration.

## Health checks

API exposes:

```text
/health/live
/health/ready
```

Liveness verifies the process.

Readiness verifies ability to serve traffic and may check PostgreSQL and critical runtime dependencies.

## Worker health

Worker health must make visible at least:

- process alive;
- PostgreSQL reachable;
- pg-boss connected;
- consumers initialized.

## Graceful shutdown

API and worker must support `SIGTERM` and `SIGINT`.

API shutdown:

1. mark unready;
2. stop accepting new requests;
3. finish active requests;
4. close PostgreSQL pool;
5. flush telemetry;
6. exit.

Worker shutdown:

1. stop consuming new jobs;
2. finish or safely release active jobs;
3. stop pg-boss;
4. close PostgreSQL pool;
5. flush telemetry;
6. exit.

## Scaling

API and workers scale independently.

API scaling signals may include:

- HTTP load;
- latency;
- CPU;
- memory.

Worker scaling signals may include:

- queue depth;
- job latency;
- CPU;
- memory.

## PostgreSQL connection budget

Always account for:

```text
(API replicas × API pool size)
+
(worker replicas × worker pool size)
+
operational/migration connections
```

Autoscaling must not saturate PostgreSQL.

## Observability

Use OpenTelemetry as the provider-independent observability contract.

Platform emits:

- traces;
- metrics;
- log correlation.

The backend may change without business-code changes.

## Logging

Logs are structured JSON.

Relevant fields may include:

- timestamp;
- level;
- service;
- environment;
- requestId;
- traceId;
- userId;
- organizationId;
- projectId;
- jobId;
- event.

Never log credentials, passwords, access tokens, refresh tokens, private keys, or secrets.

## Metrics

Minimum recommended metrics:

- HTTP request count;
- HTTP latency;
- HTTP error rate;
- active DB connections;
- DB query latency;
- job count;
- job failures;
- job retries;
- job duration;
- queue depth;
- process CPU;
- process memory.

## Alerts

Initial alerts should remain actionable:

- API unavailable;
- high error rate;
- database unavailable;
- worker unavailable;
- persistent job failures;
- database connection saturation;
- migration failure.

## Deployment validation

A provider reporting "deployment successful" is not enough.

Validate:

- API readiness;
- worker health;
- database connectivity;
- smoke tests;
- expected deployed version.

## Smoke tests

After deployment, verify at least:

- health endpoint;
- basic authenticated API request;
- database read;
- safe database write when appropriate;
- critical integration availability when appropriate.

## Rollback

Application rollback redeploys a previously validated immutable image.

Do not assume application rollback implies database rollback.

Destructive migrations require their own explicit strategy.

## IaC state

OpenTofu state is:

- remote;
- encrypted;
- access-controlled.

Staging and production use separate states.

## Infrastructure changes

Production infrastructure changes flow through:

```text
OpenTofu plan
      ↓
review / validation
      ↓
apply
```

Persistent manual provider changes must be reconciled back into IaC.

## Security scanning

CI should support:

- dependency vulnerability scanning;
- container vulnerability scanning;
- secret scanning.

## Container security

Images should:

- use a minimal runtime base;
- run as non-root where practical;
- contain no secrets;
- contain runtime dependencies only;
- use multi-stage builds where useful.

## Network exposure

Only the API requires ingress.

```text
API       ingress
Worker    no public ingress
Migration no public ingress
Database  restricted access
```

Prefer private networking, firewall restrictions, and TLS for PostgreSQL where supported.

## Provider migration

Example stateless provider migration:

1. configure new provider;
2. provision target infrastructure;
3. deploy the same OCI image;
4. inject secrets;
5. verify health;
6. run smoke tests.

If PostgreSQL also moves:

7. provision target DB;
8. migrate or replicate data;
9. validate consistency;
10. switch application DB;
11. validate application;
12. update DNS;
13. monitor;
14. preserve rollback window;
15. remove old infrastructure later.

## Automated operations

Should be automatable:

- lint;
- typecheck;
- tests;
- builds;
- image creation;
- registry push;
- IaC validation;
- infrastructure provisioning;
- stateless deployment;
- secret injection;
- migration execution;
- health checks;
- smoke tests;
- DNS updates;
- application rollback.

## Controlled production operations

Require explicit validation:

- destructive database migrations;
- database provider migrations;
- final data cutover;
- deletion of old production infrastructure;
- critical secret rotation;
- major networking changes;
- irreversible data transformations.

## Agent rules

1. Never introduce provider-specific dependencies into business code.
2. Keep provider differences under `infra/providers`.
3. Never rebuild during staging-to-production promotion.
4. Use immutable Git SHA image references.
5. Never run DB migrations from every API replica.
6. Never destroy a production DB during automatic provider switching.
7. Never commit secrets.
8. Keep API and worker independently scalable.
9. Never depend on a fixed hostname; Pilo assigns each instance's hostname.
10. Do not publicly expose worker or migration runner.
11. A deployment is incomplete until health checks and smoke tests pass.
12. Keep staging and production isolated.
13. Treat database migration as stateful and controlled.
14. Keep permanent infrastructure changes represented in OpenTofu.
15. Preserve application rollback capability.
16. Favor OCI, PostgreSQL, HTTP and OpenTelemetry over provider-specific primitives.
17. Do not introduce Kubernetes or additional infrastructure without a measurable need.

## Explicit non-goals

Not initially targeted:

- active-active multi-cloud;
- cross-cloud automatic PostgreSQL failover;
- Kubernetes;
- service mesh;
- custom deployment orchestrator;
- custom cloud abstraction framework;
- multi-region database;
- zero-downtime provider migration at any cost.
