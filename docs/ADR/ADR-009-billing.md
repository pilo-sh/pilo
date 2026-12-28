# ADR-009 — Billing: a capability of each instance, with the SaaS's own payment provider

## Status

Accepted (Issue #44, design merged in #45). Details in `docs/BILLING.md`. The provider protocol and adapter boundary: ADR-010 (proposed). D1 implemented (Issue #46), D2 (Issue #48), D3 (Issue #51), D4 (Issue #55), D5 (Issue #57).

## Context

ADR-008 made subscriptions and purchases exist without payment: the admin API creates them, and « a payment provider will later trigger exactly the same objects ». Acme now sells paid plans and one-time credit packs: organizations must pay by themselves.

A payment provider speaks its own language: checkout sessions, customers, payment intents, invoices, provider subscriptions, retries, refunds, disputes. Translating it directly into catalog states would make the catalog depend on one provider's lifecycle, and two calendars (the provider's billing periods and the catalog's periods) could drift apart.

## Decision

**Billing is a capability of each Platform instance. The instance chooses and configures its own payment provider. Pilo is never a financial intermediary between a SaaS and its customers.**

```text
Pilo control plane      provisions the instance; may know « billing: provider stripe, configured: true »
        │
        ▼
Platform instance         Catalog · Usage · Billing: runs the SaaS's billing
        │
        ▼
The SaaS's provider       its merchant account, contract, payments, refunds, invoices, tax
```

The SaaS owns its provider contract and merchant account, its payments, refunds, invoices and, depending on the provider, its tax. Pilo provides the software that orchestrates them, never a central payment service: payments never transit through Pilo, and Pilo never sees end customers or payments.

1. **Billing is a domain of its own** (`libs/domains/billing`). The catalog says what an organization owns; billing says why it owns it financially; the provider executes payments; usage measures consumption.
2. **The catalog stays the source of truth** for offers, prices, entitlements and allocations. A catalog price never carries a provider id.
3. **Billing keeps the mappings to the provider**, attached to a **provider configuration**, not to a provider name: catalog price → provider price, organization → billing customer → provider customer. An instance has one configuration **active for new payments**; every configuration stays **operational** for its existing obligations (renewals, failures, refunds, webhook retries of its customers) until explicitly retired, so moving to another account or provider keeps both the history and the obligations. Each configuration has a key chosen by the SaaS that addresses it in its webhook URL. A price mapping is checked against the provider (type, currency, amount, interval, interval count, active) and refused when it differs from the catalog price: the mapping never creates a second commercial reality. A provider subscription is linked to, but is not, a catalog subscription.
   Two kinds of accounts are never mixed: the **instance's provider configuration** (the SaaS's own account at the provider: provider, credentials, webhook secret) and the **billing customer** (an end customer of the SaaS, one per paying organization).
4. **The provider never creates entitlements.** Billing changes the catalog only through its public use cases, and only after a confirmed financial state (payment succeeded, change accepted by the provider, refund confirmed).
5. **A paid subscription follows billing's calendar.** Billing and the catalog keep two distinct objects: the billing subscription is the financial relation (`ACTIVE`, `PAST_DUE`, `ENDED`), the catalog subscription the effective commercial right. No catalog subscription exists before the first confirmed payment. A catalog subscription created by billing is *billing-managed*: its period advances only when billing confirms the next one, never because its date arrived. Admin-attributed and free subscriptions keep their autonomous lazy renewal. The provider's confirmed period is the only calendar: there are never two competing clocks.
6. **Webhooks are an inbox.** Every provider event reaches the URL of its configuration, is verified with that configuration's signing secret, stored once per configuration and provider event id, and processed by the worker. Processing is idempotent, tolerates events received out of order, and re-reads the provider's current state instead of applying an event payload blindly. The inbox keeps no provider payload: ids, type and processing state only; keeping payloads would require a bounded retention.
7. **Policies are instance settings**: the grace period after a failed renewal (then billing ends the subscription, provider first, and the catalog's group rules choose the fallback: a separate cancel or downgrade outcome would have the same effect), whether a full refund refunds the catalog purchase, cancellation timing, checkout return URLs. Platform imposes none of them. Billing observes every refund; a partial refund never changes ownership by itself. A `SUSPEND` outcome (rights off, subscription kept) waits for a customer who needs it: it would add a catalog state only to solve a billing problem.
8. **The provider is an instance choice** (`billing.provider = stripe`, `paddle`…), among the adapters Platform ships. Two provider models are distinct: `PAYMENT_PROCESSOR` (the SaaS is the seller; the provider processes payments, e.g. Stripe) and `MERCHANT_OF_RECORD` (the provider is the legal seller and handles tax and invoices, e.g. Paddle, Lemon Squeezy). The model follows from the chosen provider and is never treated as equivalent to the other.
9. **Stripe is the first adapter, not a dependency of the domain.** The domain depends on a `BillingProvider` port shaped by the journeys Platform supports, not by an imagined union of every provider. Acme chooses Stripe; another adapter (Paddle…) comes when a customer chooses it. No billing contract assumes the merchant account belongs to a third-party provider: a Pilo payment offer could one day be one more `BillingProvider`, without changing the catalog or usage.
10. **Using a provider SDK is an infrastructure decision of the adapter**, not part of the domain's contract. For payments, the official SDK is preferred when the runtime supports it (webhook signatures, request encoding, errors, API versions, idempotency keys); it never leaks beyond `infrastructure/<provider>`.
11. **Out of scope for this step**: usage invoiced in money, coupons, trials, per-seat billing, quotes, custom invoices, advanced disputes. A refunded catalog purchase does not revoke credits yet (`RefundPurchase` ≠ `RevokeGrant`) (`docs/USAGE.md` → Révocation d'un grant).

## Delivery

- D1 — foundation, nothing can be bought yet: the instance's provider configuration (provider choice, encrypted secrets), billing customers, price mappings, webhook inbox, the `BillingProvider` port and the Stripe adapter.
- D2 — one-time checkout: a credit pack paid through checkout becomes a catalog purchase, then credits.
- D3 — subscriptions: subscribe, confirmed renewals, payment failures and their policy, cancellation.
- D4 — plan changes (`IMMEDIATE`, `NEXT_PERIOD`), orchestrated with the provider before the catalog changes.
- D5 — customer portal (payment methods, invoices) through the provider.

D2 comes before subscriptions: it validates the whole chain (catalog price → checkout → provider → webhook → purchase → allocation → usage) without a subscription lifecycle.

## Consequences

- New domain `billing` in every instance, with ports to the catalog (public use cases through `apps/api/src/bridges`) and to organizations (memberships, `billing.manage`).
- The catalog gains managed subscriptions (decision 5): an additive change, existing admin subscriptions keep their lazy renewal.
- A public webhook route authenticated by the provider's signature, not by an API key. Platform never knows its own hostname: the instance's webhook URL is registered at the provider by Pilo or the customer, who gives Platform the signing secret through the admin API.
- Provider secrets are instance configuration, set through the instance's admin API (by the SaaS or by Pilo on its behalf); non-secret identifiers stay in clear. Their custody is refined by ADR-011: encrypted in Platform only at level 1, an opaque `credentialRef` read by the adapter from a secret store in production. Pilo may read whether billing is configured and with which provider, never credentials, customers or payments.
- Webhooks reach the SaaS's instance, never Pilo.
