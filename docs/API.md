# Pilo Platform — API Conventions

## Scope

Platform exposes an internal HTTP API.

The HTTP API is documented with OpenAPI 3.1 and Scalar.

## Base hostname

```text
https://api.platform.pilo.sh
```

## Resource style

Prefer domain-oriented REST resources and commands.

Avoid transport-specific business logic in controllers.

## Versioning

Do not introduce `/v1` by default unless a concrete external compatibility requirement appears.

Platform is an internal service and consumers are controlled.

Breaking changes still require coordinated rollout.

## JSON

Use JSON for normal request/response bodies.

Use explicit content types.

## IDs

Use one consistent application ID strategy.

Recommended readable prefixes when applicable:

```text
usr_
org_
mem_
prj_
sub_
inv_
```

Do not let every domain independently select UUID/ULID/nanoid formats.

## Errors

Use one stable error envelope.

Example:

```json
{
  "code": "PROJECT_NOT_FOUND",
  "message": "Project not found",
  "requestId": "req_xxx"
}
```

Rules:

- `code` is stable and machine-readable;
- `message` is human-readable;
- `requestId` supports correlation;
- internal stack traces are not returned.

## HTTP status conventions

Use standard semantics:

- `200` successful read/update;
- `201` created;
- `204` successful no-content operation;
- `400` invalid request;
- `401` unauthenticated;
- `403` unauthorized;
- `404` resource not found;
- `409` business/resource conflict;
- `422` semantically invalid input when appropriate;
- `429` rate limit;
- `5xx` internal/integration failures.

Do not encode application failure as HTTP 200.

## Pagination

For potentially large collections, use cursor-based pagination by default.

Example:

```json
{
  "items": [],
  "pageInfo": {
    "nextCursor": "..."
  }
}
```

Avoid offset pagination for large/high-churn datasets unless justified.

## Idempotency

Creation or command endpoints that may be retried must support idempotency when duplicate execution would be harmful.

Distributed workflows such as project provisioning must be retry-safe.

## Authentication

API requests require authenticated service/user context as defined by the route.

Authorization remains in application/domain logic, not only in HTTP guards.

## Request correlation

Accept or generate a request ID.

Propagate trace context.

Return the request ID in error responses.

## OpenAPI

Every HTTP endpoint must be represented correctly in OpenAPI.

Document:

- inputs;
- outputs;
- auth requirements;
- errors;
- examples where useful.

Scalar is the initial interactive API reference.

## DTOs

Transport DTOs are not domain entities.

Persistence models are not DTOs.

Map explicitly between:

```text
HTTP DTO
  ↓
application input
  ↓
domain
```

and back.

## Deprecation

Deprecated endpoints or fields must be explicitly documented and given a migration path before removal when consumers depend on them.
