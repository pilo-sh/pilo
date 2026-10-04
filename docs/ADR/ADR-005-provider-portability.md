# ADR-005 — Provider Portability

## Status

Accepted.

## Decision

Platform is container-first and provider-independent.

Runtime contract:

```text
OCI + PostgreSQL + HTTP + environment variables + OpenTelemetry
```

OpenTofu manages provider implementations.

DigitalOcean is the initial provider, not an application dependency.

## Consequence

Provider-specific code stays in infrastructure tooling.

PostgreSQL provider migration remains an explicit stateful operation.
