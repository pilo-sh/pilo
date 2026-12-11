---
name: pilo-billing
description: Integrates Pilo billing into an application with the Pilo SDKs (@pilo-sh/sdk, github.com/pilo-sh/pilo-go) - the catalog for a pricing page, checkout, entitlements, paid subscriptions (change, cancel), the customer portal, credits and usage events with reservations - and separates the one-time admin configuration (payment provider key, publishing the catalog to the provider, tax handling) from runtime calls. Use when building a pricing page, an upgrade or checkout flow, feature gating on a plan, usage metering or credits against a Pilo instance.
---

# Pilo billing with the SDKs

Pilo sells the application's **catalog** (products: plans, add-ons, services; their prices and the rights, "entitlements", they give) to **organizations**, through the payment provider configured on the instance (Stripe today). Two very different sides:

|                   | Who                         | How                            | When                             |
| ----------------- | --------------------------- | ------------------------------ | -------------------------------- |
| **Configuration** | an admin of the application | the console (or the admin API) | once, and when the offer changes |
| **Runtime**       | your backend                | the SDKs with `PILO_API_KEY`   | on every request                 |

Never put configuration into application code, and never call the admin API from your backend: the SDKs cover the runtime API only.

## 1. Configuration (admin, in the console)

Done by a person in the console, in this order:

1. **Catalog**: products, their prices (immutable: a new amount is a new price) and entitlements.
2. **Payment provider**: connect the account with a restricted provider key. The secret is write-only (never readable again) and encrypted at rest. Admin route: `PUT /v1/admin/billing/provider`.
3. **Publish the catalog to the provider**: Pilo creates the provider's products and prices itself and records the mappings; no id is copied by hand. Idempotent: repeating it changes nothing, and completes a run that stopped. Admin routes: `POST /v1/admin/billing/prices/publish` (all, or one product) and `POST /v1/admin/billing/prices/{catalogPriceId}/publish`. Each price answers `PUBLISHED`, `UNCHANGED`, `SKIPPED` or `FAILED`.
4. **Tax handling** (`GET`/`PUT /v1/admin/billing/tax`): `none` (default), `provider_tax` (the provider computes tax; its tax settings must be complete, else `TAX_NOT_CONFIGURED_AT_PROVIDER`), or `merchant_of_record` (the provider sells; products need an eligible tax code, `PRODUCT_TAX_CODE_REQUIRED`). `priceTaxBehavior` (`exclusive` or `inclusive`) goes with the last two. It applies to **new checkouts only**. A tax behaviour change that conflicts with mapped prices is refused (`TAX_BEHAVIOR_CONFLICT`) unless republished.

The Pilo MCP server (`sdks/mcp`, docs/TOOLING.md) lets an assistant read this configuration and, when writes are allowed, publish prices and set tax handling.

## 2. Runtime: the pricing page

The catalog is readable with a key holding `catalog.read`, without a person:

```ts
const { items: products } = await pilo.catalog.listProducts({ locale: 'en', market: 'eu' });
// product.key, product.name, product.prices[i].id / amount (minor units) / currency / interval
const pro = await pilo.catalog.getProduct('pro', { locale: 'en' });
```

```go
products, err := client.Catalog.ListProducts(ctx,
	pilo.CatalogListProductsQuery{Locale: "en"})
```

`MARKET_NOT_FOUND`, `PRODUCT_NOT_FOUND`: the key or market does not exist (they are instance data, never hardcode them beyond configuration).

## 3. Checkout

The signed-in person (with `billing.manage` in the organization) pays for a catalog price. Send only the price id (and a quantity, a promotion code the buyer typed): Pilo resolves and freezes what is sold. Redirect the browser to `url`.

```ts
const checkout = await pilo.billing.createCheckout(
  organizationId,
  { priceId, quantity: 1 },
  { sessionToken },
);
redirect(checkout.url!);

// Return page: rights are granted once the provider confirms, never by the return itself.
const current = await pilo.billing.getCheckout(organizationId, checkout.id, { sessionToken });
// current.status: PENDING until PAID (or FAILED, EXPIRED)
```

```go
checkout, err := client.Billing.CreateCheckout(ctx, organizationID,
	pilo.BillingCreateCheckoutParams{PriceID: pilo.Ptr(priceID)}, pilo.WithSessionToken(token))
```

Codes: `BILLING_NOT_CONFIGURED` (409, no provider connected), `PRICE_NOT_PAYABLE` (422, inactive or not published), `PROMOTION_CODE_INVALID`, `CHECKOUT_LINK_UNUSABLE`, `PROVIDER_UNAVAILABLE` (502: retry later), `FORBIDDEN` (the person lacks `billing.manage`).

A checkout link (`billing.getCheckoutLink`, its token in your URL) describes a pre-built offer; pass `checkoutLink` instead of `priceId` to buy it.

## 4. Entitlements: gate features on them

```ts
const { entitlements } = await pilo.commerce.getEntitlements(organizationId, { sessionToken });
// entitlements['projects.max'] === 20, entitlements['sso'] === true, or 'unlimited'
```

```go
rights, err := client.Commerce.GetEntitlements(ctx, organizationID, pilo.WithSessionToken(token))
```

Decide on entitlements, never on a plan's name or a price id: the offer changes, the rights' keys stay. Pilo enforces only the rights on its own resources; your backend enforces the others. Cache them briefly and refresh on `subscription.*` webhooks.

## 5. Paid subscriptions and the portal

```ts
const { items } = await pilo.billing.listSubscriptions(organizationId, { sessionToken });
await pilo.billing.changeSubscription(
  organizationId,
  subscriptionId,
  { priceId: newPriceId, effective: 'NEXT_PERIOD' },
  { sessionToken },
);
await pilo.billing.cancelSubscription(
  organizationId,
  subscriptionId,
  { atPeriodEnd: true },
  {
    sessionToken,
  },
);
const { url } = await pilo.billing.openPortal(organizationId, { sessionToken });
```

Changes and cancellations are **asked to the provider first**: accepted, not yet effective (`pendingChange`); rights change once the provider confirms. Codes: `CHANGE_NOT_ALLOWED`, `SUBSCRIPTION_NOT_FOUND`, `NO_BILLING_CUSTOMER`, `BILLING_PORTAL_NOT_CONFIGURED`. All subscriptions, paid or granted by an admin: `pilo.commerce.listSubscriptions`.

## 6. Credits and usage

Your backend (a key holding `usage.write`, linked to a usage source by an admin) reports consumption. Reserve before a costly operation, report against the reservation, then settle (or release on failure). Both creates take an **idempotency key**: retrying with the same key and content answers the first result.

```ts
const reservation = await pilo.usage.reserveCredits(
  organizationId,
  { amount: 50 },
  { idempotencyKey: `task_${taskId}:reserve` },
);
await pilo.usage.reportEvent(
  {
    organizationId,
    occurredAt: new Date().toISOString(),
    items: [{ meter: 'llm.tokens', quantity: 1200 }],
    reservationId: reservation.id,
  },
  { idempotencyKey: `task_${taskId}:llm` },
);
await pilo.usage.settleReservation(organizationId, reservation.id);
// on failure instead: await pilo.usage.releaseReservation(organizationId, reservation.id);

const credits = await pilo.usage.getCredits(organizationId, { sessionToken }); // available, debt…
```

```go
reservation, err := client.Usage.ReserveCredits(ctx, organizationID,
	pilo.UsageReserveCreditsParams{Amount: 50}, pilo.WithIdempotencyKey("task_42:reserve"))
_, err = client.Usage.ReportEvent(ctx, pilo.UsageReportEventParams{
	OrganizationID: organizationID,
	OccurredAt:     time.Now().UTC(),
	Items:          []pilo.UsageReportEventParamsItem{{Meter: "llm.tokens", Quantity: 1200}},
	ReservationID:  pilo.Value(reservation.ID),
}, pilo.WithIdempotencyKey("task_42:llm"))
_, err = client.Usage.SettleReservation(ctx, organizationID, reservation.ID)
```

Codes: `INSUFFICIENT_CREDITS` (402), `CREDIT_LIMIT_EXCEEDED`, `UNKNOWN_METER`, `UNKNOWN_USAGE_SOURCE`, `USAGE_SOURCE_FORBIDDEN` (the key is not linked to the source), `RESERVATION_CLOSED`, `USAGE_EVENT_CONFLICT` / `RESERVATION_CONFLICT` (same key, different content). A usage event is always recorded: consumption beyond the credits becomes debt.

## Security

- Prices, amounts and rights come from Pilo, never from the browser: send a price id, read the amount back.
- Grant nothing on the checkout's return page: wait for `PAID` or for the `purchase.completed` / `subscription.started` webhook.
- The provider key and webhook secrets live in Pilo (configured in the console), never in your code or repository.
- Amounts are integers in minor units per currency: never floats, never converted silently.
