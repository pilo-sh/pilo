# ADR-007 — Generic product deployed per instance

## Status

Superseded by ADR-015 (self-hostable Platform, one application per instance). Previously accepted; superseded ADR-004 (Platform / Core boundary).

## Context

Platform was first designed as the internal SaaS backend of Pilo. It will instead be sold as a ready-made SaaS backend on Pilo (pilo.sh): a founder subscribes, chooses a slug, and Pilo deploys a dedicated Platform instance (for example `api.pilo.pilo.sh`) and gives the founder an admin interface on pilo.sh.

Pilo is the first customer of this product.

## Decision

1. Platform is a **generic** SaaS backend. It contains no customer-specific concept, value or integration.
2. Each customer gets **one dedicated instance**: API, migration runner, worker when needed, and its own PostgreSQL database. Pilo provisions, configures, upgrades and monitors instances. Platform knows nothing about Pilo.
3. Business catalogs are **runtime data of the instance**, created through the admin API, never code. This includes early access profiles, contact topics, the referral link, plans, and email settings. A new instance starts empty.
4. An instance exposes two audiences, both under `/v1`:
   - the **admin API** (`/v1/admin/*`), authenticated by an instance admin secret injected by Pilo at deployment. The pilo.sh interface (or any admin app) calls it on behalf of the founder. Refined by ADR-013: the admin secret is replaced by short-lived delegated access tokens, bound to the instance and scoped per action, from an issuer fixed by the release's trust policy;
   - the **runtime API**, authenticated by API keys created through the admin API, Stripe-style (shown once, stored hashed, revocable). It is called by the customer's backend (for Pilo: its BFF).
5. Platform does **not** create, synchronize or delete objects in the customer's other systems. For Pilo, creating and deleting Core apps is the BFF's responsibility. A Platform project carries a generic external reference and metadata instead of a Core app ID.

## Consequences

- The HTTP API is a public product contract: `/v1` versioning, stable error codes, documented deprecations.
- Pilo upgrades every instance: migrations must stay backward compatible and be tested from the previous version.
- Hostnames are chosen per instance by Pilo: nothing in Platform depends on a fixed hostname.
- Customer-specific rules (Acme Tokens, Core) are expressed as instance configuration or live in the customer's own systems.
- Secrets configured through the admin API (email provider credentials…) are encrypted at rest with a key injected by Pilo.
