# ADR-012 — Platform deployment boundary and runtime capabilities

## Status

Amended by ADR-015: Platform never deploys itself and stays host-agnostic, but Control is no longer required to run it. Accepted (Issue #58); its rules are the deployment rules of `CLAUDE.md`. Refines ADR-005 (provider portability) and ADR-007 (one instance per customer); generalizes the composition rule of ADR-010.

## Context

Platform is no longer responsible for its own deployment.

Pilo Control owns the lifecycle and physical composition of every Platform instance. Control decides what artifacts are deployed, where they run, and which optional runtime components are attached to an instance. Platform remains the generic SaaS runtime.

This separation became explicit while extracting billing providers from the Platform process (ADR-010):

- the `platform` component (one image, run as the `api` and `worker` processes) and the database form the core runtime;
- migrations are executed as one-shot deployment jobs;
- optional components such as `billing-stripe` are independently deployable;
- future components may provide other runtime capabilities, for example payment providers or observability exporters.

Control has its own deployable component registry and desired-state model. Those models do not belong to Platform. Platform must remain deployable on any infrastructure supported by Control without containing provider-specific deployment logic. ADR-005 already placed infrastructure tooling (OpenTofu, provider implementations) outside the application; this ADR makes Control its owner.

## Decision

### 1. Platform never deploys itself

Platform contains no mechanism for pulling or starting containers, creating infrastructure, selecting hosts or nodes, choosing cloud providers, deploying optional components, upgrading its own runtime, or orchestrating migrations at infrastructure level. All deployment and lifecycle operations belong to Pilo Control.

Platform never calls Control to request deployment. In particular, Platform never says « Stripe was enabled, deploy `billing-stripe` for me »: that orchestration belongs outside Platform.

### 2. Platform is host-agnostic

Platform does not know where it runs. Its domain and application layers contain no concept such as DigitalOcean, AWS, OVH, Kubernetes, Docker host, droplet, node, availability zone, cloud region, container placement, OCI image or image digest.

Platform may know only a logical runtime identity (`instanceId`, `environment`, `platformVersion`) when diagnostics or protocol compatibility require it. Control owns physical information: provider, host, node, network, placement, image digest, deployment state, infrastructure region.

Moving an instance from one infrastructure provider to another requires no Platform domain change.

### 3. Control composes an instance

```text
billing with Stripe        platform, postgres, billing-stripe
no billing                 platform, postgres
several payment providers  platform, postgres, billing-stripe, billing-paddle
```

`platform` is one component of Control's Component Registry (`kind = core`): one release is one image, run as the `api` and `worker` processes and as the migration job (`docs/DEPLOY.md`). Platform does not choose this composition. Control resolves and deploys exact immutable component releases according to its component registry and the instance's desired state. The migration artifact is not a long-running service: Control executes it as a one-shot deployment task.

### 4. Optional components expose runtime capabilities

Platform does not reason about deployed containers; it reasons about runtime capabilities. After Control deploys `billing-stripe`, Platform observes that a compatible capability is reachable (`billing-provider/v1`) and uses it through the relevant Platform protocol:

```text
Control deploys a component → a runtime capability becomes reachable → Platform uses the capability
```

never « Platform knows Docker, containers or component placement ».

### 5. Technical availability is separate from business configuration

A deployed component does not mean the corresponding SaaS feature is configured. For Stripe:

```text
Control      billing-stripe          DEPLOYED, REACHABLE
Platform     billing-provider/v1     AVAILABLE, NOT_CONFIGURED, then CONFIGURED
Pilo       commercial layer        whether this capability is authorized for the customer
```

There is no global cross-domain `StripeStatus`. Console may compose those states into a user-facing status; no individual backend owns that synthesized truth.

### 6. Control never receives SaaS-provider business credentials

Control may provide the technical runtime information Platform needs to reach an installed component (« `billing-provider/v1` is available at endpoint X »). It never receives or manages business configuration: provider secret keys, provider account configuration, price mappings, billing markets, tax configuration, customer ids, subscriptions, webhook business state. Business and provider credentials are configured through Platform.

The runtime discovery, service identity, authentication and credential rotation between Platform and components are deferred to a runtime registration ADR derived from the real `billing-stripe` extraction.

### 7. Console orchestrates Control and Platform

A founder experiences a single workflow even when two systems participate. « Connect Stripe »:

```text
Founder → Console / Pilo BFF
  → checks Pilo product eligibility
  → Control adds billing-stripe to the instance's desired state and deploys an exact compatible release
  → the component becomes reachable
  → Platform reports the billing adapter available
  → Console / BFF configures the Stripe credentials in Platform
  → Platform verifies the provider configuration
  → ready
```

Platform never calls Control during this workflow; Control never receives Stripe business credentials.

### 8. Platform exposes installed capability readiness through its own API

Platform is authoritative for whether it can actually use an injected runtime capability. For billing, its admin API exposes per provider: reachability, protocol version, capabilities, configuration state (ADR-010). Console can thus distinguish « component deployed » from « Platform can communicate with the component » from « provider business configuration is complete ». Configuring a billing provider is refused when the adapter is absent, unreachable or protocol-incompatible (`409 PROVIDER_ADAPTER_UNAVAILABLE`).

### 9. Platform does not own component release selection

Control owns components, component releases, channels, the instance's desired release and installed release. Platform never resolves channels such as `stable`, selects artifact versions or decides that a component should be upgraded. It may negotiate or validate protocol compatibility at runtime; it does not take part in release policy.

### 10. Platform core owns self-observability

Platform always describes its own semantic health. The core produces at least: health, readiness, runtime and version information, database health, worker and queue health, structured logs, application metrics, traces where applicable, and domain-specific health signals (examples: database reachable or degraded, worker queue progressing, billing webhook backlog, scheduled billing actions overdue, usage ingestion health, ledger invariants, disk availability visible to the process).

Platform is more authoritative than Control for these internal conditions, because it understands their meaning. Today the API exposes liveness and readiness (`/health`, `/health/ready`); the domain signals are the target this ADR assigns to the core.

### 11. Observability collection and export may be an optional component

Platform depends on no Prometheus, Grafana, Loki, Tempo, OpenTelemetry Collector or cloud monitoring product. It emits standard health, log, metric and trace signals. A future independently deployable component (e.g. `observability-otel`) may collect, buffer, retain or export them: Platform says « how I am », the component « how Platform has been over time ». That component is optional; basic health and readiness never are. Its protocol and storage are deferred until the first real Control-managed deployment gives measurable requirements.

### 12. External reachability remains a Control concern

Self-observability cannot detect a completely unreachable Platform. Platform owns semantic self-health; Control owns lifecycle and external reachability. If Platform responds, its semantic health is authoritative for its internal state. If it does not, Control reports external facts (unreachable, last successful probe, deployment state, expected version), never a reconstruction of Platform's semantic health from its cloud provider.

## Consequences

Positive:

- Platform runs on any infrastructure supported by Control; deployment logic cannot leak into SaaS domain code.
- Optional integrations evolve and deploy independently; a new provider needs no core rebuild; provider SDK vulnerabilities have a smaller blast radius.
- Console offers one onboarding workflow while the Control / Platform boundary holds.
- Platform remains the authority on SaaS and runtime health; observability infrastructure evolves without a monitoring vendor in Platform.

Costs:

- An instance may contain more independently deployed processes.
- Runtime capability discovery and service-to-service authentication need a protocol.
- Console / BFF orchestrate operations across Control and Platform.
- Partial failures become possible (component deployed but unreachable, reachable but protocol-incompatible, adapter available but provider not configured); these states stay explicit, never collapsed into one generic status.
- `docs/DEPLOY.md` still describes Pilo's infrastructure tooling (target `infra/` structure, provider configuration examples); it is reduced to Platform's runtime contract when Control's documentation takes those parts over.

## Rejected alternatives

- **Platform deploys its own integrations**: couples SaaS runtime logic to infrastructure.
- **Platform knows its cloud or runtime provider**: Platform must stay host-agnostic.
- **Control receives provider business credentials**: Control owns deployment, not SaaS billing configuration.
- **Control infers Platform's semantic health from infrastructure metrics**: liveness and semantic health are different concerns.
- **Monitoring entirely external to Platform**: an external monitor cannot understand stalled billing jobs or usage accounting failures without duplicating Platform's business knowledge.
- **A full observability stack in the core**: Platform emits signals; it owns no storage, visualization or telemetry backend.

## Invariants

```text
PLATFORM-DEPLOY-1   Platform never provisions, deploys, upgrades or destroys its own runtime.
PLATFORM-DEPLOY-2   Platform contains no cloud, host, node or placement-specific domain concepts.
PLATFORM-DEPLOY-3   Control is the only authority that composes and deploys an instance.
PLATFORM-DEPLOY-4   Platform consumes runtime capabilities, not deployment or component topology.
PLATFORM-DEPLOY-5   Platform never requests deployment from Control.
PLATFORM-DEPLOY-6   Control never receives SaaS-provider business credentials.
PLATFORM-DEPLOY-7   A deployed component and a configured business integration are distinct states.
PLATFORM-DEPLOY-8   Platform never resolves component channels or mutates a component's desired release.
PLATFORM-DEPLOY-9   Platform is authoritative for its semantic self-health when reachable.
PLATFORM-DEPLOY-10  Control is authoritative for lifecycle and external reachability.
PLATFORM-DEPLOY-11  Basic self-observability is core Platform behavior.
PLATFORM-DEPLOY-12  Observability storage and export may be supplied by optional deployable components.
```

## Deferred decisions

1. Runtime component discovery and registration protocol.
2. Platform ↔ component service identity.
3. Authentication and credential rotation between Platform and sidecars.
4. Strong provider-secret custody through opaque credential references: decided by ADR-011 (contract), implementation pending.
5. Observability exporter / component protocol.
6. Metrics, logs and traces storage and retention.
7. Console operations UX.

The first four are derived from the real `billing-stripe` extraction, not designed theoretically; the observability decisions from the first real Control-managed Platform deployment.

## Relationship with other ADRs

- ADR-005: provider portability; infrastructure tooling belongs to Control.
- ADR-007: one instance per customer, provisioned by Pilo.
- ADR-009: billing ownership and provider independence.
- ADR-010: `BillingProvider` protocol and the adapter sidecar.
- ADR-011: instance security boundary (#61).
- Pilo control-plane ADR-017 (deployable component registry) and ADR-018 (installed components in the instance's desired state), outside this repository.
- A future runtime registration ADR: how Control-provisioned runtime capabilities become discoverable and authenticated by Platform.
