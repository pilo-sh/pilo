# Pilo — Agent Instructions

This repository contains Pilo: a generic SaaS backend product (accounts, organizations, catalog, billing, usage, credits…) with its admin console, released as one image. One instance serves one application (ADR-015). A developer runs it on their own infrastructure, or Pilo's hosted offer runs it for them; the hosted offer is built outside this repository. Older documents call the product "Platform".

Before modifying the project, read:

1. `docs/ARCHITECTURE.md`
2. `docs/STACK.md`
3. `docs/DEPLOY.md`
4. `docs/DOMAIN_RULES.md`
5. `docs/TESTING.md`
6. `docs/SECURITY.md`
7. `docs/API.md`
8. `docs/CONTRIBUTING.md`
9. `docs/ADR/`, especially ADR-015 (which supersedes ADR-007)

## Core rules

1. Preserve domain boundaries.
2. Do not add a dependency before checking whether the existing stack already covers the need.
3. Business logic belongs in `domain` or `application`, never in controllers.
4. Database access belongs in infrastructure repositories.
5. A domain must never read or write another domain's private tables directly.
6. Do not introduce provider-specific code into the application.
7. Any schema change must include a versioned migration.
8. Any production-impacting change must include tests.
9. Do not share persistence models with frontend applications: the console calls the API only.
10. Do not introduce Redis, Kafka, RabbitMQ, Kubernetes, microservices, CQRS, Event Sourcing, or a new infrastructure service without an explicit architectural decision.
11. Business domains live in `libs/domains/<domain>`; cross-cutting packages in `libs/shared/<package>`.
12. Interfaces and types live in `*.types.ts` files and constants in `*.constants.ts` files, never inline in code files (`docs/DEVELOPMENT.md` → Code conventions).
13. Pilo stays generic: no concept, value or integration specific to one application built on it.
14. Business catalogs (profiles, topics, plans, links, email settings…) are instance data managed through the admin API, never hardcoded.
15. Pilo never integrates with the application's other systems: it never reads from them, writes into them or holds their credentials, and the application's backend synchronizes them. It only sends signed events to endpoints an admin registers (ADR-018).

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
- Never depend on a fixed hostname: whoever runs the instance chooses its hosts (API and console, ADR-015).
- Migrations must stay backward compatible: every instance, self-hosted or hosted, is upgraded in place.
- Deployment infrastructure is not owned by this repository: no cloud-provider, host, placement, provisioning, OpenTofu or infrastructure-specific deployment logic (ADR-012, kept by ADR-015). Pilo never deploys itself.
- This repository only publishes infrastructure-agnostic deployable artifacts (the image and its `release.json`) and documents the runtime contract any operator satisfies (`docs/DEPLOY.md`).
- Never introduce DigitalOcean, AWS, OVH, Kubernetes, Docker-host or similar provider concepts into domain or application code.
