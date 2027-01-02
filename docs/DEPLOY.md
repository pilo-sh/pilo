# Pilo — Deployment

> What Pilo publishes and what it guarantees at runtime. Pilo never deploys itself (ADR-012, kept by ADR-015).

## Who does what

```text
The operator knows where Pilo runs.
Pilo knows how Pilo is doing.
```

```text
this repository
  → one immutable OCI image per release of the `platform` component
  → the release's technical metadata (version, digest, processes, migration job)
  → the runtime contract below: commands, environment, health, migration rules

the operator's deployment tooling (outside this repository)
  → chooses the release each instance runs
  → composes and deploys each instance: placement, network, PostgreSQL, secrets, DNS, TLS
  → runs the migration job, then the processes, by image digest
  → decides upgrades and rollbacks
```

Pilo contains no deployment mechanism and no knowledge of its host: no image pulls, restarts, cloud provider APIs, hosts, nodes, regions or placement. It never asks the operator's tooling for anything. This repository holds no customer- or instance-specific deployment configuration.

## The `platform` component

`release.json` describes Pilo as the `platform` component (`componentId = platform`, `kind = core`). One release is **one image**, run three ways:

```text
api        long-running HTTP process          node apps/api/dist/main.js
worker     long-running job consumer          node apps/worker/dist/main.js
migration  one-shot job, before api/worker    node tools/migrate/dist/migrate.js
```

The API and the worker are independent processes, scaled independently. The migration is never a service. The API also serves the admin console's static files (`/console/`): the console is part of the image, not a process of its own.

Billing providers run inside the `api` and `worker` processes (ADR-016): selling through Stripe needs no other image, no setting in the environment, and only egress to Stripe's API. The SaaS connects its Stripe account from the console; its secrets are stored encrypted with `ENCRYPTION_KEY` (`docs/BILLING.md`).

## Release pipeline

A release of `platform` is a semver git tag `vX.Y.Z` on `main`:

Before the tag, the CI workflow is run on `main` by hand (`gh workflow run ci.yml --ref main`) and the tag is only put on a commit it passed. Pull requests are proven one by one; a merge only rebuilds the image, to keep the build cache warm, so what several merges give together is proven by this run alone (#428).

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
```

Rules:

- **One version, one digest, forever.** `X.Y.Z` designates exactly one digest. The workflow refuses a version that already exists; this check is only a guard (two pipelines racing, or a manual push, could still reach the registry), so an operator that records releases refuses a second digest for a known version. A new artifact needs a new version.
- **The digest is the identity.** Instances run `ghcr.io/pilo-sh/pilo@sha256:…`, never `pilo:X.Y.Z`; the version tag is for human discovery. Nothing deploys `latest` or a mutable tag.
- **Accepted and scanned before published.** The image is pushed once, untagged; the acceptance (below) and the blocking scan run on that exact digest, pulled back from the registry. Only then does the version tag point at it. A refused digest stays untagged and unregistered: nothing deploys it.
- **Build once.** The image accepted, scanned, tagged and described is the one built once: nothing is rebuilt after validation, nor for an environment.
- **Publishing deploys nothing.** Publishing a release is separate from any instance: an instance changes version only when its operator decides it explicitly.
- **The pipeline publishes, never the runtime.** A running Pilo registers itself nowhere.
- Pull requests and `main` build the image in CI (`Container image` job) without pushing it.

`release.json`, the technical release as an operator's tooling reads it:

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

`schemaVersion` versions this format, so that its readers (operators' tooling, audit) never guess which generation they read. `source.commit` links an installed digest back to its source revision.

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
- no development tool: better-auth's optional peers drizzle-kit and vitest (its CLI and test helpers, unused by Pilo) are removed from its manifest at install (`.pnpmfile.cjs`, #94), so no production install brings development tools; the image acceptance checks it.

**No private dependency**: every package installs from the public npm registry without a token. The console's design system is `@pilo/ui`, in this repository (`libs/shared/ui`).

**Provenance and SBOM**: attached to the image by the build (`provenance: true`, `sbom: true`).

**Signature** (keyless). The release workflow signs the published digest with its own GitHub OIDC identity (cosign `sign-blob` on the image's manifest, whose sha256 is the digest; no stored key). The Sigstore bundle v0.3 (signature, certificate, transparency log entry, timestamp) is self-contained and published next to the image, with the manifest it signs: `ghcr.io/pilo-sh/pilo:v<version>.sigstore`, annotated `dev.pilo.signed-digest`. `release.json` gives `sourceCommit` and `signature.bundle`.

**What an operator verifies, before deploying** (offline: no call to Rekor, Fulcio or TUF; cosign and the Sigstore trusted root belong to the operator's host, never to the artifact). The expected identity comes from the operator's own policy and the release's version, never from the artifact:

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

The certificate also states a GitHub-hosted runner (Fulcio's runner environment extension), which the operator's policy should require. Verifying belongs to the operator's tooling, outside this repository; a release that cannot be verified should not be deployed.

**Public transparency log (accepted).** Keyless signing records, permanently and publicly, the repository's name, the workflow, the tag, the commit and the digest in Sigstore's log; never code nor secrets. It was explicitly accepted for this repository, in exchange for having no long-lived signing key. The repository is `pilo-sh/pilo` since 2026-12-06 (#300): the releases since then are recorded under that name, which the user accepted when releasing them.

**Pinned actions.** Every action of the workflows is pinned to a full commit SHA (an architecture test checks it): the release jobs hold `contents`, `packages` and `id-token` write permissions, and a moved tag must never change the code that builds, pushes and signs.

**What CI proves, and what only a release proves**: every pull request proves the build, the acceptance and the blocking scan of both images. Pushing by digest, tagging that digest, signing it and publishing its bundle run only in a real release (a tag on `main`, decided explicitly).

## Runtime hardening

The image supports the runtime hardening an operator applies (ADR-011 § 13). Its acceptance runs every process (migration job, API, worker) under it, and check it is in effect:

- **read-only root filesystem** (`--read-only`): no process writes to disk, so no `tmpfs` is needed;
- **no Linux capability** (`--cap-drop=ALL`; the bounding set is empty);
- **no privilege escalation** (`no-new-privileges`);
- **CPU, memory and PID limits**. Tested with `api` and `worker`: 1 CPU, 512 MB, 256 PIDs. These are test values, not a sizing recommendation: the operator sizes instances.

Applying them, with network policies, is the operator's (ADR-011 § 13).

## Image

`Dockerfile`, multi-stage:

- built from sources only (`.dockerignore` keeps local state, build output and env files out);
- runtime dependencies only, no sources or tests; install scripts disabled (no git hooks in an image);
- the console as its static output only (`apps/console/.output/public`): no source, server bundle or dependency;
- runs as the non-root `node` user;
- contains no secret and no instance configuration: everything is injected at runtime;
- default command: the API; the worker and the migration job override the command.

## Acceptance

`scripts/image-acceptance.sh <image>` checks the contract operators rely on, without knowing what the application does. CI runs it on every pull request, and the release workflow before publishing:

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

This is also the shape of the component's description for an operator: artifact (digest), roles (`api`, `worker`), deployment job (`migration`), health (liveness, readiness), protocols (none yet), configuration (the runtime contract).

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
- Migrations are backward compatible: the previous release keeps working on the new schema (every instance, self-hosted or hosted, is upgraded in place; a rollback redeploys a previous release on the migrated schema).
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
OPERATOR_API_KEY
INSTANCE_MODE
CONSOLE_HOST
CONSOLE_PLATFORM_URL
SETUP_TOKEN
LOG_LEVEL
OTEL_SERVICE_NAME
OTEL_EXPORTER_OTLP_ENDPOINT
```

- `INSTANCE_ID`: the instance's identifier, chosen by the operator, globally unique and never reused. The migration job records it on its first run; afterwards the migration job, the API and the worker refuse to start if it differs, so a configuration error never points an instance at another database. Restoring a backup keeps the instance's identifier; cloning an instance under another identifier is a separate procedure, not yet defined.
- `ADMIN_SECRET` (optional, secret): accepted on the admin API as a bearer credential with every admin scope. Unset, the admin API takes console sessions and admin API keys only.
- `OPERATOR_API_KEY` (optional, secret, at least 32 characters, different from `ADMIN_SECRET`): the key of the operator API, for an operator serving several applications from the instance (→ Operator API). Unset, as on a self-hosted instance, that API does not exist. Set, the instance is **operated** (→ Operated instance); it is set together with `CONSOLE_PLATFORM_URL`, and the API refuses to start with one of the two alone.
- `INSTANCE_MODE` (optional, `self-hosted` or `operated`): who runs the instance, for a process that does not hold the operator key. **The worker of an operated instance must be given `INSTANCE_MODE=operated`** (or the API's environment, where the presence of `OPERATOR_API_KEY` says the same; the worker never uses the key): the mode decides what the worker may connect to (`docs/SECURITY.md` → Outbound connections). The API needs no `INSTANCE_MODE`, its operator key says it; a mode that contradicts the key (`self-hosted` with a key, or, for the API, `operated` without one) refuses to start. The migration job needs none and reads none. A self-hosted instance sets it nowhere.
  - **The worker never takes its own word for it (#401).** The API, which knows the mode for sure, records it in the database each time it starts, before it serves anything. The worker reads it before it consumes anything and refuses to start when its configuration says otherwise, with the variable to set: `This instance is operated, and the worker is not configured for it: set INSTANCE_MODE=operated on the worker`, or, the other way round, a worker given `INSTANCE_MODE=operated` on an instance whose API has no operator key. A worker that forgot the variable therefore stops; it never runs an operated instance with the self-hosted policy.
  - **Nothing recorded yet** (a fresh database, or the first deployment of a release with this rule): the worker waits up to 60 seconds for the API to record the mode, then fails with `The instance's mode is not recorded yet`, and whatever runs it starts it again. The API and the worker may be started together; a worker alone, without an API of this release ever started on the database, does not run.
  - **An instance that changes hands.** The API restarted with (or without) its operator key records the new mode and says so in its logs (warn). A worker still running in the previous mode reads the recorded mode every 30 seconds: it stops itself (`Worker stopping: …`, non-zero exit), and does not start again until its configuration agrees. Deploy both processes with the new configuration together.
  - The worker writes its mode in its start line (`Worker started: consuming jobs (operated instance)`).
- `PORT`: the API's port (default `3000`). Optional for the worker: set, the worker serves `/health/live` and `/health/ready` on it, and nothing else (→ Health).
- `CONSOLE_HOST` (optional): the host name alone (`admin.example.com`) the admin console, its sign-in and the admin API answer on (`404` on any other host). Unset, they answer on every host the API serves. Set, the console lives at the root of that host (`https://admin.example.com/customers`) for every page request outside the API's own paths (`/v1`, `/health`, `/openapi.json`, `/docs`); a page asked under `/console/…` is redirected there, while the console's files stay under `/console/` (#323).
- `CONSOLE_PLATFORM_URL` (optional, HTTPS, no trailing slash, e.g. `https://platform.example.com/v1`): turns the console's cloud mode on (ADR-022 § 3). The console then shows its sign-up, sign-in and application screens and calls this platform API for them (`docs/CONSOLE_PLATFORM.md`, the contract any operator may implement), and nothing of the instance itself (→ Operated instance). Set together with `OPERATOR_API_KEY`, never alone. The console reads it from `GET /v1/admin/console`, and its page may then call that origin (`Content-Security-Policy: connect-src`), and no other. Unset (self-hosted), nothing changes: the console signs its admins in itself and none of these screens exists.
- `SETUP_TOKEN` (optional, secret, 32 to 256 characters): a setup token the operator chooses, accepted at first run next to the one written to the logs, for platforms whose logs are hard to read (#318). Open `<console>/setup#<SETUP_TOKEN>`. The API never logs its value, only that it is accepted; once the owner exists it stops working like every setup token, and it can be removed from the configuration. Refused together with `OPERATOR_API_KEY`: an operated instance has no first run.

First run (ADR-015 § 4): while the instance has no admin, the API writes a link to the console's first-run page to its logs at start, holding a one-time setup token after its `#` (warn level: keep `LOG_LEVEL` at `warn` or more verbose for the first start). The link is `https://<CONSOLE_HOST>/setup#<token>`, or `/console/setup#<token>` when `CONSOLE_HOST` is not set. Open it, create the owner account, and the token stops working. Browsers never send a fragment, so the token stays out of request lines and proxy logs. The console's session cookie is `Secure`: serve the console over HTTPS (TLS at the proxy or load balancer), or on `http://localhost` in development.

Operated instance (ADR-022 § 8, #387): an instance configured with `OPERATOR_API_KEY` and `CONSOLE_PLATFORM_URL` is run through the operator API, and the people who sign in to its console are developers who each manage their applications, never the instance. What is about the instance as a whole does not exist there:

- **no first run:** it issues no setup token at start, and `GET` and `POST /v1/admin/setup` do not exist. It needs no admin with a password, and can have none;
- **no password:** `POST /v1/admin/session` (sign-in with a password) and `PUT /v1/admin/session/password` do not exist. People sign in with the one-time token the operator opens for them (→ Operator API);
- **no admin management from the console:** `POST /v1/admin/admins`, `PATCH` and `DELETE /v1/admin/admins/{id}` do not exist; the operator API decides who administers an application. `GET /v1/admin/admins` still lists them;
- **no instance setting:** `PUT /v1/admin/webhooks/settings` (private addresses for webhooks) does not exist. A value stored before the instance became operated no longer applies: private addresses are always refused there (`docs/SECURITY.md` → Outbound connections).

Each of these routes answers `404 NOT_ON_OPERATED_INSTANCE`, whatever is presented. Everything else of the admin API acts on one application and is unchanged. Turning a self-hosted instance into an operated one leaves its admins with a password in the database, unable to sign in: give them access again through the operator API (`PUT /v1/operator/applications/{applicationId}/principals/{externalId}`).
- No issuer is trusted for admin tokens: the admin API accepts no JWT, whoever signed it (#562), and the acceptance checks it.

No provider-specific variable (`DIGITALOCEAN_*`, `GCP_*`, `AWS_*`…) appears in application code.

## Secrets

Injected at runtime by whoever runs the instance; Pilo does not know which secret store provides them. Never in Git, images, Dockerfiles or logs. Rotating a secret never requires a rebuild.

Secrets configured through the admin API (OAuth clients, email settings) are instance data, encrypted at rest with `ENCRYPTION_KEY`; the operator's tooling never receives them. Payment provider credentials are the same: entered by the admin, encrypted with `ENCRYPTION_KEY`, decrypted only for a call to the provider (ADR-016). Neither the operator's tooling nor any deployment artifact ever carries them.

## Database

Standard PostgreSQL, no provider-specific extension.

- The API and the worker connect with a user that is neither superuser nor `BYPASSRLS`, otherwise row level security does not apply (`docs/SECURITY.md` → Multi-tenancy). It may own the tables: row level security is forced on tenant-owned tables. The migration job may use a more privileged user.
- Connection budget: `api replicas × (DATABASE_POOL_MAX + 1) + worker replicas × (DATABASE_POOL_MAX + JOBS_POOL_MAX) + migration` stays under the server's limit. The `+ 1` is the API's own audit connection (ADR-013 § 10), kept apart so that a saturated business pool never holds the security audit.

### Operator API

An operator serving several applications from one instance (Pilo's cloud, ADR-022) manages them through the operator API, `/v1/operator/…`: an HTTP API of the instance, called by the operator's own backend. It replaces the SQL functions of the `cloud` schema (#325), which migration `0076_drop_cloud_schema` drops: the operator holds no database credential of the instance, and the database role it used is deleted at the host.

- **Credential:** `Authorization: Bearer <OPERATOR_API_KEY>`, compared in constant time. The key is a secret of the environment (→ Environment contract), held by the operator's backend only.
- **Without `OPERATOR_API_KEY` the routes do not exist:** they answer `404 NOT_FOUND` like an unknown path, whatever is presented. A self-hosted instance exposes no operator surface.
- **Its own audience** (ADR-013): a console session, an admin API key, the admin secret or a runtime API key never opens it (`401 UNAUTHENTICATED`), and the operator key opens nothing of the admin or runtime APIs. It answers on every host the API serves, not on `CONSOLE_HOST` only.

| Route | Body | Success | Errors |
|---|---|---|---|
| `POST /v1/operator/applications` | `{slug, name, owner: {externalId, email, name}}`, or `{slug, name, group: {externalId}}` (exactly one of `owner` and `group`) | `201 {id, slug, name}`: the application, its own copy of the built-in roles and its owner, created together or not at all. With `group`, it is created in that group, whose people hold their role in it at once and whose owners are its owners. The slug names it in the console's address, so the console's own words (`settings`, `sign-in`, `products`, `workspaces`, `invitations`…) are refused | `409 APPLICATION_SLUG_TAKEN`, `422 APPLICATION_SLUG_RESERVED`, `404 GROUP_NOT_FOUND`, `409 GROUP_HAS_NO_OWNER`, `400 INVALID_REQUEST` (both or neither of `owner` and `group`) |
| `DELETE /v1/operator/applications/{applicationId}` | – | `204`: the application and everything it owns are removed together or not at all, and cannot be restored (→ Deleting an application) | `404 APPLICATION_NOT_FOUND`, `409 APPLICATION_IS_DEFAULT` (the instance's default application is never deleted), `409 APPLICATION_DELETION_BLOCKED`, `400 INVALID_REQUEST` (an id that is not an application's) |
| `PATCH /v1/operator/applications/{applicationId}` | `{group: {externalId} \| null}` | `200 {id, slug, name, group: {externalId} \| null}`: puts the application in a group, moves it to another one, or takes it out of any (`null`), in one transaction (→ Groups of applications). Moving it where it is changes nothing | `404 APPLICATION_NOT_FOUND`, `404 GROUP_NOT_FOUND`, `409 GROUP_HAS_NO_OWNER`, `409 APPLICATION_IS_DEFAULT`, `400 INVALID_REQUEST` |
| `GET /v1/operator/principals/{externalId}/applications` | – | `200 {items: [{id, slug, name, role, soleOwner, createdAt, group}]}`, by name: the applications the person administers, in themselves or through a group, with the role that applies in each, whether they are its only owner (`soleOwner`: their role there is `owner` and no other admin of the application is one; for a grouped application, no other owner of its group), and the group they reach it through (`group: {externalId}`, `null` for a role held in the application itself); empty for an unknown person | `400 INVALID_REQUEST` |
| `PUT /v1/operator/applications/{applicationId}/principals/{externalId}` | `{email, name, role}` | `200 {adminId, role}`: makes the person the operator knows as `externalId` an admin of the application, or changes their role there (`owner`, `admin`, `read-only`). Creates them the first time, without a password, and refreshes their email and name otherwise. Idempotent | `404 APPLICATION_NOT_FOUND`, `409 APPLICATION_LAST_OWNER`, `409 APPLICATION_GROUPED` (a grouped application: give the role in its group), `400 INVALID_REQUEST` |
| `DELETE /v1/operator/applications/{applicationId}/principals/{externalId}` | – | `204`: takes them out of the application; a person left without any application or group is removed, with their sessions | `404 APPLICATION_NOT_FOUND`, `409 APPLICATION_GROUPED` (a grouped application: take them out of its group), `404 PRINCIPAL_NOT_FOUND` (unknown, or no admin there), `409 APPLICATION_LAST_OWNER`, `400 INVALID_REQUEST` |
| `PATCH /v1/operator/principals/{externalId}` | `{email?, name?}`, at least one | `200 {externalId, email, name}`: changes the display copy of the person's email, name or both, once for every application they administer; what is left out is unchanged | `404 PRINCIPAL_NOT_FOUND`, `400 INVALID_REQUEST` (neither field, an invalid one, an unknown one) |
| `DELETE /v1/operator/principals/{externalId}` | – | `204`: removes the person from every application and every group, with their console sessions and one-time sign-in tokens, together or not at all (→ Acting on a person as a whole) | `404 PRINCIPAL_NOT_FOUND`, `409 PRINCIPAL_SOLE_OWNER` with `details: {applications: [{id, slug, name}]}`, `400 INVALID_REQUEST` |
| `POST /v1/operator/principals/{externalId}/sessions` | – | `201 {token, expiresAt}`: a one-time sign-in token for the person, valid one minute and stored as its digest only. The operator, which authenticated the person itself, hands it to the console, which exchanges it for the person's session (`POST /v1/admin/session/exchange`). Never log it | `404 PRINCIPAL_NOT_FOUND` (unknown, or administers no application, in itself or through a group), `400 INVALID_REQUEST` |
| `POST /v1/operator/applications/{applicationId}/principals/{externalId}/admin-keys` | `{name, grantId, scopes?, expiresAt?}` | `201`, the admin API key with `applicationId`, `grantId` and its `secret`, once (`Cache-Control: no-store`): an admin key of the person in the application, once they authorized it on the operator's side (ADR-030), bounded by their role there now and at each request exactly like one they created in the console, where it is listed (`origin: operator`) and revocable. Without `scopes`, the read scopes of their role. `grantId` is the operator's identifier of that authorization, spent once per application. Never log the secret | `403 INSUFFICIENT_SCOPE`, `404 PRINCIPAL_NOT_FOUND`, `404 APPLICATION_NOT_FOUND` (an application they do not administer), `409 ADMIN_KEY_GRANT_TAKEN`, `400 INVALID_REQUEST` |
| `GET /v1/operator/principals/{externalId}/admin-keys` | – | `200 {items}`: the keys the operator made for the person, in each application they administer now, revoked ones included, each with `applicationId`, `grantId`, `usableScopes` and `status`; never a secret, nor a key created in the console; empty for an unknown person | `400 INVALID_REQUEST` |
| `DELETE /v1/operator/applications/{applicationId}/admin-keys/{id}` | – | `204`: revokes a key the operator made, at once; it stays listed | `404 ADMIN_KEY_NOT_FOUND` (unknown, of another application, or created in the console), `400 INVALID_REQUEST` |
| `PUT /v1/operator/groups/{groupExternalId}` | `{name?: string \| null}` | `200 {externalId, name, createdAt, updatedAt}`: creates the group, or changes the display copy of its name; a `name` left out or `null` is no name. Idempotent | `400 INVALID_REQUEST` |
| `GET /v1/operator/groups/{groupExternalId}` | – | `200 {externalId, name, createdAt, updatedAt, applications: [{id, slug, name, createdAt}], principalCount, ownerCount}`, its applications by name | `404 GROUP_NOT_FOUND`, `400 INVALID_REQUEST` |
| `DELETE /v1/operator/groups/{groupExternalId}` | – | `204`: deletes a group that holds no application, with the roles held in it; a person left without any application or group is removed, with their sessions | `404 GROUP_NOT_FOUND`, `409 GROUP_NOT_EMPTY`, `400 INVALID_REQUEST` |
| `GET /v1/operator/groups/{groupExternalId}/principals` | – (`?limit=&cursor=`) | `200 {items: [{externalId, email, name, role}], pageInfo: {nextCursor}}`, by the operator's id for the person | `404 GROUP_NOT_FOUND`, `400 INVALID_REQUEST` (also a cursor not of this list) |
| `PUT /v1/operator/groups/{groupExternalId}/principals/{externalId}` | `{email, name, role}` | `200 {adminId, role}`: gives the person a role in the group, or changes it: their role in every application of the group, present and future. Creates them the first time, without a password, and refreshes their email and name otherwise. Idempotent | `404 GROUP_NOT_FOUND`, `409 GROUP_SOLE_OWNER`, `400 INVALID_REQUEST` |
| `DELETE /v1/operator/groups/{groupExternalId}/principals/{externalId}` | – | `204`: takes the person out of the group, ending their role in every application of it, every console session and every one-time sign-in token of theirs, in one transaction; a person left without any application or group is removed | `404 GROUP_NOT_FOUND`, `404 PRINCIPAL_NOT_FOUND` (unknown, or no role in the group), `409 GROUP_SOLE_OWNER`, `400 INVALID_REQUEST` |

Every route also answers `401 UNAUTHENTICATED` without the key, and `404 NOT_FOUND` on an instance that has none. Errors use the API's envelope (`docs/API.md` → Errors).

Rules:

- `slug`: 1 to 63 lower-case letters, digits and inner hyphens; `name`: 1 to 100 characters;
- `externalId` and `groupExternalId`: the operator's ids for a person and for a group, 1 to 255 characters among letters, digits and `. _ : @ | -`. It alone identifies them: their email and name are a display copy, which may be an admin's or another person's and links them to nobody (ADR-022 § 4);
- an application always keeps an owner: its last one is neither demoted nor removed, whoever asks and whatever the concurrency (the console's own admin management takes the same lock);
- people created this way never sign in with a password, and the instance has no admin who does: with the operator key it has no first run, no password sign-in and no admin management of its own (→ Operated instance);
- every operation that passed authentication is recorded in the security audit log, success or failure, with `credential = 'operator'` (`docs/SECURITY.md` → Security audit log).

Acting on a person as a whole (#411) is what a platform needs when a developer changes their email or name, or deletes their account: one call, whatever the number of applications they administer.

- **`soleOwner`** in the listing and the applications of `409 PRINCIPAL_SOLE_OWNER` come from the same rule, the one that keeps an application its last owner: the person's role there is `owner` and the application counts no other owner, whoever that would be (another person of the operator, or an admin who signs in with a password). The listing says beforehand what would block the removal; only the removal's own answer is certain, since it is read under the lock of the admins' roles and the listing is not.
- **`PATCH`** changes one row: a person is the same in every application. The email and the name are normalized and bounded as in `PUT …/applications/{applicationId}/principals/{externalId}`, which keeps refreshing them too; the email stays a display copy that may be anybody's and identifies nobody. The person's open sessions show the change at their next request.
- **`DELETE`** removes, in one transaction under that lock, the person's membership of every application, their console sessions, their unspent sign-in tokens and the person. A role change or another removal made at the same time comes before or after it, never in between: an application never ends without an owner. Refused with `409 PRINCIPAL_SOLE_OWNER`, removing nothing, while the person is the only owner of at least one application: `details.applications` lists every one of them, by name. Give each another owner (`PUT`) or delete it (`DELETE /v1/operator/applications/{applicationId}`), then ask again. A person who still exists but administers no application is removed too. The applications themselves and their data are untouched.
- **Neither route reaches an admin who signs in with a password**: they are nobody the operator manages, whatever is given as `externalId` (`404 PRINCIPAL_NOT_FOUND`).

Groups of applications (#442, ADR-022 § 9) let an operator give a role once for every application of a team, and take it back in one operation. A group is the operator's id and a display name, nothing else: what it stands for (a workspace, a team) is the operator's.

- **One group at most per application**, set at creation (`group` instead of `owner`) or by `PATCH /v1/operator/applications/{applicationId}`. The instance's default application belongs to none.
- **One source of truth:** for a grouped application, a person's role is their role in the group, read at each request; nothing is copied into the application, and a role held in the application itself is never read. Routes that give, change or remove a role in a grouped application itself answer `409 APPLICATION_GROUPED`.
- **Next request:** a role changed in a group applies to the person's open sessions at their next request, in every application of the group. Taking them out of the group ends every console session and unspent sign-in token of theirs at once, whatever else they administer: they sign in again through the operator, and reach what is left to them.
- **Moving into a group** (which must have an owner) removes the roles held in the application itself in the same transaction: give a role in the group first to whoever must keep access. **From a group to another**, the new group's roles apply at the next request. **Out of any group**, the owners of the group it leaves become owners of the application itself, and nobody else keeps a role there.
- **A group that holds an application keeps an owner:** its last owner is neither demoted nor removed, from the group (`409 GROUP_SOLE_OWNER`) or as a whole (`409 PRINCIPAL_SOLE_OWNER`, naming each application of the group), and an application enters only a group with an owner (`409 GROUP_HAS_NO_OWNER`). These checks run under the lock of the admins' roles: two owners demoting each other at once leave one owner.
- **A group is deleted only once empty** (`409 GROUP_NOT_EMPTY`): move or delete its applications first. Deleting an application takes it out of its group; the group and its people stay.
- Every operation is audited: `operator.group_set`, `operator.group_deleted`, `operator.group_principal_role_set`, `operator.group_principal_removed`, `operator.application_moved`, and `operator.operation` for the readings.

Deleting an application (#384) is the operator's side of what its platform offers a developer: the console's account page refuses to delete the account of a developer who is the only owner of an application (`409 sole_owner`, `docs/CONSOLE_PLATFORM.md`), and the platform removes such an application by calling this route. It removes, in one transaction:

- **every row it owns, in every domain:** the rows of every table carrying `application_id` (accounts and their sessions, organizations, projects, catalog, billing, usage and credits, application data, API keys, settings, email templates, webhook endpoints, their events and deliveries…). The tables are read from PostgreSQL's catalog, so a table added by a later release is covered;
- **its admins' memberships**, and the people left without any application, with their console sessions and one-time sign-in tokens. A person who administers another application keeps it and their session; an admin of the instance who signs in with a password is never removed;
- **its queued jobs**, whatever their state (emails to send, webhook deliveries, periodic work);
- **the application itself:** its slug is free again, and its id is never reused.

What to know before calling it:

- **it cannot be undone**, and nothing is kept aside: back up first what must be kept;
- **no webhook event is sent** (`organization.deleted`, `member.removed`…): the application's endpoints and their pending deliveries are removed with it, and the backend they notified belongs to the application that is going. Its runtime API keys stop working at once (`401`);
- **the security audit log keeps its entries** about the application, as the trace of what was done there, and gains one for the deletion: the application's id and slug, the number of rows removed from each table, of jobs and of people, never a row's content;
- **nothing is asked of the payment provider:** subscriptions running at the provider are the application's own account there, and stay as they are;
- **it runs under row level security as it is** (`docs/SECURITY.md` → Multi-tenancy), with the instance's own database role. A row those policies show to nobody cannot be removed that way: when such a row still references what is deleted, the whole deletion is refused, `409 APPLICATION_DELETION_BLOCKED`, nothing is removed, and the audit entry names the table and the foreign key. No row is known to be in that case today: the pins a deleted account left on projects were (#408), they now go with the account, and with their project. The refusal stays as the safety net for a table added later;
- **it takes the lock of the admins' roles** for the time of the transaction: role changes and one-time sign-ins of every application wait for it. Its duration grows with the application's organizations, accounts and projects: call it outside a request that must answer fast;
- **send no request for an application while deleting it:** a request already running for it when the deletion commits could still write a row, which nothing would then remove.

## Health

```text
/health/live    the process is alive
/health/ready   able to serve traffic (PostgreSQL reachable)
```

Pilo is authoritative for its semantic health when reachable; external reachability is the operator's (ADR-012). The worker must make visible: process alive, PostgreSQL reachable, pg-boss connected, consumers initialized.

The worker serves the same two paths when `PORT` is set (#316), for platforms that health-check over HTTP: ready when PostgreSQL is reachable and it is not shutting down. It only starts serving once pg-boss and its consumers are started, and exits if they fail. Without `PORT`, it serves no HTTP at all.

## Graceful shutdown

API and worker handle `SIGTERM` and `SIGINT`.

- API: report unready, stop accepting requests, finish active ones, close the PostgreSQL pool, flush telemetry, exit.
- Worker: stop consuming, finish or safely release active jobs, stop pg-boss, close the pool, flush telemetry, exit.

## Network exposure

The worker's outbound events and emails, and the API's calls to an application's OAuth providers, go to addresses only an application's admin knows: their egress cannot be a list of hosts. On an operated instance Pilo itself refuses private, loopback, link-local and metadata addresses at each connection, and SMTP ports other than 25, 465, 587 and 2525 (`docs/SECURITY.md` → Outbound connections); a self-hosted instance refuses them for webhooks unless its admin allows them. A network policy that blocks the instance's private ranges from the API and the worker is a second guard.

```text
api        ingress (API, and the console on CONSOLE_HOST when set); egress to Stripe, to the OAuth providers and the SMTP server (test email) the admin sets
worker     no ingress but its health on PORT when set; egress to Stripe, to the public HTTPS endpoints the admin registers (ADR-018) and to the SMTP server the admin sets
migration  no ingress
database   private
```

Network location alone is never trusted: service-to-service calls are authenticated.

## Observability

Structured JSON logs, metrics and traces through OpenTelemetry; the backend is the operator's concern (ADR-012). Logs never contain credentials, tokens, keys, secrets, checkout or portal URLs, except the first-run setup token, by design (→ First run).

## What the operator validates after a deployment

Pilo makes these verifiable: migration job succeeded, API ready, worker healthy, the expected release running, a basic authenticated request answered. A provider reporting « deployed » is not enough.

## Rollback

Redeploying a previous release (its digest) is the operator's explicit decision. It never implies a database rollback: backward-compatible migrations keep the previous release working.

The baseline of backward compatibility is the first release actually deployed to an instance. Releases from before it are never rollback targets, in particular those that store session tokens in clear (before #75): on a database with hashed sessions they would accept a stored hash as a session token (`docs/SECURITY.md` → Sessions at rest).

## Not owned by this repository

Infrastructure tooling and provider implementations, placement, environments, DNS and TLS, backups and restores, database provider migrations, rollout and rollback decisions: the operator's own tooling (ADR-012, kept by ADR-015).

## Local development

`docker compose up` provides PostgreSQL and Mailpit; the API and the worker run from the workspace with the same environment contract (`docs/DEVELOPMENT.md`). The image can be built and run locally with `docker build -t pilo .`. The console runs with `pnpm nx serve console` on port 3001 (`/console/`), and reaches the local API on port 3000 through its development proxy.

## Agent rules

1. Never add a deployment mechanism or host knowledge to Pilo.
2. Never deploy or upgrade an instance from this repository or the runtime.
3. One version, one digest: never re-push an existing version, never deploy a mutable tag.
4. Build once; never rebuild for an environment.
5. Run migrations only from the migration job; keep them backward compatible.
6. Never commit secrets; never log them.
7. Keep the API and the worker independently scalable; never expose the worker or the migration job.
8. Never depend on a fixed hostname.
9. Declare only the protocols the release actually serves.
