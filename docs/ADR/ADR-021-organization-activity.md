# ADR-021 — Activity of an organization

## Status

Accepted with Issue #220. Kept apart from the security audit log (ADR-013 § 10), whose admin read is #187.

## Context

The console's customer page must show what happened to an organization, newest first: members who joined, left or changed role, subscriptions and purchases, credits granted, projects created or deleted.

No existing record answers that:

- The **security audit log** (ADR-013 § 10) records admin HTTP operations: who used which credential on which route. It misses what the customer's own backend, the members or the payment provider did. It is written on a best-effort basis by a pool of its own, and it is instance-level, not owned by an organization.
- The **webhook outbox** (ADR-018 § 3) only holds sales events and is purged after 30 days.
- The domain tables keep the current state, not its history: a removed member or a changed role leaves no row behind.

## Decision

### 1. An activity log owned by the organizations domain

- A table `organization_activity`, owned by the organizations domain: one row per thing that happened to one organization. Each row holds its type, its category, its time and its data.
- The entries are thin, like the outbound events (ADR-018 § 2): they hold ids and the few fields that describe the change, never personal data beyond ids, and never secrets. The console resolves names through the API.
- Row level security isolates it per organization; the admin reads it across tenants.
- Entries are only ever inserted, never changed. They are kept as long as the organization's row exists.

### 2. Written with the change

- An entry is written **in the same transaction** as the change it reports, by the domain that makes the change, through a port that a bridge implements with the organizations domain's recorder. The webhook outbox works the same way (ADR-018 § 3). A change that rolls back leaves no entry, and a committed change always has its entry.
- The sales events the catalog and billing already emit for the outbox are recorded as activity in the same pass. Members, projects and credits get their own events.
- Since Issue #388 the members' events (joined, role changed, removed) also go to the outbox, in that same transaction (ADR-018 § 2, as amended): the organizations domain writes its own activity and reaches the outbox through a port a bridge implements. An invitation sent stays activity only. The deletion of an organization goes to the outbox only: its activity is no longer read once it is deleted.

### 3. Everything is recorded, the reader chooses

- Every category is always recorded. If recording could be turned off, a category turned on later would have no history.
- The read is filtered: `GET /v1/admin/organizations/{id}/activity?categories=members,sales`, newest first, paged by cursor. The console decides what it shows.
- Categories:
  - `members`: joined, removed, role changed, invitation sent;
  - `sales`: subscription started, renewed, changed, past due, canceled, ended; purchase completed, refunded;
  - `credits`: credits granted;
  - `projects`: project created, deleted.
- Credit consumption is not recorded: it is usage volume, which the usage domain already reports.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| An activity log written with the change (chosen) | full history, removals included; nothing lost on commit | every producing domain writes through a port |
| Rebuild the feed from the domain tables | no new writes | blind to what no longer exists (removed members, changed roles) |
| Extend the security audit log to business events (one source with #187) | one table | mixes a security record, written best-effort on its own pool, with business history; instance-level, not tenant-owned |
| Keep the webhook outbox longer and read it | events already written | sales only; delivery concerns and a 30-day purge |

## Consequences

- One migration per new table or policy. The organizations domain gains a recorder that other domains reach through bridges.
- API.md and the OpenAPI document the route and the activity types. SECURITY.md lists the table among the cross-tenant reads.
- #187 stays a read of the security audit log: the two answer different questions (who used which credential, and what happened to a customer).
