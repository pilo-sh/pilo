# ADR-022 — Pilo cloud: a private platform beside the open core

## Status

Accepted with Issue #375. Amends ADR-015 § 3 (the hosted offer's shape) and § 4 (admin access), and keeps its § 1 for self-hosting. Replaces the cloud functions of #325 with an operator API (§ 5).

**Note (2026-12-09, #387):** § 8 is added: an operated instance has nothing instance-level. It withdraws the last point of § 3 (the operator's password sign-in in cloud mode).

**Note (2026-12-11, #442):** § 9 is added: the operator API gains groups of applications, so that a role is given once for every application of a team. It extends § 5; the workspace itself stays in the platform (§ 1, § 6).

## Context

ADR-015 left the hosted offer to "a separate layer outside this repository". Its first version (v0.2.9, December 2026) was built in three pieces:

- **The instance serves several applications** (`application_id`, #324), one when self-hosted.
- **The operator's functions** (`cloud.*`, #325) create applications, make a person an admin of one, and open a console session for them.
- **The site** (pilo.sh) held the developers' sign-up and sign-in pages. Its server side kept their accounts in the instance's default application, called the functions, and sent the developer to the console with a one-time token.

It showed its limits on the first day in production:

- **Two sign-in pages.** A developer signed in on the site, an operator in the console, and the console had to send its visitors to the site and back.
- **Two identities for one person.** A developer was an account for the site and an admin for the instance. An admin's email is unique across the instance, so a developer whose email an operator admin already held could create no application, and the site reported a taken slug.
- **No place for the offer itself.** Plans, quotas, teams and the developers' invoices belonged neither to the site nor to the instance.

The question raised was whether to fork Pilo into a cloud edition. Projects that sell a hosted version of an open core were looked at (see Options): none keeps a diverging copy, and those that had two code bases merged them back.

## Decision

### 1. One core, open; one platform, private

- **This repository is the core.** It holds everything an application needs, self-hosted or hosted: the domains, the API, the worker, the migrations and the console. It is the part meant to be opened.
- **The platform is a private repository** (`pilo-cloud`, today `pilo-sh/www`). It holds what exists only because Pilo sells hosting: the developers, their workspaces, which application belongs to whom, plans and quotas, and the site.
- **The platform never copies the core.** It runs a released image, at a version it chooses, and talks to it through contracts this repository documents (§ 3, § 5). A release of the core reaches the cloud only when the platform moves to it.
- **Nothing specific to Pilo's offer enters the core** (rule 13 of the agent instructions): no plan, price, quota or workspace.

### 2. Several applications per instance stays in the core

`application_id` is kept. One instance serves one application when self-hosted, where it never shows, and many in the cloud, on one database. Removing it would force either one instance per hosted application or a schema of the cloud's own, which is the diverging copy § 1 refuses.

### 3. The console has a cloud mode

The console stays one application, in the image. A setting read at run time (`CONSOLE_PLATFORM_URL`), never a build flag, turns its cloud mode on.

| | Without the setting (self-hosted) | With it (cloud) |
| --- | --- | --- |
| Sign-in | the admin's email and password | the developer's platform account: sign-up, sign-in, email code |
| After sign-in | the application | the developer's applications, and "new application" |
| An application's screens | unchanged | the same screens |
| Who answers | the instance's admin API | the admin API for an application's screens; the platform for everything else |

- **The cloud screens live here, their logic does not.** Sign-up, sign-in, the application list and its creation are screens of the console that call the platform's HTTP API. Without a platform they are never shown, and do nothing.
- **The platform's API is a contract of the console**, documented in this repository (`docs/CONSOLE_PLATFORM.md`): any operator may implement it for a cloud of their own.
- **The site keeps no sign-in page.** It is a showcase whose links lead to the console. `CONSOLE_SIGN_IN_URL` (#327) is withdrawn once the cloud mode replaces it.
- **The operator keeps a way in.** `/sign-in/operator` keeps the email and password form in cloud mode, for the instance's own admins. *Withdrawn by § 8 (#387): an operated instance has no admin with a password, and no such page.*

### 4. A developer is the platform's, and a principal for the instance

- **The platform owns the developer's identity**: email, password, verification, and later single sign-on. The instance never holds a credential of theirs.
- **The instance keeps a principal for them**: an admin row the operator API creates (`external_id`, no password), with their memberships per application. It exists for roles and for the audit log; its email and name are a display copy.
- **A principal's email is not an identity.** It is no longer unique against the instance's own admins: uniqueness holds among admins who sign in with a password, and `external_id` identifies the others. A developer and an operator admin may carry the same email and stay two principals; linking them is never automatic, since an email alone must not open the operator's account.
- **Signing in:** the platform authenticates the developer, asks the instance for a one-time token through the operator API (§ 5), and the console exchanges it for a session (`POST /v1/admin/session/exchange`).

### 5. An operator API replaces the SQL functions

The first version let the platform reach the instance's database, as a role limited to the `cloud.*` functions (#325). That made the platform a database client of the core: a role and its privileges to manage at the host, a network path to the database, and SQL error codes as the only contract. Nothing is hosted yet, so it is replaced now, not kept beside its successor.

- **`/v1/operator/…`, an HTTP API of the instance**: create an application, delete one with everything it owns (#384), list those of a principal, give a principal a role in one, change or remove it, change a principal's display copy or remove them from every application at once (#411), open a one-time console session for a principal. It does what the functions did, with the same rules (an application keeps an owner; the console's own words are refused as slugs) and the same audit entries.
- **One credential, from the environment**: `OPERATOR_API_KEY`, compared in constant time. Without it the routes do not exist: a self-hosted instance exposes no operator surface.
- **Its own audience.** An operator key opens nothing of the admin or runtime APIs, and no admin session or runtime key opens the operator API (ADR-013).
- **Withdrawn in the same release:** the `cloud` schema and its functions, and the operator's database role. The platform holds no database credential of the instance.

### 6. Pilo's own business runs on Pilo

Developers, workspaces, plans, subscriptions and invoices are what Pilo provides to any SaaS. The platform uses a Pilo application for them, through the runtime API with a scoped key, like any customer's backend, and writes none of it again.

- **Today** this is the default application of the shared instance.
- **The target** is an instance of its own, so that a hosted application in trouble cannot take Pilo's accounts and billing with it. Moving is the platform's concern: the core needs nothing for it.
- **Naming:** the platform calls a group of developers who own applications a *workspace*. *Organization* keeps meaning an application's customer (`docs/DOMAIN_RULES.md`).

### 7. Steps

No application is hosted yet: the first version is replaced, not migrated. Each step is its own issue and pull request; the old path is removed with the step that replaces it.

1. A principal's email no longer collides with an admin's (§ 4).
2. The operator API; the `cloud` schema and its functions are dropped (§ 5).
3. The console's cloud mode: the setting, the platform contract, the sign-up, sign-in and application screens. `CONSOLE_SIGN_IN_URL` and its redirections (#327) are removed (§ 3).
4. The platform's API in `pilo-cloud`, replacing the site's server side: the site loses its sign-in pages and its gateway, and the operator's database role is deleted at the host.
5. With the offer: workspaces, plans and quotas in the platform; the instance of Pilo's own (§ 6).

### 8. An operated instance has nothing instance-level

Added with Issue #387, after the first day of the cloud mode: the console of an operated instance still showed the health of its API and database, a first run to "prepare your instance", and a password sign-in for admins that cannot exist there.

- **Two modes, one fact.** An instance is *operated* when it is configured with an operator key, *self-hosted* otherwise. An operated instance's console is in cloud mode: `OPERATOR_API_KEY` and `CONSOLE_PLATFORM_URL` are set together or not at all, and the API refuses to start with one alone.
- **On an operated instance a developer manages an application, never the instance.** What is about the instance as a whole is *instance-level*; everything else is about one application and stays, within the person's role there.
- **Instance-level is:**
  - the first run (`GET` and `POST /v1/admin/setup`), and the setup token an API replica issues at start;
  - signing in with a password and changing it (`POST /v1/admin/session`, `PUT /v1/admin/session/password`): the platform holds the developers' credentials (§ 4);
  - adding an admin with a password, changing an admin's role and removing one from the console (`POST`, `PATCH` and `DELETE /v1/admin/admins`): the platform decides who administers an application, through the operator API (§ 5). The list (`GET /v1/admin/admins`) stays: it says who has access to the application, and with which role;
  - what only whoever runs the instance may decide: letting webhooks reach private addresses (`PUT /v1/admin/webhooks/settings`), which on a shared instance would open the operator's network to a developer;
  - the health of the API and of the database, which the console shows to a self-hosted admin.
- **Not there, not only hidden.** On an operated instance an instance-level route does not exist: `404 NOT_ON_OPERATED_INSTANCE`, whatever is presented (no credential, a developer's session, the admin secret, the operator key, an API key). It is the operator API's rule (§ 5) the other way round: that one does not exist without the key, these do not exist with it. `404` and not `403`: no credential would open them.
- **One rule, in one place on each side:**
  - the API reads the mode once, with its configuration (`instanceMode`); a route says it is instance-level beside its audience (`@InstanceLevel()`), and the instance guard refuses it before reading anything of the request. The route declarations test lists these routes;
  - the console reads the mode once, from `GET /v1/admin/console` (`apps/console/src/mode`); its router, its menus, its abilities and its words ask the mode, and nothing else reads the platform's address or guesses from who is signed in. In cloud mode an instance-level page is no route (the not-found page), no menu names it, and the messages that named the instance name the application.
- **A person has no role of their own.** A role belongs to a membership of an application. The session's answers (`POST /v1/admin/session`, `/setup`, `/session/exchange`, `GET /v1/admin/session`) therefore carry who is signed in and no role; `GET /v1/admin/me` gives the role in each application. The `admins.role` column stays for the previous release, as the default application's role.
- **No setting of an application reaches the operator's network** (#393). On an operated instance every destination an application sets (webhook endpoints, the SMTP server, OAuth providers and what their discovery documents name) must be a public address, when it is saved and when the connection is made; the worker is told the mode with `INSTANCE_MODE` (`docs/SECURITY.md` → Outbound connections).
- **The worker cannot disagree with the API about the mode** (#401). The API, which holds the operator key or does not, records the mode with the instance (`instance_mode`) at each start; the worker runs only when its own configuration says the same, and stops when that changes. A forgotten `INSTANCE_MODE` stops the worker instead of giving it the self-hosted policy (`docs/DEPLOY.md` → Environment contract).
- **Self-hosting is unchanged**, but for `/sign-in/operator`, an address added for the cloud mode (#383) that no longer names a page in either mode.

### 9. Groups of applications

Added with Issue #442. On Pilo's cloud a developer's applications belong to a *workspace* (§ 6): one invitation gives access to every application of the workspace, present and future, and removing a member is one operation. With § 5 alone the platform had to copy each member's role into each application, one call per application: a removal that failed half-way left an access open, and an application created later had to be shared with everyone again.

- **What enters the core is a neutral group, not the workspace.** A group is the operator's opaque id for it (`externalId`, the format of a person's) and a display copy of a name, nothing else. Its members, their invitations, its plans, its quotas, its own name and slug, and whatever a group stands for (a workspace, a team, a company) stay in the platform (§ 1, rule 13). The core knows only what it must enforce: who holds which of the existing roles (`owner`, `admin`, `read-only`) in which applications. A platform that has no workspace never creates a group; an operator of another cloud may use groups for anything else.
- **An application belongs to at most one group.** The operator sets it at creation (`POST /v1/operator/applications` with `group` instead of `owner`) or moves the application later (`PATCH /v1/operator/applications/{applicationId}`). The instance's default application never belongs to a group.
- **One source of truth.** A principal's role in a group is their role in every application of the group, those it holds and those it will hold. For a grouped application the role is computed from the group at each request, by the same read that gives a direct application its role (`effectiveApplicationsOf`, `libs/domains/admins`): the admin guard, `GET /v1/admin/me`, the console's list of admins and the operator's listing all ask it. No row is copied into the application, so nothing can drift; a role left in a grouped application itself is never read. Giving, changing or removing a role in a grouped application itself is refused (`409 APPLICATION_GROUPED`): the operator acts on the group.
- **Nothing can be stale.** A role change in a group applies to the open sessions of the person at their next request, in every application of the group. Removing a person from a group is one transaction: their role there, every console session and every unspent one-time sign-in token of theirs end together, whatever else they still administer (they sign in again through the operator); a person left without any application or group is removed.
- **Moving an application** is one transaction under the lock of the admins' roles:
  - *into a group*, which must have an owner (`409 GROUP_HAS_NO_OWNER`): the roles held in the application itself are removed in the same transaction; whoever must keep access is given a role in the group first;
  - *from a group to another*: nothing is copied; the roles are the new group's from the next request;
  - *out of any group*: the owners of the group it leaves become owners of the application itself, in the same transaction, and nobody else keeps a role there, so the application keeps an owner and no old role comes back.
- **"An application keeps an owner" becomes "a group that holds an application keeps an owner".** Its last owner is neither demoted nor removed, from the group or as a whole (`409 GROUP_SOLE_OWNER`, `409 PRINCIPAL_SOLE_OWNER`), and an application enters only a group that has an owner. Every change of a role, a group or a grouping takes the advisory lock the console's and the operator's role changes already take (`ADMIN_ROSTER_LOCK`): two owners demoting each other at once are serialized, and one of them is refused. A group is deleted only once it holds no application (`409 GROUP_NOT_EMPTY`): deleting a group never deletes an application nor leaves one without its roles.
- **No change of access behind the operator's back.** On an operated instance the console's admin management does not exist (§ 8); where it exists, a grouped application refuses it too (`409 APPLICATION_GROUPED`).
- **The console needs nothing new.** `GET /v1/admin/me` keeps answering each application with the role that applies there; for a grouped application it is the group's.
- **Self-hosting is unchanged.** Without the operator key the routes do not exist, and an instance without a group answers as before.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| The core open, a private platform behind a console with a cloud mode (chosen) | one code base for an application's screens and API; what is sold stays private; Supabase's shape (`IS_PLATFORM` in its open dashboard, a private platform API) | the cloud screens are readable by anyone; a contract to keep between the console and the platform |
| A cloud edition forked from the core | freedom to change anything | every fix and feature done twice; GitLab (CE and EE repositories) and PostHog (`posthog-cloud`) both gave it up for one code base |
| A private repository importing the core as packages, with a console of its own (Sentry's `getsentry`) | the cloud's screens stay private | the console and the API must first be cut into importable packages and versioned; two consoles to keep alike |
| Everything in this repository under a commercial `ee/` directory | simplest: one repository, one pipeline | the platform's logic is public, protected by a licence only |
| Keep v0.2.9's shape and link identities by email | no new work | the email of a developer would open an operator's account; two sign-in pages remain |
| Keep the `cloud.*` SQL functions under the new console (#325) | already written and deployed; no HTTP surface | the platform stays a database client: a role to grant at the host, a path to the database, SQL states as a contract |
| Groups: the workspace (members, invitations, plans) in the core (#442) | one call for everything | the offer enters the core (§ 1, rule 13); a self-hosted instance carries concepts it never uses |
| Groups: the platform copies each member's role into each application (#442) | no change to the core | a removal is one call per application and can fail half-way with an access left open; an application created later must be shared again; copies drift |
| Groups: a neutral group whose roles are read at each request (chosen, § 9) | one operation per member; future applications covered; one source of truth | a second place a role can come from, said once in one read |

## Consequences

- **The console gains screens it cannot serve alone.** They are tested against a stub of the platform contract.
- **The console calls another origin in cloud mode.** The platform must allow the console's origin, with credentials, and nothing else; the contract says so.
- **The instance's admins and the platform's principals share a table and differ by `external_id`.** Every rule on admins states which of the two it means, starting with uniqueness of email and the first-run check, which already ignores principals. Since § 8 an instance has only one of the two kinds signing in: admins with a password when self-hosted, principals when operated.
- **The site's server side written for v0.2.9 becomes the platform's first version**, called by the console instead of the site's pages, and calling the operator API instead of the database.
- **Every instance gains a route prefix that answers only with a key.** The negative security suite covers it: absent without the key, closed to every other credential.
- **Opening the core is unblocked**: nothing of Pilo's offer is in it. The licence remains to be chosen (ADR-015 § 7).
