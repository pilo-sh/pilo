# ADR-008 — Commercial model: catalog and usage are independent

## Status

Proposed (Issue #7). Details in `docs/CATALOG.md` and `docs/USAGE.md`.

## Context

Platform is a generic SaaS backend sold on Pilo (ADR-007). Its first customer, Pilo, sells plans with monthly AI credits consumed by token and sandbox usage. Designing the commercial model through Pilo alone would turn Platform into an « AI SaaS backend »: plans holding credits, credits as the only way to express usage, billing periods derived from credit renewal.

Other SaaS products sold on Pilo will price differently: a flat monthly subscription without any metered usage, an annual price for the same offer, a one-time lifetime purchase, pure usage-based pricing, included usage with overage, add-ons bought on their own.

## Decision

1. Four concepts stay **independent**; a product may use any subset of them:
   - **Price** — how the customer pays: recurring (interval) or one-time;
   - **Entitlement** — what the customer has the right to: a feature, a limit, unlimited;
   - **Allocation** — what the customer receives, once or periodically: credits, or a quantity of a meter;
   - **Usage** — what is measured: meters, usage events, conversion into credits.
2. The **catalog** (`docs/CATALOG.md`) describes what is sold and obtained: offers (`plan` or `add_on`), their prices, entitlements and allocations, and the subscriptions and purchases of organizations. The **usage** model (`docs/USAGE.md`) describes what is consumed. Billing will later link money, catalog and usage without redesigning either.
3. **Subscriptions and purchases exist without payment.** The admin API creates them today; a payment provider will later trigger exactly the same objects. The provider triggers the commercial model, it does not define it.
4. **No `Product` level** for now: an instance is the boundary of one SaaS product. Offers are scoped so that a `Product` level can be added above them later without changing their meaning.
5. Vocabulary: **price** is money (catalog); **rating rule** converts usage into credits (usage). The two are never mixed.
6. **Entitlements are returned, rarely enforced.** Platform enforces an entitlement only on resources it owns (for example `members.max`); the customer's backend enforces the others (for Pilo: `projects.max` on its own projects when they are business objects).
7. Platform provides mechanisms; each instance defines its policies (cadences, rollover, plan transition and overage policies). Customer choices are configuration.
8. **Offer revisions are immutable.** Entitlements and allocations live in revisions; subscriptions and purchases keep their revision, and moving existing customers to a new revision is an explicit migration. A catalog change never alters existing customers' rights retroactively.
9. **Entitlements combine deterministically** through explicit modes (`SET`, `INCREMENT`), never through implicit rules such as « add-ons add up ».
10. **Allocations share a notion, not a mechanism**: credits are consumable balances (grants, reservations, ledger); a meter allocation is an included quantity computed against usage aggregates, never a wallet.

## Acceptance criteria

The model is generic only if all of these hold:

1. A SaaS at €19/month without any measured usage runs without creating a meter or a credit balance.
2. An offer sold €199 once is sold without an artificial subscription.
3. The same offer can have €29/month and €290/year prices without duplicating the offer.
4. An add-on (credit pack, extra seats, lifetime feature) can be bought on its own, without changing plan.

And the Pilo model is expressed with the same primitives: offers FREE, PRO and TEAM with a monthly price, entitlements and a monthly credit allocation; usage converted into credits by rating rules.

## Consequences

- `subscriptions` becomes a `catalog` domain: offers and revisions, prices, entitlements, allocation definitions, subscriptions, purchases, transitions and revision migrations.
- `usage` owns meters, sources, events, rating rules, balances, grants, reservations and the ledger; allocations reach it from the catalog through a port.
- Payment, invoices and usage-based money pricing stay out of scope until a customer needs them (`billing`, with provider adapters).
