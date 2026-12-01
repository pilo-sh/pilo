# Platform — Agent Instructions

This repository contains Platform: a generic SaaS backend product. Pilo deploys one dedicated instance per customer (ADR-007); Pilo is the first customer.

Before modifying the project, read:

1. `docs/ARCHITECTURE.md`
2. `docs/STACK.md`
3. `docs/DEPLOY.md`
4. `docs/DOMAIN_RULES.md`
5. `docs/TESTING.md`
6. `docs/SECURITY.md`
7. `docs/API.md`
8. `docs/CONTRIBUTING.md`
9. `docs/ADR/`, especially ADR-007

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
13. Platform stays generic: no customer-specific concept, value or integration (no Pilo, no Core).
14. Business catalogs (profiles, topics, plans, links, email settings…) are instance data managed through the admin API, never hardcoded.
15. Platform never integrates with the customer's other systems: it never reads from them, writes into them or holds their credentials, and the customer's backend synchronizes them. It only sends signed events to endpoints an admin registers (ADR-018).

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
- Never depend on a fixed hostname: Pilo chooses each instance's hostname.
- Migrations must stay backward compatible: Pilo upgrades every instance.
- Deployment infrastructure is not owned by Platform: no cloud-provider, host, placement, provisioning, OpenTofu or infrastructure-specific deployment logic in this repository (ADR-012). Provider-specific infrastructure belongs to Pilo Control.
- Platform only publishes infrastructure-agnostic deployable artifacts (the `platform` image and its `release.json`) and documents the runtime contract Control must satisfy (`docs/DEPLOY.md`).
- Never introduce DigitalOcean, AWS, OVH, Kubernetes, Docker-host or similar provider concepts into Platform domain or application code.
