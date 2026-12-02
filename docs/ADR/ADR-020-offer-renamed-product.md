# ADR-020 — What is sold is a Product

## Status

Accepted with Issue #237. Renames the vocabulary of ADR-008 (commercial model) before ADR-017 (discounts and checkout links) is implemented.

## Context

The catalog calls what is sold an **Offer**: it has revisions (what it gives, frozen), translations, prices per market, and belongs to an offer group.

The tools Platform's customers already use call that a **Product**:

| Tool | What is sold | Its prices | What it gives |
| --- | --- | --- | --- |
| Stripe | Product | Price | Entitlements (features) |
| Polar | Product (one-time or recurring) | prices per currency | Benefits |
| Paddle, Lemon Squeezy | Product | Price, Variant | — |
| RevenueCat | Entitlement and its title | Product: one store SKU, one price and one duration | Entitlement |
| Platform today | Offer | Price | Entitlements and allocations |

RevenueCat is the exception: it follows the mobile stores, where a product is a SKU with one price. RevenueCat's « Offering » is a set of products shown together on a paywall, which is close to « offer » in spelling but different in meaning.

Every instance connects its own Stripe account (ADR-016). An administrator who sees « PRO » as a Product in Stripe and as an Offer in the console has to translate between the two.

Platform is deployed nowhere yet. A rename now needs no compatibility layer; after a first release, it would break every integration.

## Decision

1. **What is sold is a Product, everywhere.**

   | Today | Becomes |
   | --- | --- |
   | `Offer`, `OfferRevision`, `OfferTranslation`, `OfferGroup` | `Product`, `ProductRevision`, `ProductTranslation`, `ProductGroup` |
   | `catalog_offers`, `catalog_offer_revisions`, `catalog_offer_translations`, `catalog_offer_groups` | `catalog_products`, `catalog_product_revisions`, `catalog_product_translations`, `catalog_product_groups` |
   | columns `offer_id`, `offer_revision_id`, `offer_name`, `default_offer_id` (catalog and billing) | `product_id`, `product_revision_id`, `product_name`, `default_product_id` |
   | `/v1/admin/catalog/offers…`, `/v1/catalog/offers…` | `/v1/admin/catalog/products…`, `/v1/catalog/products…` |
   | fields `offer`, `offerKey`, `offerName`, `primaryOffer`, `defaultOffer` | `product`, `productKey`, `productName`, `primaryProduct`, `defaultProduct` |
   | `OFFER_IN_USE`, `OFFER_GROUP_IN_USE` | `PRODUCT_IN_USE`, `PRODUCT_GROUP_IN_USE` |
   | « Offres » in the console | « Produits » |

2. **Prices, markets, entitlements and allocations keep their names.** « Entitlement » stays rather than Polar's « Benefit »: it is Stripe's and RevenueCat's word, and it names a right Platform computes, not a gift.
3. **One mechanical change, no aliases.** One migration renames the tables, columns, indexes and constraints (`ALTER … RENAME`, no data copied). The old routes and fields are not kept: no instance depends on them.
4. **Before ADR-017 and ADR-018.** Discounts, checkout links and outbound events are not implemented yet; their code, fields and event names start with « product ».

## Options considered

| Option | For | Against |
| --- | --- | --- |
| Product everywhere (chosen) | the word of Stripe, Polar, Paddle and Lemon Squeezy; one vocabulary from the database to the console | a large mechanical change; the console follows |
| Keep Offer | nothing to change | an administrator translates between Stripe and the console; close to RevenueCat's Offering with another meaning |
| Rename in the console only | small | the API, OpenAPI and errors keep another word than the screens; developers and administrators speak differently |
| RevenueCat's model (a product is one price) | familiar to mobile developers | contradicts Stripe, which every instance connects; one market price would become a product |
| Plan | used by Chargebee and older Stripe | a one-time purchase or a credit pack is not a plan |

## Consequences

- One renaming migration (backward compatible for the migration runner; no instance holds data yet), and a rename across the catalog, billing, usage and organizations domains, the bridges, tests, OpenAPI, CATALOG.md, BILLING.md, USAGE.md and API.md.
- The console renames its screens and calls once the API change is on main.
- Separate issues, not part of this decision: metadata and public or private visibility on products, and free trials.
