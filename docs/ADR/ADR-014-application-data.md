# ADR-014 — Application data defined by the SaaS

## Status

Withdrawn by ADR-015: generic application data is not Platform's product; the `data` domain is removed. Previously accepted (Issue #90; final review #101). Amends ADR-013 §§ 4 and 8 (per-collection scopes, § 5). Design only: the implementation (D12) is tracked separately.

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
├── owner               instance | organization | project              (immutable)
├── onePerOwner         at most one record per owner, organization or project collections only (immutable)
├── fields              name → type, required, unique, indexed, auditable
├── policy              who reads and writes (§ 4)                    (immutable)
└── audited             record writes in the security audit log (§ 7) (can be turned on, never off)
```

Field types, version 1: `string` (max length, optional pattern), `integer`, `boolean`, `timestamp`, `enum` (listed values). A record's owner is a reference to an organization or a project of the instance, checked on creation and fixed afterwards. Platform never interprets the fields: they are the SaaS's.

- **Field names** match `[a-z][a-zA-Z0-9_]{0,39}`, since a name is also a lookup query parameter (§ 6). `owner`, `cursor` and `limit` are reserved: they are the records listing's own query parameters (owner filter and pagination), so a lookup is never ambiguous.
- **Patterns** use **RE2 syntax** (no backreference, no lookaround) and are evaluated by an RE2 engine, in time linear in the value whatever the pattern, at definition as at every write: no definition can stall a write. A value is valid when the pattern finds a match in it (anchor it, `^…$`, to constrain the whole value). A pattern holds at most 200 characters, a secondary guard only.
- **Enums** list at least one value, distinct. A string's `maxLength` and an enum's values have no bound of their own beyond the record's size (§ 2), except that a `unique` or `indexed` value is a key row value: at most 256 bytes (§ 2).

The properties that decide who may reach a record and what is traced (key, owner, `onePerOwner`, policy) never change: changing them is a new collection. `audited` may be turned on later, never off, so that an admin credential cannot quietly stop the trail of an authority-bearing collection.

### 2. Storage without runtime schema changes

Records live in generic tables created by migrations, never by runtime DDL (the migration job is the only schema writer, `docs/DEPLOY.md`):

```text
app_collections        definition (key, owner kind, fields, policy, audited, deprecated, version)
app_records            id, collection, organization_id?, project_id?, owner_slot?, data (jsonb),
                       version, definition_version, created_by, updated_by, timestamps
app_record_keys        collection, field, value, unique, record_id   ← unique and indexed fields (no tenant column:
                                                                        row level security follows the record)
```

Each table also carries its application (#324): a collection's key names it within its application, a record belongs to a collection of its own application, and a key row holds its record's application through the foreign key to that record, so it can never disagree with it. Every uniqueness below is therefore per application as well.

Static constraints, created once by a migration, enforce the definitions' uniqueness for every collection, without a per-collection index:

```text
app_record_keys   UNIQUE (application_id, collection, field, value) WHERE unique   one record per unique value
                  INDEX  (application_id, collection, field, value)                lookups, unique or indexed
app_records       UNIQUE (application_id, collection, owner_slot)                  onePerOwner
```

- An organization record carries its organization; a project record carries its project **and that project's organization**, read when the record is created (a project never changes organization). An instance record carries neither.
- A key row is written for each `unique` or `indexed` field a record holds, with `unique` copied from the field's definition. The partial unique index sees only the unique rows, so an indexed field never becomes unique by accident. A field's `unique` never changes once the field exists (§ 3), so its rows stay consistent with the definition.
- `owner_slot` holds the owner's id only in collections with `onePerOwner`, and is null elsewhere; nulls never conflict, so the static constraint applies exactly to the collections that ask for it. `onePerOwner` never changes (§ 1).
- **Atomicity**: uniqueness is enforced by these constraints, never by a prior read. Of two concurrent creations or updates holding the same unique value, or the same owner in a `onePerOwner` collection, exactly one commits; the other's violation becomes `409 RECORD_CONFLICT` (§ 6). Uniqueness is **per collection, across all owners**: two projects never hold the same `instanceId`.
- Values are matched exactly, in one canonical text form per type (strings as written, case-sensitive; integers in decimal; booleans `true`/`false`; timestamps in UTC ISO 8601; enum values as listed). An optional field left absent has no key row, so absent values never conflict. A `unique` or `indexed` value is at most **256 bytes in UTF-8**, canonical form, far within a B-tree entry: a string field marked `unique` or `indexed` must declare a `maxLength` (at most 256 characters), other types are short by construction, and the canonical value's UTF-8 byte length is checked on every write: a value over 256 bytes is refused (`400`), never truncated or hashed. The bound is in bytes, not characters: 128 ASCII characters always fit, while multi-byte characters may reach the bound sooner.
- A record and its key rows are written in one transaction, on every create, update and delete; a record is validated against its collection's definition on every write.
- `created_by` and `updated_by` hold the id of the credential that wrote the record: a durable attribution that does not depend on the best-effort audit log (§ 7).
- Limits: record size (16 KB), fields per collection (50), collections per instance (100), and records per collection (an instance default, lowered per collection, within a hard maximum). Rate limits apply like any route.
- Records per collection, version 1: the instance default is 100 000, the same for every instance (no setting changes it yet; adding one is a change of this ADR). A collection's `maxRecords` may only lower it (1 to the default), on definition as on evolution: the default is also the hard maximum.

### 3. Schema evolution

A collection's definition evolves **additively** only: a new optional field (which may be `unique`, `indexed` or `auditable` from the start, since no record holds it yet), a new enum value, a larger maximum length, turning `audited` on, deprecating it, changing `maxRecords` within the instance default. An existing field's `auditable` never changes. Changing a type, making a field required, removing a field or an enum value, or making an existing field `unique` or `indexed` is not an update: it is a new collection (with its records copied by the SaaS), so that no record is ever left invalid and no index is ever backfilled at runtime. Definitions carry a version, and every record states the version it was written with.

### 4. Access policies, default deny

Each collection declares its policy. Version 1 has one: **service**. Its records are read and written only by **runtime keys** holding the collection's scopes (§ 5), never through a person's session, and never by `project.edit` or any membership. A route that would serve a record without the collection's scope does not exist; a request without it is refused before any record is read.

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

- Runtime routes `/v1/data/{collection}/…` declare a **scope template** (`data.{collection}.read`), resolved from the path. A key holding `data.a.write` never reaches collection `b`. An unknown collection answers like a missing scope, so a key learns nothing about collections it cannot use.
- **Grammar.** The runtime scope catalog becomes the static scopes plus a dynamic namespace, recognized by grammar:

  ```text
  data-scope        = "data." collection "." ("read" | "write")
  delegation-scope  = "admin.api-keys.grant." data-scope
  collection        = [a-z][a-z0-9-]{0,40}        (no dot: a scope parses unambiguously)
  ```

  `admin.data.read` and `admin.data.write` join the admin catalog (a `data` area).
- **Who decides what.** The issuer (Pilo's STS) may map and grant any delegation scope that matches the grammar, without knowing an instance's collections; it never asserts that a collection exists. The **target instance** is the authority at key creation: a requested data scope is accepted only if its collection exists and is not deprecated, and the token carries its delegation scope; otherwise the key is refused like one with an unknown runtime scope, and nothing is created. The other rules are unchanged: requested ⊆ delegable, read never implies write, and a key never gains a scope added later (a collection defined later is a scope added later). The transitional admin secret may delegate the data scopes of existing, non-deprecated collections, like every other runtime scope.
- **Amendment of ADR-013.** This replaces, for data scopes, ADR-013 § 4's "derived one-to-one from the runtime catalog" (a delegation scope is derived from a static scope, or from a data scope by the grammar above) and § 8's static scope list (keys may also hold data scopes). ADR-013 points here. The STS contract (`docs/STS_CONTRACT.md` § 3) states the grammar and when it becomes usable.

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

- A record is returned as `{ id, collection, owner: { kind, id, organizationId }, ownerDeleted, data, version, definitionVersion, createdBy, updatedBy, createdAt, updatedAt }`. The OpenAPI document describes this envelope; `data` is the collection's, validated against its definition.
- **Retry-safe creation**: a uniqueness conflict answers `409 RECORD_CONFLICT` naming what conflicted (a field, or the owner for `onePerOwner`), so a retried provisioning step finds what the first attempt wrote instead of creating a duplicate. The existing record's id is included only when the key also holds `data.<collection>.read`: a write-only key never uses conflicts as an oracle on records it cannot read. A collection is retry-safe only through a unique field (such as an operation id) or `onePerOwner`; without either, a retried create may create a second record, which the SaaS accepts by defining it so.
- **Optimistic concurrency**: an update requires `If-Match` with the record's version, and fails with `409` on a concurrent change. The owner is not updatable.
- Lookups are exact matches on declared fields only: a unique field returns at most one record; an owner or indexed field returns a bounded page. No query language, no joins, no full scans.

### 7. Isolation, owner lifecycle, audit

- **Tenant isolation**: records of organization and project collections carry their organization, and row level security is forced on them like on any tenant-owned table. In version 1 every access is a service access, which is an explicit cross-tenant operation (`docs/SECURITY.md` → Cross-tenant operations): only the data use cases set it, and a future person-facing policy must set the person's tenant context instead.
- **Domain boundaries**: the data domain never reads or writes the organizations' or projects' tables. It checks an owner on creation, and learns whether an owner is deleted, through their public ports.
- **No record for a deleted owner, under concurrency**: a creation runs in one transaction that first asks the owner's domain, through its port and **on the creation's own executor**, to *hold its owner active*: the organizations domain locks the organization row `FOR SHARE` and checks it is not deleted; for a project owner, the projects domain does the same on the project row, after its organization (always organization, then project). A deletion is an update of that row, whose lock conflicts with `FOR SHARE`: either the deletion commits first and the creation then sees a deleted owner (`404`, like an unknown owner), or the creation commits first and the deletion waits for it. A record is never created for an owner whose deletion committed before it. The locks are taken by each domain's own code on its own tables; the data domain only provides the transaction. Updates and deletions of records need no owner lock: they stay allowed on a deleted owner.
- **Owner lifecycle**: a record never outlives its owner silently. Whether its owner is deleted is **read from the owner when the record is served**, never copied into the record: a project record's owner is deleted when its project or that project's organization is. A deleted owner's records stay, served to service keys with `ownerDeleted: true`, so that the SaaS's backend can finish its own cleanup (for Pilo: deprovision the instance), then delete them. A deleted owner gets no new record; existing ones may still be updated and deleted. Version 1 keeps them until the SaaS deletes them, with no deadline: the SaaS's backend, which drives its own deletions, cleans up after them. Because the mark is read from the owner, it is always current and costs one batched port call per page. Records are never moved between owners.
- **Audit**: writes to an `audited` collection (create, update, delete), and refused writes, are recorded in the security audit log (ADR-013 § 10) with the key that wrote them, the collection, the record id and the changed field names. The values themselves are recorded only for fields the definition marks `auditable`. The log is best-effort; the record's `created_by` and `updated_by` (§ 2) are not. Collection definitions are admin operations, audited like any other.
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
    "instanceId": { "type": "string", "maxLength": 128, "pattern": "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$", "required": true, "unique": true, "auditable": true },
    "state": { "type": "enum", "values": ["PROVISIONING", "READY", "FAILED"], "required": true, "auditable": true },
    "operationId": { "type": "string", "maxLength": 128, "unique": true }
  }
}
```

- **Provisioning** (api.pilo.sh, a runtime key with `data.project-instances.write` and `.read`):
  1. it creates the record for the project with `state: PROVISIONING`, holding the `operationId` it gives Control;
  2. once Control returns the instance, it writes `instanceId` and `state: READY`.

  A retry finds the existing record (`409` with its id, or a lookup by `operationId`). Uniqueness forbids a second binding for the project, or a second project for the instance.
- **STS** (its runtime key holds `users.act`, `projects.read`, `data.project-instances.read`, and nothing that writes):
  1. `GET /v1/data/project-instances/records?instanceId=ins_x` gives the binding, hence the project. The STS refuses unless there is exactly one record, its `state` is `READY` and `ownerDeleted` is false;
  2. then `GET /v1/projects/{projectId}` with the person's session gives their effective permissions; `404` is a refusal.

  The caller's request remains an intention: neither a `projectId` nor an `instanceId` it sends is ever a proof. A deleted project fails both steps.
- **Project members** cannot change the binding: `project.edit` reaches `metadata` and `externalReference`, never service collections.

## Rejected alternatives

- **A `instanceId` field, or a Control concept, on Project**: makes Platform specific to Pilo.
- **Protecting `metadata` or `externalReference`**: they are the members' application fields by design; one authority-bearing key in them would make every write path a security decision.
- **One table per collection created at runtime**: runtime DDL, outside the migration job, against `docs/DEPLOY.md`.
- **A generic `data.read` / `data.write` scope**: a key writing one collection could rewrite an authority-bearing one.
- **Storing the binding outside `ins_pilo`** (Control, the STS, api.pilo.sh): a second source of truth for Pilo's business data.

## Decided for version 1

- Records of a deleted owner are kept until the SaaS deletes them, with no deadline (§ 7).
- Collections are never deleted. A collection may be **deprecated**: no new record, no new key with its scopes; existing records stay readable, updatable and deletable, and existing keys keep their scopes.

## Open questions

- Person-facing policies (§ 4): their permission model, decided in their own ADR.
- Finding all the records of deleted owners in bulk (a deletion mark kept on the record, or an event), and a retention deadline, if SaaS leave such records behind.

## Consequences

- New tables and migrations, an admin area (`admin.data.*`), runtime routes with per-collection scopes, the guard resolving scope templates, and key creation validating data scopes against the instance's collections. The route declarations test accepts declared templates.
- The STS contract gains the lookup of § 6, the per-collection scopes of § 5 and the refusal rules of the example. They are announced there with this acceptance and become usable with the implementation (D12).
- Pilo's binding, its provisioning state and their retries live in `ins_pilo`, written by its provisioning service; the STS and api.pilo.sh read them there.
