# Pilo Platform — Agent Instructions

This repository contains the SaaS business backend for Pilo.

Before modifying the project, read:

1. `docs/ARCHITECTURE.md`
2. `docs/STACK.md`
3. `docs/DEPLOY.md`
4. `docs/DOMAIN_RULES.md`
5. `docs/TESTING.md`
6. `docs/SECURITY.md`
7. `docs/API.md`
8. `docs/CONTRIBUTING.md`

## Core rules

1. Preserve domain boundaries.
2. Do not add a dependency before checking whether the existing stack already covers the need.
3. Business logic belongs in `domain` or `application`, never in controllers.
4. Database access belongs in infrastructure repositories.
5. A domain must never read or write another domain's private tables directly.
6. Do not introduce provider-specific code into the application.
7. Any schema change must include a versioned migration.
8. Any production-impacting change must include tests.
9. Do not share Platform persistence models with frontend applications.
10. Do not introduce Redis, Kafka, RabbitMQ, Kubernetes, microservices, CQRS, Event Sourcing, or a new infrastructure service without an explicit architectural decision.
11. Business domains live in `libs/domains/<domain>`; cross-cutting packages in `libs/shared/<package>`.
12. Interfaces and types live in `*.types.ts` files and constants in `*.constants.ts` files, never inline in code files (`docs/DEVELOPMENT.md` → Code conventions).

## Definition of done

A task is not complete until:

- typecheck passes;
- lint passes;
- relevant unit tests pass;
- relevant integration tests pass;
- migrations are included when needed;
- OpenAPI is updated when the HTTP contract changes;
- architecture and domain boundaries remain respected.

## Deployment rules

- Build once, promote the same immutable OCI image between environments.
- API, worker and migration runner remain separate processes.
- Database migrations never run automatically from every API replica.
- Never commit secrets.
- Never destroy a production database during an automatic provider switch.
- Keep `api.platform.pilo.sh` stable.
- Provider differences stay under `infra/providers`.
