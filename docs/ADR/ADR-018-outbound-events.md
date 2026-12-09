# ADR-018 — Outbound events to endpoints the admin registers

## Status

Accepted with Issue #186; § 2 amended with Issue #388 (member and organization events). Amends ARCHITECTURE.md principle 6 and CLAUDE.md core rule 15 (« Platform never calls the customer's other systems »).

## Context

The SaaS's backend learns what happened in Platform by reading the API: a subscription started, a renewal failed, a purchase was refunded. It must poll, or call Platform after each of its own actions, and it misses what happens without it: a renewal, a payment failure, the end of a grace period, a refund made from the console.

Platform's rule so far was never to call the customer's systems. The rule kept Platform from depending on them, from holding their credentials and from reaching into their data. Competitors aimed at the same developers (RevenueCat, Polar) send signed webhooks instead, and their users expect them.

## Decision

### 1. The rule becomes: Platform notifies, it never integrates

Platform may send **events** to HTTPS endpoints an admin registers. It never reads from the customer's systems, never writes into them through their own APIs, holds none of their credentials and never waits on them: an endpoint that fails changes nothing in Platform. Principle 6 and rule 15 are reworded accordingly.

### 2. Thin, signed events

- An event names what happened and the ids it concerns, with the few fields needed to route it (organization, offer, status, amounts frozen at the time). The consumer reads the current state from the API when it needs more. Events never carry personal data beyond ids, and never secrets.
- **v1 events:**
  - `subscription.started`, `subscription.renewed`, `subscription.past_due`;
  - `subscription.canceled`: the cancellation was asked, and the subscription may run until its period ends;
  - `subscription.ended`: it actually ended (churn, #181);
  - `subscription.changed`;
  - `purchase.completed`, `purchase.refunded`;
  - `checkout.expired`.
  Credits running low waits for a threshold to be defined in usage.
- **Amended with Issue #388 — members and organizations.** The v1 list only covered sales. An application's backend must also learn, without polling, that someone left an organization, to revoke at once what it gave them. Four types are added, produced by the organizations domain where it already writes the organization's activity (ADR-021 § 2), in the same transaction, through the same outbox (§ 3):
  - `member.joined`, `member.role_changed`, `member.removed`;
  - `organization.deleted`: the deletion is logical and the organization's memberships are kept, so no `member.removed` follows it. The event is written with the deletion, once.
  Their payloads follow the rule above: the ids of the organization, the membership and its account, the role's id (and the previous one for a change), the account whose action made the change when a member's did, never an email address or a name. The rule on subscriptions below applies to them: an existing endpoint receives none of them until an admin ticks them.
- **Signature: Standard Webhooks** (`webhook-id`, `webhook-timestamp`, `webhook-signature`, HMAC-SHA256), so that existing libraries verify it. Each endpoint has its own signing secret, shown once at creation and at rotation, and kept encrypted with `ENCRYPTION_KEY`, since signing needs it.
- An endpoint subscribes to a list of event types. There is no wildcard: a type added later is not subscribed until the admin ticks it.
- Delivery is **at least once and unordered**. `webhook-id` is the event's id: consumers deduplicate on it and rely on the API, not on order, for the current state.

### 3. Written with the change, delivered by the worker

- **Transactional outbox:** an event is written in the same transaction as the change it reports. A change that rolls back emits nothing, and a committed change cannot lose its event.
- The worker fans each event out to the endpoints subscribed to its type, one delivery job each (pg-boss). Each attempt has a 10-second timeout. Retries back off over about three days; any 2xx answer is a success.
- **Delivery log:** for each attempt, its time, HTTP status or error class, and duration. Response bodies are not kept. Events and attempts are kept 30 days.
- An endpoint whose deliveries fail continuously for 5 days is **disabled**, and the console says so; the admin re-enables it. The admin may resend one event, or every failed event of a period.

### 4. Endpoints cannot reach inside the instance

- An endpoint URL must be HTTPS. Its address is resolved at each delivery, and private, loopback, link-local and metadata addresses are refused, so that an admin cannot make Platform call its own network (SSRF). Redirects are not followed.
- A self-hosted developer testing on `localhost` turns on an instance setting that allows private addresses. It is off by default, and the console shows it.
- Endpoints, secrets and event types are managed through the admin API, and every change goes to the security audit log.

### 5. Chat notifications later

Slack or Discord expect their own payload. They may later be an endpoint **format** that renders the same events as messages. That is not in v1.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| Signed webhooks with an outbox (chosen) | real-time; standard for this audience; no event lost on commit | an outbound HTTP path to guard (SSRF, retries, disabling) |
| Keep the rule, polling only | nothing to build | the SaaS misses renewals, failures and refunds it did not cause, or polls everything |
| An event feed the backend reads (`GET /v1/events`) | no outbound call | still polling; the developer runs a loop and keeps a cursor |
| Send without an outbox, after the transaction | simpler | an event lost on a crash between commit and send |

## Consequences

- A new domain, `events` (outbox, endpoints, deliveries), with its migrations and worker jobs. Billing, and later usage, write events through a port, in their own transactions.
- ARCHITECTURE.md principle 6 and CLAUDE.md rule 15 are reworded. SECURITY.md documents the signature, the secret's custody, the SSRF guard and the private-address setting. API.md lists the event types and their payloads.
- The console gains a Webhooks (outbound) screen: endpoints, event types, delivery log, resend (designs to come).
- A paginated feed (`GET /v1/events`) may come later on the same outbox, for consumers that cannot receive HTTP.
