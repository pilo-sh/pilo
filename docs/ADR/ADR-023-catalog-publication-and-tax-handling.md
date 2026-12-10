# ADR-023 — Publishing the catalog to the payment provider, and tax handling

## Status

Accepted with Issue #437 (parts 1 and 2; importing a provider's existing products into the catalog is a separate issue). Builds on ADR-009 (billing), ADR-010 (the port speaks Pilo's language), ADR-016 (adapters in the process) and ADR-017 (Pilo creates the provider's coupons itself). Amends ADR-009 § 3 and § 8.

## Context

Two gaps in what billing does with a provider:

- **The catalog is typed twice.** An admin creates a product and a price in Pilo, creates the same product and price by hand at the provider, then pastes the provider's price id into Pilo, which only compares the two (ADR-009 § 3). Nothing is wrong with the comparison; the manual copy is the problem.
- **No checkout asks for any tax handling.** A 39 EUR price is charged 39 EUR whatever the buyer's country. The provider has two answers: computing tax for the seller, or being the seller itself (merchant of record).

ADR-009 § 8 said the provider model « follows from the chosen provider ». Stripe now offers both models on one account, chosen per checkout, so the model can no longer follow from the provider's name.

## Decision

### 1. Pilo publishes a catalog price to the provider

- A new operation of the port, `ensureProductAndPrice`, creates the provider's product and price for one catalog price, marks them as Pilo's with the catalog ids, and **finds them again** instead of creating others when the call is repeated or a previous attempt stopped halfway. It follows `ensureCoupon` (ADR-017 § 2): created once, marked, found again, and an object under Pilo's id that is not Pilo's is never used (`PROVIDER_OBJECT_CONFLICT`).
- **One provider product per catalog product, one provider price per catalog price.** A catalog product is what is sold and named; its revisions only version entitlements and allocations, which a provider never sees; its prices (per market and cadence) hang off the product. The provider's model is the same shape, and its tax code is a property of the product.
- **The mapping goes through the manual link's comparison.** After the provider objects exist, the use case reads the price back (`retrievePrice`) and builds the mapping with `PriceMapping.create`, exactly as the manual route does. The two paths cannot diverge, and a provider that answers something else than the catalog leaves no mapping.
- **A mapping records who made the provider's price** (`origin`: `CREATED` by Pilo, `MANUAL` by the admin). Linking by hand keeps working unchanged. Pilo only ever changes what it created: a manually linked price is never deactivated, renamed or replaced in place.
- **Publishing in one action.** One price, every active price of a product, or of the whole catalog. A batch reports each price (`PUBLISHED`, `UNCHANGED`, `SKIPPED`, `FAILED`); one price's failure does not stop the others, but a key lacking rights or a provider out of reach stops the batch.
- **Provider vocabulary.** Domain, application, HTTP and database say « provider product », « product tax code », « tax handling », « merchant of record ». Stripe's names (Product, Price, `tax_code`, Stripe Tax, Managed Payments) exist only in `infrastructure/stripe/`.

### 2. The provider follows the catalog, through the worker

- Catalog prices are **immutable** (amount, currency, period): only their availability, trial and metadata change. Nothing has to be rebuilt at the provider when a price « changes »: a new amount is a new catalog price, published on its own; the old one is deactivated in the catalog.
- What does change follows: the product's name and description (the current revision's translation in the instance's default locale, the product's own name without one), its tax code, its availability, and the availability of its prices. A price no longer offered by the catalog is withdrawn at the provider **only when Pilo created it**; subscriptions billed with it are never affected.
- **Queued, not synchronous.** The catalog tells a port a product changed (`ProductChanges`); a bridge asks billing, which enqueues `billing.sync-provider-product` only when Pilo published that product. The worker re-reads the catalog and the provider and converges, so a late, repeated or out-of-order job is harmless, and a provider outage never fails a catalog edit. The catalog still knows nothing of billing or providers, and billing reads the catalog only through its public use cases.
- Not covered: a change of the catalog's default locale does not re-describe every published product by itself; the next change of a product does.

### 3. Tax handling is a setting of the provider configuration

- `taxHandling: none | provider_tax | merchant_of_record`, default `none`, with `priceTaxBehavior: exclusive | inclusive` for the last two.
  - `none`: nothing is asked of the provider. Existing configurations keep it, and their checkouts send exactly what they sent before.
  - `provider_tax`: the SaaS stays the seller. Checkouts ask the provider to compute tax from the buyer's address and to collect a business tax id.
  - `merchant_of_record`: the provider is the seller. Checkouts enable it and send none of what the provider then controls.
- **On the configuration, not on the instance's billing settings.** A configuration is one account at the provider (ADR-009 § 3); whether tax is set up, or the merchant-of-record service activated, is a fact about that account. An application can hold several configurations (the one it left keeps its subscriptions): each sells with its own handling. A new configuration therefore **starts at `none`**: another account has its own set-up, and its prices have to be mapped again anyway.
- **The provider model follows the handling.** `mode` is `MERCHANT_OF_RECORD` when the configuration sells as merchant of record, `PAYMENT_PROCESSOR` otherwise (amends ADR-009 § 8).
- **The provider is asked first.** Before `provider_tax` is accepted, the adapter reads what the provider says about tax on the account; « not set up » refuses the setting (`TAX_NOT_CONFIGURED_AT_PROVIDER`) rather than failing later at the buyer's checkout. A provider that cannot tell does not block. Nothing can be asked about the merchant-of-record service: its refusal surfaces at the first checkout.
- **New checkouts only.** A change of setting never touches an existing subscription: each keeps what its own checkout asked of the provider, on the provider price it was sold with. The checkout freezes the handling with the sale.
- **Prices carry the tax behaviour.** Published prices are created with the configuration's `priceTaxBehavior`, and a mapping records what its provider price says. With a handling, a price whose behaviour differs is refused: at the manual link, at checkout and at a plan change (`PRICE_TAX_BEHAVIOR_MISMATCH`), because the buyer would be charged another amount than the setting says. With `none`, a price's tax behaviour has no effect and is not looked at.
- **Changing the handling when mapped prices carry another behaviour is refused** (`TAX_BEHAVIOR_CONFLICT`) unless the admin asks to **republish**: each such price, a manually linked one included, gets a provider price Pilo creates with the new behaviour. A provider's price cannot change its tax behaviour once set, so this is the only way. The price Pilo had created is withdrawn; the admin's is left untouched.
- **Replaced provider prices are kept** (`billing_retired_price_mappings`): a subscription still billed with one keeps resolving to its catalog price at its next renewal. Without this, republishing would break the convergence of every existing subscription.

### 4. Product tax codes are billing data

- A product tax code is how a provider classifies what is sold. The catalog must not learn about providers, so the codes live in billing: a default per application and provider, and a product's own, keyed by the catalog product id.
- Kept **per provider name**, not per configuration: a code describes the product in a provider's vocabulary, and stays true when the application moves to another account of the same provider.
- With the provider as merchant of record, a product is published only with a code the adapter knows as eligible (`PRODUCT_TAX_CODE_REQUIRED`), the setting is refused while a published product lacks one, and a published product can never lose it.

### 5. Revenue is recorded net of tax

- The provider's total carries the tax it added on top of tax-exclusive prices. The sale is compared with the catalog's amount **without that tax**; tax-inclusive prices, and a sale without handling, are compared as charged.
- The checkout keeps the tax the provider computed (`tax_amount`), and the revenue journal keeps it apart (`tax`): `collected` is always net of tax, for a checkout as for a renewal invoice.
- **Limit:** MRR is derived from the catalog price. With tax-inclusive prices it includes the tax share, which depends on each buyer's country; `collected` stays net.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| Tax handling on the provider configuration (chosen) | a fact of the account; several configurations keep their own; existing subscriptions keep theirs | a new account starts at `none` and must be set again |
| Tax handling in the instance's billing settings | one place | wrong as soon as two accounts differ; says nothing true about the account an old subscription lives on |
| Follow-ups synchronous, in the catalog's request | nothing to queue | a provider outage fails a catalog edit; the catalog would call billing |
| Follow-ups queued (chosen) | converges; retried; the catalog only signals | eventual: the provider is a moment behind |
| Refuse a change of tax behaviour while prices are mapped | simplest | no way out: a price is published with the current behaviour, so the mapped ones could never be replaced |
| Republish on request (chosen) | one explicit action; subscriptions untouched | Pilo keeps the replaced prices |
| Tax codes in the catalog | next to the product | the catalog would hold a provider's vocabulary |

## Consequences

- Billing gains `billing_provider_products`, `billing_retired_price_mappings` and `billing_product_tax_codes`; configurations gain the handling, mappings their origin and tax behaviour, checkouts the frozen handling and the tax, the journal its tax. All additive, with defaults that keep every existing row as it behaves.
- New admin routes: publication (`POST /v1/admin/billing/prices/{id}/publish`, `POST /v1/admin/billing/prices/publish`), tax handling (`GET|PUT /v1/admin/billing/tax`), product tax codes (`GET /v1/admin/billing/product-tax-codes`, `PUT …/default`, `PUT …/products/{productId}`). The runtime API does not change: a checkout still answers the catalog's amount, and tax is the provider's to show.
- A restricted key needs more rights only for what is used: writing products and prices to publish, reading the tax settings for `provider_tax` (`docs/BILLING.md` § 7).
- The worker's catalog module also reads products, for the follow-ups.
- Not decided here: importing the provider's existing products and prices into the catalog (Issue #437, part 3); routing by market.
