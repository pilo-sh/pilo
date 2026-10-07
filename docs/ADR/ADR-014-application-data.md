# ADR-014 — Application data defined by the SaaS

## Status

Proposed (Issue #90). Design only: implementation is tracked separately once accepted.

## Context

A SaaS built on Platform needs its own business data next to Platform's: records that belong to its product, validated, findable, and protected by an access policy that suits them. Today it has two places to put them, both inadequate for anything that carries authority:

- a project's `metadata`: a bounded JSON object, no schema, no lookup, no uniqueness;
- a project's `externalReference`: a free string.

Both are editable by any member holding `project.edit` (`PATCH /v1/projects/{projectId}`).

Pilo is the first case. Pilo runs on its own instance (`ins_pilo`): its users, organizations and projects live there, and each project represents one deployed Platform instance. The binding `projectId → instanceId`, with its provisioning state, is Pilo business data. It decides which instance a person may administer (`docs/STS_CONTRACT.md`), so it must be:

- stored in `ins_pilo`, not in Control, the STS, a hidden database of api.pilo.sh, the frontend, `externalReference` or `metadata`;
- written only by Pilo's provisioning service, never by a project member;
- unique on both sides, and findable by `instanceId`, since the STS starts from the target instance.

Platform must stay generic: no `instanceId`, Control concept or `PiloProjectInstance` in Platform's domains. Pilo must build its binding the way any SaaS builds its own data.

## Decision

### 1. Collections, defined by the instance admin

A SaaS defines **collections** of records through the admin API, as instance configuration (like its catalog):

```text
Collection
├── key                 e.g. project-instances    ([a-z][a-z0-9-]{0,40}, immutable)
├── owner               instance | organization | project
├── onePerOwner         at most one record per owner (organization or project collections)
├── fields              name → type, required, unique, indexed
├── policy              who reads and writes (§ 4)
└── audited             record writes in the security audit log (§ 7)
```

Field types, version 1: `string` (max length, optional pattern), `integer`, `boolean`, `timestamp`, `enum` (listed values). A record's owner is a reference to an organization or a project of the instance, checked on write. Platform never interprets the fields: they are the SaaS's.

### 2. Storage without runtime schema changes

Records live in generic tables created by migrations, never by runtime DDL (the migration job is the only schema writer, `docs/DEPLOY.md`):

```text
app_collections        definition (key, owner kind, fields, policy, version)
app_records            id, collection, organization_id?, project_id?, data (jsonb), version, timestamps
app_record_keys        collection, field, value, record_id   ← unique and indexed fields
```

- A unique field is enforced by a unique constraint on `app_record_keys (collection, field, value)`; an indexed field is looked up there. `onePerOwner` is a unique constraint on the owner.
- A record is validated against its collection's definition on every write.
- Limits: record size (16 KB), fields per collection (50), collections per instance (100), records per collection (configurable). Rate limits apply like any route.

### 3. Schema evolution

A collection's definition evolves **additively** only: a new optional field, a new enum value, a larger maximum length. Changing a type, making a field required, or adding a uniqueness on existing data is not an update: it is a new collection (with its records copied by the SaaS), so that no record is ever left invalid. Definitions carry a version, and every record states the version it was written with.

### 4. Access policies, default deny

Each collection declares its policy. Version 1 has one: **service**. Its records are read and written only by **runtime keys** holding the collection's scopes (§ 5), never through a person's session, and never by `project.edit` or any membership.

Person-facing policies (members of the owning organization or project reading or writing with a permission, through their session) are a later extension of the same model, decided in their own ADR before they exist. Until then, a person reaches application data only through the SaaS's backend, which applies its own rules.

### 5. Scopes

Collection-qualified runtime scopes, and their delegation scopes (ADR-013 §§ 4, 8):

```text
data.<collection>.read                        read and look up records
data.<collection>.write                       create, update, delete records
admin.api-keys.grant.data.<collection>.read   delegate it to a new runtime key
admin.api-keys.grant.data.<collection>.write
admin.data.read / admin.data.write            read and define collections (admin API)
```

- Runtime routes `/v1/data/{collection}/…` declare a **scope template** (`data.{collection}.read`), resolved from the path. A key holding `data.a.write` never reaches collection `b`.
- A key is created only with scopes of collections that exist. The delegation rules are unchanged: requested ⊆ delegable, read never implies write, and a key never gains a scope added later.
- This extends the runtime scope catalog (`RUNTIME_SCOPES`) with **per-collection scopes**, which is a change of the STS contract (`docs/STS_CONTRACT.md` § 3). It is announced here and applied to the contract when this ADR is accepted.

### 6. API

```text
admin   PUT    /v1/admin/data/collections/{collection}      define or evolve a collection   admin.data.write
admin   GET    /v1/admin/data/collections[/{collection}]                                    admin.data.read
runtime POST   /v1/data/{collection}/records                create                          data.{collection}.write
runtime GET    /v1/data/{collection}/records/{id}            read                            data.{collection}.read
runtime GET    /v1/data/{collection}/records?{field}={value} exact lookup, indexed fields    data.{collection}.read
runtime GET    /v1/data/{collection}/records?owner={id}      the records of an owner         data.{collection}.read
runtime PATCH  /v1/data/{collection}/records/{id}            update, If-Match: version       data.{collection}.write
runtime DELETE /v1/data/{collection}/records/{id}                                            data.{collection}.write
```

- **Retry-safe creation**: a uniqueness conflict answers `409` with the id of the existing record, so a retried provisioning step finds what the first attempt wrote instead of creating a duplicate.
- **Optimistic concurrency**: updates carry the record's version and fail with `409` on a concurrent change.
- Lookups are exact matches on declared fields only: no query language, no joins, no full scans.

### 7. Isolation, owner lifecycle, audit

- **Tenant isolation**: records of organization and project collections carry their owner's ids, and row level security applies to them like any tenant-owned table. Service access is an explicit cross-tenant operation (`docs/SECURITY.md` → Cross-tenant operations), as admin operations are.
- **Owner lifecycle**: a record never outlives its owner silently. When its organization or project is deleted, the record is kept and still served to service keys, marked with the owner's deletion, so that the SaaS's backend can finish its own cleanup (for Pilo: deprovision the instance), then delete it. Records are never moved between owners.
- **Audit**: writes to an `audited` collection (create, update, delete) are recorded in the security audit log (ADR-013 § 10) with the key that wrote them, the collection, the record id and the changed field names. The values themselves are recorded only for fields the definition marks as auditable.
- **Not for secrets**: there is no secret field type. Secrets go through Platform's existing encrypted configuration, or credential references (ADR-011).

### 8. What it is not

Not a general database, query language, file store or event bus; no SaaS-specific concept in Platform's domains. Platform provides the mechanism; each SaaS defines its collections as data.

## Example: Pilo's project → instance binding

Defined by Pilo in `ins_pilo`:

```json
{
  "key": "project-instances",
  "owner": "project",
  "onePerOwner": true,
  "audited": true,
  "policy": "service",
  "fields": {
    "instanceId": { "type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$", "required": true, "unique": true, "auditable": true },
    "state": { "type": "enum", "values": ["PROVISIONING", "READY", "FAILED"], "required": true, "auditable": true },
    "operationId": { "type": "string", "unique": true }
  }
}
```

- **Provisioning** (api.pilo.sh, a runtime key with `data.project-instances.write` and `.read`):
  1. it creates the record for the project with `state: PROVISIONING`, holding the `operationId` it gives Control;
  2. once Control returns the instance, it writes `instanceId` and `state: READY`.

  A retry finds the existing record (`409` with its id, or a lookup by `operationId`). Uniqueness forbids a second binding for the project, or a second project for the instance.
- **STS** (its runtime key holds `users.act`, `projects.read`, `data.project-instances.read`):
  1. `GET /v1/data/project-instances/records?instanceId=ins_x` gives the binding, hence the project;
  2. then `GET /v1/projects/{projectId}` with the person's session gives their effective permissions.

  The caller's request remains an intention: neither a `projectId` nor an `instanceId` it sends is ever a proof.
- **Project members** cannot change the binding: `project.edit` reaches `metadata` and `externalReference`, never service collections.

## Rejected alternatives

- **A `instanceId` field, or a Control concept, on Project**: makes Platform specific to Pilo.
- **Protecting `metadata` or `externalReference`**: they are the members' application fields by design; one authority-bearing key in them would make every write path a security decision.
- **One table per collection created at runtime**: runtime DDL, outside the migration job, against `docs/DEPLOY.md`.
- **A generic `data.read` / `data.write` scope**: a key writing one collection could rewrite an authority-bearing one.
- **Storing the binding outside `ins_pilo`** (Control, the STS, api.pilo.sh): a second source of truth for Pilo's business data.

## Open questions

- Person-facing policies (§ 4): their permission model, decided in their own ADR.
- Retention of records whose owner is deleted, if the SaaS never cleans them up: a deadline, or kept until deleted.
- Whether collections may be deleted, and what happens to keys holding their scopes (version 1: no deletion; a collection is only deprecated).

## Consequences

- New tables and migrations, an admin area (`admin.data.*`), runtime routes with per-collection scopes, and the guard resolving scope templates. The route declarations test accepts declared templates.
- The STS contract gains the lookup of § 6 and the per-collection scopes of § 5. It is updated when this ADR is accepted, as an announced contract change.
- Pilo's binding, its provisioning state and their retries live in `ins_pilo`, written by its provisioning service; the STS and api.pilo.sh read them there.
