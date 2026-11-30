# ADR-010 — Billing provider protocol and adapter boundary

## Status

Accepted (Issue #58); implemented by the `billing-stripe` extraction (Issue #64). Builds on ADR-009 (billing); records the first extraction ADR-001 (modular monolith) allows; within ADR-007 (one instance per customer).

**Amended by ADR-016:** the adapter returns into the Platform process. The process boundary (§ 7), Pilo composing the instance (§ 8), the second credential level (§ 5) and the options table no longer apply. The protocol's operations, normalized states, presentations, capabilities, routing and webhooks stay.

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

1. **`BillingProvider` protocol v1** is a versioned contract (`billing-provider-protocol/v1`), independent of the transport and **defined on the wire**: JSON schemas of each operation's request and response, normalized errors and the protocol version, with TypeScript types derived from them; it depends on no provider SDK, framework, database or Platform domain, so that an adapter may be written in another language. It speaks Platform's language, never a provider's, and contains the operations D1–D5 use, plus two for the process boundary (no operation is added before a journey needs it):
   - `verifyCredentials`, `retrievePrice`, `createCustomer`;
   - `createCheckout → { externalCheckoutId, presentation }`, `retrieveCheckout → ProviderCheckout`;
   - `retrieveSubscription → ProviderSubscription`, `changeSubscription`, `cancelSubscription`;
   - `createPortalSession → ProviderPortalSession`;
   - `verifyWebhook → ProviderEvent` (asynchronous);
   - `capabilities`, `health`.
   Provider mechanisms (Stripe Checkout Session, PaymentIntent, Subscription Schedule, portal configuration) stay inside the adapter: a Subscription Schedule is how Stripe implements `changeSubscription(NEXT_PERIOD)`, nothing more.
2. **Normalized states.** `ProviderCheckout` carries Platform states (`OPEN | PAID | UNPAID | EXPIRED`, payment and subscription references), `ProviderSubscription` keeps its normalized status (`active | past_due | ended | incomplete`), price and quantity, and `ProviderEvent` its Platform kind. Each adapter translates.
3. **Checkout presentation, not a URL.** `presentation` is `REDIRECT { url }` or `EMBEDDED { provider, clientSecret, publishableKey }` (browser-side values only). Platform remains the authority on organization, revision, price, market, provider, amount, currency, idempotence and fulfilment; payment data goes from the browser to the provider, never through Platform; success comes only from provider events.
4. **Capabilities** are announced by the adapter (`checkout.redirect`, `checkout.embedded`, `one_time_payments`, `subscriptions`, `deferred_subscription_changes`, `refunds`, `customer_portal`) and narrowed per provider configuration. A journey checks the capabilities of the configuration routed for it, never an instance-wide flag.
5. **The adapter is stateless towards Platform and has no database.** Platform keeps every business state (checkouts, subscriptions, pending changes, grace, mappings, routing, inbox). An adapter may keep provider-side objects it owns (e.g. the Stripe portal configuration, found by its metadata, never modifying configurations it did not create); it stores no Platform state.
   - **Credentials, first level (this ADR):** Platform keeps custody (admin API, encrypted at rest, ADR-007) and passes the configuration's credentials with each call over the authenticated channel. This isolates deployment and the provider SDK, not the secret: a full compromise of Platform still reaches it.
   - **The first level is not the production secret boundary.** An authenticated channel on a private network is not a confidential one. ADR-011 settles transport confidentiality, service identity, credential rotation and secret custody, and gates the first paying customer on them; moving to an opaque credential reference must change nothing in the catalog, usage or billing use cases.
   - **Credentials, second level (ADR-011):** Platform holds only an opaque `credentialRef`; the adapter alone can read the real secret, with a store or key Platform does not have. Not a prerequisite of the extraction.
6. **Webhooks stay on Platform.** The public route `/v1/billing/webhooks/{provider}/{key}` and the inbox remain in Platform; the adapter only verifies a raw body with the configuration's secret and normalizes the event.
7. **Process boundary: one adapter container per provider and per instance, from the extraction.** This is the measurable need ADR-001 asks for, recorded here:
   - **Release independence**: a provider upgrade (`billing-stripe 1.4 → 1.5`) or a new provider (`billing-paddle 1.0`) ships as its own image; Pilo redeploys only that adapter, never rebuilds or redeploys the Platform core.
   - **Security boundary**: the Platform process carries no provider SDK; the adapter has no database access, no public route, and egress restricted to its provider.
   - Topology of an instance using billing: `api`, `worker`, `migration`, `billing-<provider>` (one per provider configured), PostgreSQL. Pilo deploys each by immutable image digest; Platform never deploys anything (ARCHITECTURE.md, principle 13).
   - Transport v1: plain request/response over the instance's private network (HTTP/JSON), or a Unix socket where the runtime makes it easy; authenticated by a bearer secret generated by Pilo, **distinct per instance and per adapter** (never one secret shared by every component), compared in constant time, never logged, never a business credential; timeouts and rate limits on both sides; the protocol version is checked on every call.
   - Failure: an unavailable adapter is `502 PROVIDER_UNAVAILABLE` on API journeys (as a provider outage today) and a retried job in the worker; on webhook ingress Platform answers an error status so that the provider retries, and never stores an unverified event.
   - **Never a shared multi-tenant adapter service** across instances: it would hold every SaaS's provider credentials and stand between SaaS and their customers, contradicting ADR-009 (Pilo is never a financial intermediary).
8. **Pilo composes the instance; Platform configures billing.** Two authorities, never calling each other (the general rule is ADR-012; billing specifics here):
   - Pilo (control) decides which components run in an instance and deploys them: an instance without billing has no adapter; one with Stripe has `billing-stripe`; one routing by market may have `billing-stripe` and `billing-paddle`. The migration runner stays a one-shot job of each deployment. Pilo knows images, hosts, networks, limits, policies, rollout and rollback; it knows nothing of customers, subscriptions, mappings, webhooks or markets.
   - Platform receives each adapter as logical configuration injected by Pilo (environment contract: per provider an endpoint and its own secret, e.g. `BILLING_ADAPTER_STRIPE_URL` and `BILLING_ADAPTER_STRIPE_SECRET`). It never asks Pilo to deploy anything (ARCHITECTURE.md, principle 13).
   - Platform tells which adapters it can reach: the admin API exposes, per provider, reachability, protocol version and capabilities (`GET /v1/admin/billing/adapters`). Configuring a provider whose adapter is missing, unhealthy or speaks another protocol version is refused (`409 PROVIDER_ADAPTER_UNAVAILABLE`).
   - Console (or a Pilo workflow above both) makes « Connect Stripe » one action: ensure the `billing-stripe` component through Pilo, wait until Platform reports it reachable and compatible, then configure the provider through Platform's admin API.
   - Removing a provider: Platform first proves that no active financial relation uses its configurations (an explicit retirement, ADR-009 « operational until explicitly retired »), then Pilo may remove the component once no configuration needs it.
9. **Routing is billing's policy, not the provider's.** Several provider configurations may be active; a route `market → configuration` (plus a default route) picks one for new business. The buyer's market comes from an authoritative source and is frozen on the checkout with the configuration, price, revision, amount and currency. No smart routing and no automatic PSP fallback in v1. This replaces « one active configuration » (the partial unique index of D1) by « one effective route per market ».
10. **The second provider is a destructive test** of protocol v1: v1 may break and be fixed where Stripe made it too specific, before v1 is declared stable.
11. **Redaction.** Checkout URLs, portal session URLs and browser tokens are short-lived but sensitive: Platform and adapters never log them; one generic redaction rule, not a rule per format.

## Options considered for the process boundary

| Option | For | Against |
| --- | --- | --- |
| Sidecar per instance (chosen) | provider releases decoupled from the core, any language, provider SDK out of the Platform process, adapter without database or public route, third-party adapters possible | one more container per instance for Pilo, a network hop, inter-process authentication, partial failures to handle |
| In-process package | no new service, no network hop, same failure modes as today | every provider change is a Platform release; provider SDK and decrypted secrets in the core process; keeps the coupling the extraction is meant to remove |
| Shared adapter service | one deployment for all instances | holds every SaaS's credentials; Pilo in the payment path; rejected (ADR-009) |
| Dynamically loaded plugin | no network hop, third-party code | runs foreign code with the instance's secrets and database access; supply-chain risk; rejected |

## Consequences

- `libs/domains/billing` depends on the protocol (a client), not on Stripe; the Stripe SDK leaves Platform's image for the `billing-stripe` image.
- **Success criterion of the extraction**: D1–D5 behave exactly as before, with no change to the billing use cases, the catalog or usage. If any of them must know that Stripe now lives elsewhere, the extraction is wrong.
- Tests: Platform's suites run against a fake adapter speaking the protocol; the adapter has its own contract tests against a fake Stripe; one end-to-end suite runs both containers; the real Stripe smoke (D2–D5) is replayed after the extraction.
- `docs/DEPLOY.md` gains the adapter in the runtime topology when the extraction ships.
- The HTTP API consumed by applications does not change for redirect checkouts; `createCheckout` responses gain a `presentation` while `url` stays during a deprecation period.
- Migrations: provider configurations gain capabilities (derived) and optional non-secret public values (e.g. a Stripe publishable key); routes are a new billing table keyed by `marketId`; checkouts gain the frozen `buyerMarket`. All additive.
- Console can show, per configuration, its provider, capabilities and routes, and per organization its financial relations, each with its provider and portal.
- Upgrading only an adapter (`billing-stripe 1.4.2 → 1.4.3`) replaces only that container; `api`, `worker` and PostgreSQL are untouched.
- `docs/DEPLOY.md` (environment contract) gains the adapter endpoints and the adapter secret when the extraction ships.
- #53 (lifecycle acceptance with Stripe Test Clocks) stays the gate before the first paying customer; it does not block the extraction.

## Open questions (to settle before Accepted)

- Location of the adapter in the monorepo (`apps/billing-stripe`, with the protocol types in a shared package).
- Transport detail: HTTP on the private network by default; Unix socket only if every target runtime of Pilo supports a shared socket between containers.
- How the buyer's market is resolved when the billing country is unknown (organization setting, BFF input, or default route).
- Runtime hardening, image signing, egress policy and the second level of credential custody: decided by ADR-011 (instance security boundary).
