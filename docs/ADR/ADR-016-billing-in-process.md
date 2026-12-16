# ADR-016 — Billing providers in the process, with a quick Stripe setup

## Status

Accepted with Issue #177. Settles ADR-015 § 7 (« Billing outside the process »). Amends ADR-010 (§§ 5, 7, 8 and the options table) and ADR-011 (every part about the adapter process). Closes the reason for #67 and #68.

## Context

ADR-010 moved the Stripe adapter out of Platform into its own image, `billing-stripe`, reached over the instance's private network. ADR-011 then made that channel confidential and mutually authenticated, and moved the provider secrets behind an opaque `credentialRef` only the adapter could read. Both rested on ADR-007 and ADR-012: Pilo Control composed every instance, deployed each adapter next to it and gave each workload its identity.

ADR-015 withdrew that model. A Platform instance is now one application that a developer runs alone, from one image, with `docker compose up`; Control is no longer required. Under that model the separate adapter costs more than it gives:

- **Self-hosting needs two images** to take a payment, plus a shared secret or certificates between them. The console shows « no adapter deployed » to a developer who only wanted to sell a plan.
- **The reasons for the split are gone.** Release independence served Pilo redeploying one container across many instances it operated. The security boundary (SDK and secrets outside the core) needed workload identities and a secret store that Control would provide, and that a self-hosted developer does not have.
- **Setting Stripe up asks for two secrets and a manual step.** The developer creates a webhook endpoint in Stripe's dashboard by hand, with an address they must assemble, then copies its signing secret back.

Competitors aimed at the same developers make Stripe a one-step setup. RevenueCat, for example, installs its own Stripe App from Stripe's marketplace and connects through it.

## Decision

### 1. The Stripe adapter runs in the Platform process

- The Stripe adapter lives in `libs/domains/billing`, in infrastructure, behind the existing `BillingProvider` port. The Stripe SDK returns to Platform's image.
- **The port keeps what ADR-010 made right:** operations in Platform's language, normalized states, checkout presentations, capabilities, provider objects kept inside the adapter, and webhooks received by Platform. The billing use cases, the catalog and usage do not change.
- **What goes away:**
  - the HTTP adapter client and the adapter server;
  - the `billing-stripe` image, its application (`apps/billing-stripe`) and its release workflow;
  - the transport: shared secret, mTLS and workload identity;
  - the `BILLING_ADAPTER_*` environment;
  - the adapters' reachability report (`GET /v1/admin/billing/adapters`) and `PROVIDER_ADAPTER_UNAVAILABLE`.
- **A provider outage** stays `502 PROVIDER_UNAVAILABLE` on API journeys and a retried job in the worker, as before the extraction.
- **A second provider** (Paddle, when a customer chooses it) is another adapter in the same place, and stays the destructive test of the port (ADR-010 § 10). An adapter outside the process is not excluded forever. It would need its own decision and a measured need.

### 2. Provider secrets stay with Platform

- Provider secrets are the developer's own keys. Platform keeps them encrypted at rest with `ENCRYPTION_KEY` and decrypts them only for a call. It never returns them in a response, never logs them and never puts them in a job payload.
- The second level of ADR-011 (`credentialRef`, a secret store, workload identity) is withdrawn with the separate process. A self-hosted instance has no store to delegate to. Protecting `ENCRYPTION_KEY` and the database is the operator's responsibility (`docs/SECURITY.md`).
- **A restricted key is the recommended secret.** It holds only the permissions Platform uses, so a leak is narrower than a leak of the account's secret key. Its permissions follow what the adapter calls:
  - write on Checkout Sessions, Customers, Subscriptions, Subscription Schedules and the Customer Portal;
  - read on Prices, on Invoices (a subscription is read with its latest invoice, #466) and on the account;
  - write on Webhook Endpoints, for the quick setup.

### 3. Quick setup: one key, Platform does the rest

The owner pastes one Stripe key in the console. Platform then:

1. **Checks the key**, and reads the mode (test or live) and the account it belongs to. Nothing is saved when the check fails:
   - a key Stripe refuses is `PROVIDER_CREDENTIALS_REJECTED`;
   - a valid key missing a permission Platform needs is `PROVIDER_CREDENTIALS_INSUFFICIENT`, naming the missing permissions, so the console can say which ones to add.
2. **Creates the webhook endpoint itself** through Stripe's API. The address is `<public base URL>/v1/billing/webhooks/stripe/<key>`, and the endpoint subscribes to the events the adapter handles. Platform keeps the signing secret Stripe returns, encrypted like the key. An address Stripe refuses (not public, for example) is `PROVIDER_WEBHOOK_URL_REJECTED`.
3. **Saves the configuration** as the active one for new payments. The previous one stays operational (ADR-009).

The admin API then shows the configuration without its secrets: the account's display name and id, the mode, and the webhook endpoint (created by Platform, or given by hand).

The public base URL comes from the admin with the request: Platform never knows its own host name. The console proposes its own origin, and the admin can change it when the runtime API is served on another host. Platform marks the endpoint as its own in its metadata, and never changes an endpoint it did not create.

**Manual webhook secret.** Stripe cannot reach an instance on `localhost` or a private network. For that case the admin may still give a webhook secret, for example the one `stripe listen` prints. Platform then creates no endpoint.

**Replacing the key** with another one creates a new configuration, active for new payments. Existing payers stay with the configuration they paid through (ADR-009).

**Disconnecting** stops new payments: the instance has no active configuration, and checkouts answer `BILLING_NOT_CONFIGURED`. A disconnected configuration stays operational for the financial relations it already holds, so that renewals, plan changes, cancellations, the customer portal and their webhooks keep working. Its key and its webhook endpoint therefore stay.

**Retiring** a configuration deletes its key and the endpoint Platform created, and only that endpoint. It is refused while an active subscription or an unfinished checkout still uses the configuration (`409`), as ADR-009 requires (« operational until explicitly retired »).

### 4. « Connect with Stripe », later and on Cloud only

A one-click connection through a Stripe App needs one publisher and one fixed return address, which is how RevenueCat works. A self-hosted instance has neither: each instance has its own host, and an App published by Pilo would make every instance depend on Pilo, which ADR-015 avoids.

When Pilo Cloud exists, it may publish a Pilo Stripe App that hands the instance its access. That flow will have its own decision. The one-key setup stays the path for every instance.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| In the process (chosen) | one image; `docker compose up` takes payments; no transport to secure; the setup the console can make one step | every provider change is a Platform release; the Stripe SDK is in the core image |
| Separate adapter image (ADR-010) | provider releases independent of the core; SDK outside the core | two images and a secured channel for every self-hosted developer; its benefits needed Control, which ADR-015 withdrew |
| Connect through a Pilo Stripe App only | one click, no key to handle | every instance depends on Pilo; no fixed return address for a self-hosted instance |

## Consequences

- One image again: `api`, `worker` and the one-shot `migration`, with PostgreSQL. `docs/DEPLOY.md` loses the adapter from the topology and the environment contract.
- Tests: the billing suites run against a fake `BillingProvider`, as now. The Stripe adapter keeps its tests against a fake Stripe, now inside `libs/domains/billing`. The real Stripe smoke (D2–D5) is replayed once after the move.
- The admin API gains the one-key configuration with an optional webhook secret and the public base URL, and loses the adapters' report. OpenAPI changes with it.
- The console's Payments screens lose the « no adapter » and « incompatible adapter » states. Connecting Stripe becomes one form.
- #67 (`credentialRef`) and #68 (mTLS between workloads) are closed: they served the separate process.
- Platform is deployed nowhere (ADR-015 § 5), so nothing needs a migration path.
