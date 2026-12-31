# ADR-029 — Connect Stripe in one click, through a Stripe App

## Status

Proposed (#14). Implements ADR-016 § 4 (« Connect with Stripe », later and on Cloud only). It keeps ADR-016 § 3 (one pasted key) as the path every instance has. The one-click connection exists on an operated instance only (ADR-022 § 8): a self-hosted instance is unchanged.

## Context

Connecting Stripe today (ADR-016 § 3) means opening Stripe's dashboard, creating a restricted key, ticking about fifteen permissions one by one (one is easily missed), copying the key and pasting it in the console. Pilo does the rest: it checks the key, creates the webhook endpoint, publishes the catalog and applies the tax mode. The developers who tried it find the manual part too long, and Stripe gives no link that creates a key with its permissions already chosen.

Stripe's answer for a product that acts on its users' accounts is a **Stripe App with OAuth** (`stripe_api_access_type: oauth`): the user clicks an install link, signs in to Stripe or creates their account there, accepts the permissions the app declares, and is sent back with a code that the app exchanges for an access token on their account. RevenueCat connects this way. The old Connect OAuth for Standard accounts is not an option: Stripe deprecates it for this use, and Managed Payments excludes Connect platforms.

ADR-016 § 4 left this to the hosted offer, for two reasons that still hold:

- **One publisher, one fixed return address.** An app is published by one Stripe account, and its `allowed_redirect_uris` are fixed in its manifest. A self-hosted instance has its own host; it cannot share Pilo's app.
- **No dependency on Pilo.** A self-hosted instance must never need Pilo's services to take a payment (ADR-015).

ADR-022 settles where the hosted offer's code lives: the core holds what any application needs, the platform holds what exists only because Pilo sells hosting, and nothing specific to Pilo's offer enters the core.

## Decision

### 1. A generic « Stripe App » connection in the core, off unless configured

- **The core gains a second way to obtain a Stripe credential**, beside the pasted key: an OAuth connection through a Stripe App. Its code is generic, and nothing names Pilo's app: the operator configures theirs.
- **On an operated instance only**. It is a convenience of the hosted offer, like the console's cloud mode (ADR-022 §§ 3, 8): one app serves every application of the operator, with one return address on the operator's console. A self-hosted instance keeps the pasted key, its only path, and never depends on a publisher's app.
- **Configured from the environment, by whoever runs the instance**:
  - `STRIPE_APP_CLIENT_ID`, the app's `ca_…` id;
  - `STRIPE_APP_SECRET_KEY`, the secret key of the account that publishes the app, the only credential that exchanges and refreshes tokens;
  - `STRIPE_APP_REDIRECT_URL`, the one return address declared in the app's manifest.

  All three or none, and only with `OPERATOR_API_KEY`: the API refuses to start with a partial set, or with the set on a self-hosted instance. Without them the routes of § 3 do not exist (`404`), and the console shows only the pasted key, as today.
- **Why in the core and not in the platform.** Tokens last one hour and are refreshed by whoever calls Stripe: the API (checkouts, portal, publication) and the worker (renewals, jobs). Keeping the app's secret in the platform would make every refresh a call from the instance to the platform: a dependency of each payment on the platform, and a new contract between them. The exchange is provider code and belongs in the billing adapter (rule 6). What stays out of the core is Pilo's: its Stripe account, its app's listing, and its secret, which only the cloud's environment holds.

### 2. The connection gives a configuration like any other

The OAuth connection ends where the pasted key starts: it produces a **provider configuration** (ADR-009, ADR-016 § 3), active for new payments, with the same life (replace, disconnect, retire). Nothing downstream changes: checkouts, the portal, renewals, publication, tax, imports and webhooks use the configuration without knowing how it was obtained.

What differs is the credential the configuration holds:

| | Pasted key | Stripe App |
| --- | --- | --- |
| Credential | the restricted key | an access token (1 hour) and a refresh token (1 year, rotated at each refresh) |
| Kept | encrypted with `ENCRYPTION_KEY` | both tokens encrypted with `ENCRYPTION_KEY`, with the token's expiry |
| Permissions | ticked by the developer, checked by Pilo | declared once in the app's manifest, accepted in one screen |
| Shown | account name and id, mode, webhook endpoint | the same, and « connected through the app » |

- **Refresh** happens before a call when the access token expires within a minute. The refresh token rotates, so two processes must never refresh the same configuration at once: the refresh takes a row lock on the configuration, re-reads it, and refreshes only if no one did meanwhile.
- **A refused refresh** (the user uninstalled the app, or the refresh token expired after a year without use) marks the configuration *needs reconnection*. Its calls fail as `PROVIDER_CREDENTIALS_REJECTED`, and the console asks to connect again. Payers keep their subscriptions at Stripe; Pilo resumes when the developer reconnects the **same** Stripe account, which updates the configuration in place instead of creating a new one (ADR-009: existing payers stay with the configuration they paid through).
- **Uninstalling the app** in Stripe sends `account.application.deauthorized`: the configuration is marked *needs reconnection* at once.

### 3. The flow

1. In the console, the owner clicks « Connect Stripe » (test or live).
2. `POST /v1/admin/billing/providers/stripe/app/connections` returns the install link with a `state`: a random value, stored with the application, the admin, the mode and an expiry of ten minutes, used once.
3. Stripe shows its sign-in or sign-up, then the permissions, then redirects to `STRIPE_APP_REDIRECT_URL` with `code` and `state`.
4. The redirect address is a console page. It sends both to `POST /v1/admin/billing/providers/stripe/app/connections/complete`, under the admin's session. Pilo checks that the `state` is unexpired, unused, and was issued to this admin for this application, then exchanges the code (Stripe requires it within five minutes).
5. Pilo then does what the pasted key does: reads the account and its mode, sets up event delivery (§ 4), saves the configuration, and publishes the catalog and the tax mode if the developer chose to.
6. The console shows the connected account.

On Pilo's cloud the console serves every application from one origin (`console.pilo.sh/<slug>`), so one redirect address serves all of them: the `state` says which application the code is for. The redirect page never puts the code in a log, an analytics call or a URL it builds.

### 4. Events

Two possibilities, and the check of § 6 decides between them:

- **A webhook endpoint per account, as today.** If the app may create webhook endpoints on the connected account with its token, Pilo creates one at `<public base URL>/v1/billing/webhooks/stripe/<key>` exactly as with a pasted key, and the event path does not change. This is preferred.
- **Otherwise, one endpoint on the publisher's account.** Stripe then sends the connected accounts' events to an endpoint of the app's publisher, with `event.account`. Pilo would gain one route for it, verified with that endpoint's secret (`STRIPE_APP_WEBHOOK_SECRET`), and route each event by `event.account` to the configuration connected for that account and mode, never across applications. An event for an account no configuration holds is acknowledged and dropped.

### 5. Permissions the app declares

What the adapter calls, as for the restricted key (ADR-016 § 2): Checkout Sessions, Customers, Subscriptions, Subscription Schedules, the Customer Portal, Products, Prices, Coupons and Promotion Codes, Invoices (read), Tax settings (read), Events (read), the account (read), and Webhook Endpoints if § 4 keeps the per-account endpoint.

Every change of these permissions is a new version of the app, reviewed by Stripe (about four business days), and asks each connected developer to accept it again. So the first list must be complete, and the adapter must not start calling an object the app has not declared: a test compares the objects the adapter uses with the manifest's permissions.

### 6. Before building: a check in test mode

Stripe's documentation does not answer three questions. A one-hour check with a test app, installed by an invited tester, answers them first; if one fails, this ADR is revised before any code:

1. Do `managed_payments[enabled]=true` and `automatic_tax` work on a Checkout Session created with the app's OAuth token?
2. Can the app's token create a webhook endpoint on the connected account (§ 4)?
3. Can a person with no Stripe account create one during the installation, and come back connected?

The check needs a Stripe account in Pilo's name, dedicated to the app (an account publishes one public app). Creating and activating it is the owner's step.

### 7. Steps

1. The check (§ 6), then this ADR accepted or revised.
2. The core: configuration (§ 1), the two routes and the exchange (§ 3), token storage and refresh (§ 2), event delivery (§ 4), `account.application.deauthorized`. A migration adds the configuration's credential kind, its encrypted tokens and their expiry, and the `state` table; the pasted-key configurations are unchanged.
3. The console: « Connect Stripe » beside « Paste a key » when the instance offers the app (`GET /v1/admin/console` says so), the redirect page, and the *needs reconnection* state.
4. Pilo's app: manifest, listing, privacy policy, support channel, test credentials, Stripe's review. Until it is published, the install link works for 25 invited testers.
5. Later, a separate decision: accounts created by Pilo for developers who have none (Stripe Connect), decided on 2026-12-12 as a second path.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| App connection in the core, on operated instances only, configured by the operator (chosen) | refresh where the calls are; no dependency of payments on the platform; one adapter, one configuration model | the core carries a path that only operated instances use |
| OAuth in the platform, tokens handed to the instance | the app's secret never in the instance's environment | every refresh crosses to the platform; payments depend on it; a new operator contract to secure |
| Connect OAuth for Standard accounts | Stripe's older, documented flow | deprecated by Stripe for this use; excluded by Managed Payments |
| Keep the pasted key only, with better guidance | nothing to build or review | still the fifteen permissions to tick by hand, which is what this ADR is for |

## Consequences

- On Pilo's cloud, connecting Stripe becomes one click and one consent; developers without a Stripe account create it during the same flow (if § 6.3 holds).
- The pasted key stays everywhere, and is the only path on a self-hosted instance.
- The cloud's environment holds one more secret, the publisher's key, which exchanges and refreshes tokens for every connected account: its leak would let an attacker mint tokens for them. It is kept like `OPERATOR_API_KEY`, never logged, and rolled in Stripe if exposed; whether the connected accounts' tokens survive a roll is part of the check (§ 6).
- Each permission change costs a Stripe review and a re-consent from every developer.
- `docs/API.md`, `docs/SECURITY.md` (the publisher's key, the `state`), `docs/DEPLOY.md` (the three variables) and the OpenAPI document change with step 2.
