# ADR-009 — Billing: a capability of each instance, with the SaaS's own payment provider

## Status

Proposed (Issue #44). Details in `docs/BILLING.md`.

## Context

ADR-008 made subscriptions and purchases exist without payment: the admin API creates them, and « a payment provider will later trigger exactly the same objects ». Pilo now sells paid plans and one-time credit packs: organizations must pay by themselves.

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
3. **Billing keeps the mappings to the provider**: catalog price → provider product and price, organization → billing customer → provider customer. A provider subscription is linked to, but is not, a catalog subscription.
   Two kinds of accounts are never mixed: the **instance's provider configuration** (the SaaS's own account at the provider: provider, credentials, webhook secret) and the **billing customer** (an end customer of the SaaS, one per paying organization).
4. **The provider never creates entitlements.** Billing changes the catalog only through its public use cases, and only after a confirmed financial state (payment succeeded, change accepted by the provider, refund confirmed).
5. **A paid subscription follows billing's calendar.** A catalog subscription created by billing is *managed*: its period advances only when billing confirms the next period (paid through a date), never by the catalog's lazy renewal alone. The provider's confirmed period is the only calendar.
6. **Webhooks are an inbox.** Every provider event is verified (signature), stored once per provider event id, and processed by the worker. Processing is idempotent, tolerates events received out of order, and re-reads the provider's current state instead of applying an event payload blindly.
7. **Policies are instance settings**: what happens after a failed renewal (grace period, then suspend, cancel or downgrade to the group's default offer), cancellation timing, checkout return URLs. Platform imposes none of them.
8. **The provider is an instance choice** (`billing.provider = stripe`, `paddle`…), among the adapters Platform ships. Two provider models are distinct: `PAYMENT_PROCESSOR` (the SaaS is the seller; the provider processes payments, e.g. Stripe) and `MERCHANT_OF_RECORD` (the provider is the legal seller and handles tax and invoices, e.g. Paddle, Lemon Squeezy). The model follows from the chosen provider and is never treated as equivalent to the other.
9. **Stripe is the first adapter, not a dependency of the domain.** The domain depends on a `BillingProvider` port shaped by the journeys Platform supports, not by an imagined union of every provider. Pilo chooses Stripe; another adapter (Paddle…) comes when a customer chooses it.
10. **No dependency without need**: the Stripe adapter calls the HTTP API with `fetch` and verifies signatures with `node:crypto`; no provider SDK unless the adapter proves it necessary.
11. **Out of scope for this step**: usage invoiced in money, coupons, trials, per-seat billing, quotes, custom invoices, advanced disputes. A confirmed refund refunds the catalog purchase but does not revoke credits yet (`docs/USAGE.md` → Révocation d'un grant).

## Delivery

- D1 — foundation: the instance's provider configuration (provider choice, encrypted secrets), billing customers, price mappings, webhook inbox.
- D2 — one-time checkout: a credit pack paid through checkout becomes a catalog purchase, then credits.
- D3 — subscriptions: subscribe, confirmed renewals, payment failures and their policy, cancellation.
- D4 — plan changes (`IMMEDIATE`, `NEXT_PERIOD`), orchestrated with the provider before the catalog changes.
- D5 — customer portal (payment methods, invoices) through the provider.

D2 comes before subscriptions: it validates the whole chain (catalog price → checkout → provider → webhook → purchase → allocation → usage) without a subscription lifecycle.

## Consequences

- New domain `billing` in every instance, with ports to the catalog (public use cases through `apps/api/src/bridges`) and to organizations (memberships, `billing.manage`).
- The catalog gains managed subscriptions (decision 5): an additive change, existing admin subscriptions keep their lazy renewal.
- A public webhook route authenticated by the provider's signature, not by an API key. Platform never knows its own hostname: the instance's webhook URL is registered at the provider by Pilo or the customer, who gives Platform the signing secret through the admin API.
- Provider secrets are instance configuration, set through the instance's admin API (by the SaaS or by Pilo on its behalf) and encrypted at rest like OAuth secrets; non-secret identifiers stay in clear. Pilo may read whether billing is configured and with which provider, never credentials, customers or payments.
- Webhooks reach the SaaS's instance, never Pilo.
