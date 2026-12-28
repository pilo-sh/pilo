# ADR-008 — Commercial model: catalog and usage are independent

## Status

Accepted (Issue #7). Implemented by the `catalog` and `usage` domains; details in `docs/CATALOG.md` and `docs/USAGE.md`.

## Context

Platform is a generic SaaS backend sold on Pilo (ADR-007). Its first customer, Acme, sells plans with monthly AI credits consumed by token and sandbox usage. Designing the commercial model through Acme alone would turn Platform into an « AI SaaS backend »: plans holding credits, credits as the only way to express usage, billing periods derived from credit renewal.

Other SaaS products sold on Pilo will price differently: a flat monthly subscription without any metered usage, an annual price for the same offer, a one-time lifetime purchase, pure usage-based pricing, included usage with overage, add-ons bought on their own, predefined bundles or composable modules, human services, prices that differ by market, descriptions in several languages.

## Decision

1. Four concepts stay **independent**; a product may use any subset of them:
   - **Price** — how the customer pays: recurring (interval) or one-time;
   - **Entitlement** — what the customer has the right to: a feature, a limit, unlimited;
   - **Allocation** — what the customer receives, once or periodically: credits, or a quantity of a meter;
   - **Usage** — what is measured: meters, usage events, conversion into credits.
2. The **catalog** (`docs/CATALOG.md`) describes what is sold and obtained: offers (plans, bundles, modules, add-ons, services), their groups, revisions, descriptions, prices and markets, entitlements and allocations, and the subscriptions and purchases of organizations. The **usage** model (`docs/USAGE.md`) describes what is consumed. Billing will later link money, catalog and usage without redesigning either.
3. **Subscriptions and purchases exist without payment.** The admin API creates them today; a payment provider will later trigger exactly the same objects. The provider triggers the commercial model, it does not define it.
4. **No `Product` level** for now: an instance is the boundary of one SaaS product. Offers are scoped so that a `Product` level can be added above them later without changing their meaning.
5. Vocabulary: **price** is money (catalog); **rating rule** converts usage into credits (usage). The two are never mixed.
6. **Entitlements are returned, rarely enforced.** Platform enforces an entitlement only on resources it owns (for example `members.max`); the customer's backend enforces the others (for Acme: `projects.max` on its own projects when they are business objects).
7. Platform provides mechanisms; each instance defines its policies (cadences, rollover, plan transition and overage policies). Customer choices are configuration.
8. **Offer revisions are immutable.** Entitlements and allocations live in revisions; subscriptions and purchases keep their revision, and moving existing customers to a new revision is an explicit migration. A catalog change never alters existing customers' rights retroactively.
9. **Entitlements combine deterministically** through explicit modes (`SET`, `INCREMENT`), never through implicit rules such as « add-ons add up ».
10. **Allocations share a notion, not a mechanism**: credits are consumable balances (grants, reservations, ledger); a meter allocation is an included quantity computed against usage aggregates, never a wallet.
11. **Combination is set by groups, never by kind.** `kind` (`plan`, `add_on`, `service`) is descriptive. A `SINGLE` group allows one effectively active offer per organization, whether it comes from a subscription or a purchase; purchase history is never deleted to satisfy it. A `MULTIPLE` group, or no group, lets offers combine. No primary plan is required; an organization holds subscriptions and purchases, not « a subscription ».
12. **Descriptions are editorial.** Translations belong to an offer revision and stay editable; contractual history, when needed, is snapshotted by the domain that needs it (billing), never rebuilt from translations. Platform is not a CMS.
13. **Locale, market and currency are independent.** A market price is a commercial decision, never a currency conversion. Prices resolve per cadence: the market price, else the default price when its currency is the market's, else the cadence is unavailable. The caller provides the market.

## Acceptance criteria

The model is generic only if all of these hold (`docs/CATALOG.md` → Critères d'acceptation):

1. A SaaS at €19/month without any measured usage runs without creating a meter or a credit balance.
2. An offer sold €199 once is sold without an artificial subscription.
3. The same offer can have €29/month and €290/year prices without duplicating the offer.
4. An add-on can be bought on its own, without changing plan.
5. An offer can be a functional bundle such as « Invoicing + Inventory ».
6. A bundle's price is never computed from its components' prices.
7. An organization can hold several active subscriptions.
8. Two active subscriptions can have different cadences.
9. Some offers can be mutually exclusive through a `SINGLE` group.
10. Some offers can combine through a `MULTIPLE` group.
11. No primary plan is required: a SaaS can sell modules only.
12. A €499 service without any software entitlement can be bought without creating an entitlement or usage.
13. An offer has a description client interfaces can use.
14. This description belongs to the offer revision.
15. A revision can have several translations without duplicating the offer.
16. The locale never selects the price.
17. The same offer can have different prices by market without duplicating the offer or its entitlements.
18. Market prices are commercial decisions, not currency conversions.
19. A SaaS can use default prices only, without configuring markets.
20. Without an applicable price, an offer can be unavailable on a market.

And the Acme model is expressed with the same primitives: offers FREE, PRO and TEAM in a `SINGLE` group with a monthly price, entitlements and a monthly credit allocation; usage converted into credits by rating rules.

## Consequences

- `subscriptions` becomes a `catalog` domain: offer groups, offers and revisions, translations, markets and prices, entitlements, allocation definitions, subscriptions, purchases, transitions and revision migrations, and a machine-to-machine catalog for pricing pages.
- `usage` owns meters, sources, events, rating rules, balances, grants, reservations and the ledger; allocations reach it from the catalog through a port.
- Payment, invoices, taxes, currency conversion, coupons, usage-based money pricing, geolocation and automatic translation stay out of scope until a customer needs them (`billing`, with provider adapters). Billing is designed in ADR-009.
