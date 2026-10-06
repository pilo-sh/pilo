# ADR-010 — Billing provider protocol and adapter boundary

## Status

Proposed (Issue #58). Builds on ADR-009 (billing), within ADR-001 (modular monolith) and ADR-007 (one instance per customer).

## Context

Billing D1–D5 (ADR-009) shipped with one adapter, Stripe, behind the `BillingProvider` port. The port was shaped by real journeys: one-time checkout, subscriptions, renewals, grace, provider-first cancellation, plan changes, customer portal. Three needs now push on it:

- **Several providers per instance** (#58): routing new business by the buyer's market (`Market` in the catalog) to a provider configuration, several configurations active at once, every existing financial relation staying with its configuration.
- **Checkout presentations** other than a redirect URL: embedded checkouts and, later, an optional official client (`@pilo/checkout`).
- **Replaceable adapters**: adding or upgrading a provider (Paddle, a future Pilo Pay, a customer's PSP) without changing Platform's billing domain, and possibly without redeploying the Platform core.

The current port is a TypeScript interface inside `libs/domains/billing`, and some Stripe shapes leaked into it:

- `ProviderCheckout.sessionStatus` (`open | complete | expired`) and `paymentStatus` (`paid | unpaid | no_payment_required`) are Stripe's values;
- `createCheckout` returns a `url`, assuming a redirect;
- `verifyWebhook` is synchronous, assuming in-process code;
- the registry hands each adapter decrypted secrets, assuming the adapter lives in Platform's process.

## Decision

1. **`BillingProvider` protocol v1** is a versioned contract (`billing-provider-protocol/v1`), independent of the transport. It speaks Platform's language, never a provider's:
   - `verifyCredentials`, `retrievePrice`, `createCustomer`;
   - `createCheckout → { externalCheckoutId, presentation }`, `retrieveCheckout → ProviderCheckout`;
   - `retrieveSubscription → ProviderSubscription`, `changeSubscription`, `cancelSubscription`;
   - `createPortalSession → ProviderPortalSession`;
   - `verifyWebhook → ProviderEvent` (asynchronous);
   - `capabilities`.
   Provider mechanisms (Stripe Checkout Session, PaymentIntent, Subscription Schedule, portal configuration) stay inside the adapter: a Subscription Schedule is how Stripe implements `changeSubscription(NEXT_PERIOD)`, nothing more.
2. **Normalized states.** `ProviderCheckout` carries Platform states (`OPEN | PAID | UNPAID | EXPIRED`, payment and subscription references), `ProviderSubscription` keeps its normalized status (`active | past_due | ended | incomplete`), price and quantity, and `ProviderEvent` its Platform kind. Each adapter translates.
3. **Checkout presentation, not a URL.** `presentation` is `REDIRECT { url }` or `EMBEDDED { provider, clientSecret, publishableKey }` (browser-side values only). Platform remains the authority on organization, revision, price, market, provider, amount, currency, idempotence and fulfilment; payment data goes from the browser to the provider, never through Platform; success comes only from provider events.
4. **Capabilities** are announced by the adapter (`checkout.redirect`, `checkout.embedded`, `one_time_payments`, `subscriptions`, `deferred_subscription_changes`, `refunds`, `customer_portal`) and narrowed per provider configuration. A journey checks the capabilities of the configuration routed for it, never an instance-wide flag.
5. **The adapter is stateless towards Platform.** Platform keeps custody of provider credentials (admin API, encrypted at rest, ADR-007) and of every business state (checkouts, subscriptions, pending changes, grace, mappings, routing, inbox). An adapter may keep provider-side objects it owns (e.g. the Stripe portal configuration, found by its metadata, never modifying configurations it did not create); it stores no Platform state.
6. **Webhooks stay on Platform.** The public route `/v1/billing/webhooks/{provider}/{key}` and the inbox remain in Platform; the adapter only verifies a raw body with the configuration's secret and normalizes the event.
7. **Process boundary: in-process first, sidecar allowed by the protocol.**
   - Step 1: the Stripe adapter moves out of `libs/domains/billing/src/infrastructure` into its own package, implementing protocol v1, loaded by the registry. No new infrastructure service (ADR-001, CLAUDE.md rule 10).
   - Step 2, only on a measurable need (a third-party or customer-written adapter, a provider release cadence decoupled from Platform's, isolating a provider SDK): the same protocol over HTTP/JSON to an **adapter sidecar deployed per instance**, on the instance's private network, authenticated by a per-instance token injected by Pilo, versioned by protocol version. A follow-up ADR records that need when it appears.
   - **Never a shared multi-tenant adapter service** across instances: it would hold every SaaS's provider credentials and stand between SaaS and their customers, contradicting ADR-009 (Pilo is never a financial intermediary).
8. **Routing is billing's policy, not the provider's.** Several provider configurations may be active; a route `market → configuration` (plus a default route) picks one for new business. The buyer's market comes from an authoritative source and is frozen on the checkout with the configuration, price, revision, amount and currency. No smart routing and no automatic PSP fallback in v1. This replaces « one active configuration » (the partial unique index of D1) by « one effective route per market ».
9. **The second provider is a destructive test** of protocol v1: v1 may break and be fixed where Stripe made it too specific, before v1 is declared stable.
10. **Redaction.** Checkout URLs, portal session URLs and browser tokens are short-lived but sensitive: Platform and adapters never log them; one generic redaction rule, not a rule per format.

## Options considered for the process boundary

| Option | For | Against |
| --- | --- | --- |
| In-process package (chosen first) | no new service, no network hop, same deployment and failure modes as today, satisfies ADR-001 | a provider upgrade ships with a Platform release; adapters must be TypeScript |
| Sidecar per instance (allowed later) | provider releases decoupled, any language, SDK isolation, third-party adapters | one more container per instance for Pilo, a network hop, inter-process authentication, partial failures to handle |
| Shared adapter service | one deployment for all instances | holds every SaaS's credentials; Pilo in the payment path; rejected (ADR-009) |
| Dynamically loaded plugin | no network hop, third-party code | runs foreign code with the instance's secrets and database access; supply-chain risk; rejected |

## Consequences

- `libs/domains/billing` depends on the protocol package, not on Stripe; the Stripe SDK leaves the billing domain package.
- The HTTP API consumed by applications does not change for redirect checkouts; `createCheckout` responses gain a `presentation` while `url` stays during a deprecation period.
- Migrations: provider configurations gain capabilities (derived) and optional non-secret public values (e.g. a Stripe publishable key); routes are a new billing table keyed by `marketId`; checkouts gain the frozen `buyerMarket`. All additive.
- Console can show, per configuration, its provider, capabilities and routes, and per organization its financial relations, each with its provider and portal.
- #53 (lifecycle acceptance with Stripe Test Clocks) stays the gate before the first paying customer; it does not block the extraction.

## Open questions (to settle before Accepted)

- Step 1 package location and name (`libs/billing-providers/stripe` or under `libs/shared`).
- Whether step 2 is needed at all for Pilo's launch, or only for a second provider / Pilo Pay.
- How the buyer's market is resolved when the billing country is unknown (organization setting, BFF input, or default route).
