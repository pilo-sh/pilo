# Pilo — Security

## Security model

Pilo handles:

- authentication context;
- organizations;
- memberships;
- permissions;
- billing;
- project ownership;
- multi-tenant data.

Security rules are part of correctness, not optional hardening.

## Authentication

Better Auth owns authentication mechanisms.

Pilo must not reimplement password/session/OAuth logic inside business domains.

How it runs (domain `identity`):

- Better Auth is embedded and called server side only: its HTTP handler is never mounted and no cookie is set. It stays behind the `Authenticator` port; its models and errors never leave the identity infrastructure.
- `AUTH_SECRET` (injected at deployment) signs its data; passwords are hashed by Better Auth (scrypt); verification codes are stored hashed and expire after 10 minutes.
- Sessions are opaque bearer tokens, returned once to the caller, which sends them back in `X-Session-Token`. How long they last is an identity setting of the application (ADR-028 § 5): a session ends after `idleDays` unused (30 by default) and, if set, `maxDays` after it opened, used or not. Pilo checks both wherever it resolves a token, with the current settings, so lowering one ends the open sessions already past it at their next request; use extends a session once per `extendAfterHours` (24 by default). Each session records when and how the person proved who they are (`methods`, RFC 8176) and when a second factor was proven for it (`twoFactorAt`), written by the gate where every session is born; a session opened before that record existed has no method and never counts as two-factor. Better Auth stores session tokens as issued: database access must stay restricted (see Database below).
- A person sees and ends their own sessions (`/v1/me/sessions`, ADR-028 § 4); the account is always the session's, and another person's session answers like an unknown one. A listed session shows only the network of the address it was opened from (/24, /48) and the browser and system of its user agent, never its token nor the address. Sessions end through Pilo only, which deletes them and writes `session.revoked` in one transaction: the application hears of every session that ended. Changing a credential ends the person's other sessions (a new password, address, two-factor state, recovery codes, passkey or sign-in method), a password reset ends them all, and an admin turning two-factor off ends them all since a factor is gone.
- An organization invitation is accepted with the token of its emailed link, or by its id (`POST /v1/invitations/{id}/accept`, #390). An id is no secret (the organization's members read it), so accepting by id requires the session of an account whose **verified** email address is the invitation's; `403 EMAIL_NOT_VERIFIED` otherwise, decided before the invitation is read. An invitation sent to another address answers `404 INVITATION_NOT_FOUND` exactly like an unknown id, to the inviter too: the route never says whether an invitation exists. Row level security gives the lookup the invitations of that email address only.
- Attempt limits are Pilo's and shared by every replica (PostgreSQL): 5 wrong passwords lock an address for 60 seconds, 3 wrong codes for 15 minutes. Unknown addresses are counted the same way, so sign-in never reveals whether an account exists. The « email first » check does reveal it, by product choice, and is rate limited per IP. Every rate-limited route of sign-in and of the account requires the visitor's address (`X-Client-IP`, `400 CLIENT_IP_REQUIRED` without it) and is also counted per address: asking for another sign-up or email-change code, and starting an OAuth sign-in, 30 times per 15 minutes (#395).
- One verification code per minute and per address; per-IP limits on every public authentication route.
- Abandoned sign-ups (email never verified) are replaced when the address signs up again.
- Admin suspension (#216): `POST /v1/admin/accounts/{id}/suspend` ends every session of the account and refuses every later sign-in (password, code, OAuth) with 403 `ACCOUNT_SUSPENDED`. A session created by such a sign-in is ended at once, and session resolution refuses a suspended account anyway. `DELETE /v1/admin/accounts/{id}/sessions` signs an account out everywhere without suspending it. `DELETE /v1/admin/accounts/{id}` deletes an account with its sessions and sign-in methods (its address can sign up again). The account's PERSONAL organization is deleted logically, the account leaves its other organizations, its pending access requests are cancelled and its project pins are removed (#408). The deletion is refused with 409 `ACCOUNT_OWNS_ORGANIZATIONS` while the account owns a TEAM organization, and with 409 `ACCOUNT_HAS_ACTIVE_SUBSCRIPTIONS` while one of its organizations has a running paid subscription.
- The person's own account (#404, `PUT /v1/me/password`, `/v1/me/email-change…`, `POST /v1/me/deletion`): the session names the account, never the request. Changing the password, asking for another email address and deleting the account each need the **current password**, checked by Better Auth. Wrong ones answer `403 INVALID_CURRENT_PASSWORD` and are counted per account across the three routes (5 → 60 seconds, `429 TOO_MANY_ATTEMPTS`), apart from sign-in's count, and per visitor address (`X-Client-IP`): a stolen session cannot guess the password at will, and cannot lock the person out of signing in. An account that signs in with a provider only has no password: `409 PASSWORD_NOT_SET`, until a password reset sets one (the reset link proves the address).
- Changing the password or the email address ends the account's **other** sessions; the session that made the change stays valid. Sessions are deleted by account and session id, never by a stored token (hashed at rest). The address is told: `password_changed` to the account's address, `email_changed` to the address it had before.
- The person's sign-in methods (#424, `/v1/me/sign-in-methods…`): the session names the account, never the request. Linking a provider adds a lasting way into the account and unlinking one removes it: an account with a password proves its **current password** for both, on the count of the other account routes (`400 CURRENT_PASSWORD_REQUIRED` without it, never counted as a wrong one), so a stolen session neither plants a provider nor strips one. An account that signs in with providers only has nothing to prove beyond its session, as for everything else it does; both routes are counted per visitor address.
  - A link's state is Better Auth's OAuth state (database, 10 minutes, single use, PKCE verifier inside) carrying the **account** and the **session** that started it. Completing requires that session: a state presented by another session or another account, or to the sign-in callback, answers `OAUTH_STATE_INVALID` and is left untouched, so only its owner spends it; a sign-in's state presented to the link completion is refused the same way. This is what stops a link planted in someone else's browser (login CSRF): the victim's session is not the one that started the attacker's state. The rule is enforced twice: when the state is read, before the provider is called, and again by Pilo's gate that Better Auth calls with the state it consumed (`validateUserInfo`), before anything is written, so the sign-in callback can never link and the link completion can never sign in or create an account.
  - A provider identity signs one account in. One that another account holds is refused (`409 PROVIDER_IDENTITY_IN_USE`, never saying which account), never moved; two accounts linking the same identity at once each look again after writing, and the one that finds the other gives its link up. The provider must report the identity's address as verified (`422 OAUTH_EMAIL_REQUIRED` otherwise), as a sign-in requires. That address may differ from the account's: it is kept beside the identity (`auth_accounts.provider_email`) and shown to the person, and gives no right: the account's `email` never changes, no account is merged, no session is opened.
  - Unlinking is refused while the provider is the account's only way to sign in (`409 LAST_SIGN_IN_METHOD`); the account's row is locked while its methods are counted and removed, so two removals at once leave one. It ends the account's other sessions (one of them may have been opened through that provider) and keeps the one used. The address is told of both changes: `sign_in_method_linked`, `sign_in_method_unlinked`.
- Email change: the 6-digit code is Better Auth's (email OTP, `change-email`), sent to the **new** address only, stored hashed, valid 10 minutes, single use, three attempts, then `CODE_EXPIRED`; 3 wrong codes lock the account's verification for 15 minutes; one code per minute and per account. The pending address (`auth_users.pending_email`) gives no right: sign-in, invitations and every lookup by address use the verified `email` until the code is verified. The new address must be free when asking and when verifying, as for a sign-up (a verified account refuses it, an abandoned sign-up is replaced); the refusal is only given to someone who proved the account's password, and « email first » already says as much. A unique constraint settles two changes to one address at once.
- Self-deletion is the admin's deletion (`DeleteAccount`), with the same refusals (`details.organizations` lists what blocks) and the person as actor of `member.removed`; nothing is cascaded beyond what the admin's deletion does.
- Password reset: the request answers the same way for any address and only verified accounts receive a link (at most one per minute). Links point to the customer's front (instance template), are valid 1 hour and single-use; their tokens are stored hashed and travel in request bodies, never in API URLs (so they stay out of access logs). Setting the new password revokes every session of the account and clears its sign-in lockout. Completing a reset, changing the password and changing the email address spend **every** link sent to the account before (#497): a link read in an old mailbox resets nothing after the person recovered the account.
- OAuth: built-in providers (Google, GitHub, Microsoft, Apple, GitLab, LinkedIn, Discord, Slack) and any number of OpenID Connect providers declared by the admin (Okta, Entra ID, Keycloak, Auth0…). Each instance registers its own OAuth clients through the admin API; client secrets and the Apple private key are encrypted at rest (`ENCRYPTION_KEY`) and never returned. Apple client secrets are short-lived JWTs signed by Pilo (ES256, 7 days, renewed daily). OIDC `id_token`s are verified against the provider's JWKS when its discovery document publishes one. The flow uses PKCE; its state (with the verifier) lives in the database, valid 10 minutes and single-use. Pilo has no browser cookie: the caller must bind the returned `state` to the browser (its own cookie) and check it on its callback page before handing the code to Pilo (CSRF protection). A provider is linked to the account that already holds its address only when both sides verified that address: the provider reports it verified (no provider is trusted without it) and the account confirmed it with its own code, so an address pre-registered by someone else never captures a later sign-in. Otherwise the sign-in is refused (`EMAIL_ALREADY_USED`). A provider that does not vouch for an address may still create an account with it, but that address proves nothing there (#497): it gets the instance's sign-up access even when it was invited to sign up, finds no invitation by address, and accepts none by id (`EMAIL_NOT_VERIFIED`). Each link emails the account (`sign_in_method_linked`), and each password reset sends a `password_changed` notice, so the owner learns of a change they did not make. Provider tokens are not used by Pilo and are stored encrypted by Better Auth.

## Authorization

Pilo owns business authorization.

Never trust a client-provided `organizationId`, `userId`, `role`, or ownership relation without authorization checks.

Use a validated business actor context.

Example:

```ts
type ActorContext = {
  userId: string
  organizationId: string
  membershipId: string
  role: string
}
```

### Roles and permissions

Roles are instance data managed through the admin API: a name, a scope (`organization` or `project`) and permissions. Pilo enforces its own permissions (`GET /v1/admin/permissions`); custom permissions `prefix:name` are stored and returned (`permissions` of an organization) for the customer's backend to enforce.

- The built-in `owner` role always holds every permission and cannot be changed; built-in roles cannot be deleted, nor roles still assigned.
- The admin's role list (`GET /v1/admin/roles`) gives each role's `memberCount`: organization members for an organization role, project members for a project role, counted across the instance (#219). An organization's own role list never shows it.
- Only owners give, change or remove the owner role; an organization always keeps one owner.
- A person who is not a member gets `ORGANIZATION_NOT_FOUND`: an organization's existence is not disclosed.
- A person on the waitlist gets `ACCESS_PENDING` on every organization route, except to answer an invitation sent to them (accepting gives access when the instance enables `invitationsGrantAccess`).

### Invitations and access requests

- Invitation links carry a random 256-bit token; only its SHA-256 hash is stored. Tokens travel in request bodies, never in URLs of the API. A link is valid 7 days; reissuing an invitation invalidates the previous link.
- Only the account whose email address matches the invitation can accept or decline it (`INVITATION_EMAIL_MISMATCH`).
- Inviting needs `members.invite`; only owners invite as owner or give the owner role when accepting an access request.
- Access requests are limited to one pending request per person and organization, and rate limited per account; invitations are rate limited per organization.
- Projects follow the same rules: project invitations (`project.share`, the only way to add a guest from outside the organization) and project access requests (reviewed by people holding `project.share`), with their own instance links and `invitationsGrantAccess` setting.

### Two-factor authentication

A person may add a second step to their sign-ins (#432): a time-based code of an authenticator application, or a recovery code. Routes and codes: docs/API.md → Authentication.

**Pilo's own code, not Better Auth's plugin.** Better Auth still owns passwords, sessions and OAuth (ADR-003). Its two-factor plugin was set aside because it does not fit how Pilo runs it: it carries the pending sign-in in a signed browser cookie, and Pilo sets none (the caller is a backend with an API key); it only intercepts the password sign-in, not the provider callback nor the emailed-code sign-in; it encrypts the secret with `AUTH_SECRET` where Pilo's runtime secrets use `ENCRYPTION_KEY`; it keeps backup codes readable (plain or reversibly encrypted), never hashed; it has its own attempt counters and rate limit beside Pilo's; and it remembers no accepted time step, so a code can be replayed inside its window. The algorithm is small and standard: RFC 6238 over RFC 4226 with `node:crypto` only (`libs/domains/identity/src/infrastructure/totp.ts`), checked against the RFC's test vectors. No dependency was added.

**One gate where sessions are born.** Better Auth calls Pilo before it writes any session (`databaseHooks.session.create.before`). For an account with two-factor on, the hook refuses the session unless the call is the completion of a second step (`Authenticator.openSession`). A password sign-in, a provider callback, an emailed code and the sign-in that ends a password reset therefore open **no** session for such an account, not even one deleted afterwards: the use case is told the account needs its second step and answers `403 TWO_FACTOR_REQUIRED`. A sign-in path added later meets the same gate, and fails closed if it does not handle it.

**What is stored** (`auth_two_factors`, `auth_two_factor_challenges`; both carry `application_id` under forced row level security, like their sibling tables, and go with their account and with their application):

- the TOTP secret (160 random bits), encrypted with `ENCRYPTION_KEY` through `SecretCipher` (AES-256-GCM). It is returned once, by `setup`, with its `otpauth://` URL; Pilo draws no QR code and sends the secret nowhere;
- the recovery codes (ten, 50 random bits each) as `HMAC-SHA-256` keyed with `AUTH_SECRET` over the account and the code. A fast hash is enough for random codes of that size, and the key means a copy of the database alone cannot test a guess; rotating `AUTH_SECRET` invalidates them (the person regenerates them, or an admin turns two-factor off). They are returned once, compared in constant time, and removed by the statement that spends them;
- the last accepted time step, so that a code is accepted once;
- pending tokens (256 random bits) as SHA-256 digests, like session tokens, with the account, how the first step was passed and a failure count; a row lives 5 minutes.

Secrets, codes, recovery codes and pending tokens are never logged and never appear in an error message. A pending token leaves Pilo once, in the `details` of the `TWO_FACTOR_REQUIRED` answer.

**Limits on every code check.** The second step, `enable` and `disable` share one count per account: 5 wrong codes or recovery codes lock it for 15 minutes. A pending token takes 5 wrong codes and is spent by the fifth, by the account's lock and by its use. Each route is also counted per visitor address (30 per 15 minutes). Both counts are taken **before** the code is checked, each by one statement of the database (`AttemptCounterRepository.reserve`, `TwoFactorChallengeRepository.spendTry`): requests sent together are each counted, the fifth locks, and the others are refused unchecked, so a burst buys no extra guess. Three time steps are accepted at once, so one guess is right with probability 3 × 10⁻⁶: whoever knows the password gets 5 guesses per 15 minutes, 480 a day, that is about 0.14 % a day and 41 % over a year of uninterrupted guessing, during which every sign-in of the person answers `TOO_MANY_ATTEMPTS`, which they notice, and a password reset ends it (the attacker no longer passes the first step). A recovery code guess is right with probability 10 / 2⁵⁰.

**What a second step protects.** Opening a session: someone who has the password, or controls the provider account or the mailbox (password reset), does not get in without the code. Turning two-factor off needs the password and the second factor, so a stolen session cannot remove it, nor a stolen session with the password.

**Accounts without a password** (#32). An account that signs in with providers only has no password to prove. Turning two-factor on, regenerating the recovery codes and turning it off take, in its place, a session whose sign-in is less than 10 minutes old (`authenticatedAt`, any method), counted per visitor address like a current password: otherwise `403 REAUTHENTICATION_REQUIRED` and the person signs in again, through the provider and the second step if it is on. A session stolen later than that cannot turn two-factor on to lock the owner out, nor replace the recovery codes. Turning it off still needs the second factor. An account with a password always gives it: a recent sign-in never replaces an existing password.

**What it does not protect.**

- A session that is already open. Two-factor is asked when a session opens, not on each sensitive change: changing the password or the email address, linking or unlinking a provider and deleting the account need the session and the current password, as before. Someone holding both keeps that session, changes the password and the address, and regenerates the recovery codes (password only, or a recent sign-in for an account without one), which are a second factor. Turning two-factor on ends the other sessions for that reason.
- The application's admins: an admin with `admin.identity.write` turns a person's two-factor off (the lost-device path). It is audited and the person is emailed, and the admin still needs the person's password or provider to sign in as them.
- The window of a code: a code given to a phishing page is used by that page first. A code is accepted once, so the same code does not also serve the person.
- An upgrade in progress: a replica of a release older than this one knows no gate. Two-factor is fully enforced once every replica runs it.

## Multi-tenancy

Tenant boundary:

```text
organizationId
```

Every tenant-owned resource must be scoped to an organization.

Use PostgreSQL RLS as an additional isolation boundary. Tenant-owned tables enable and **force** row level security; their policies read two transaction-local settings, set by `withTenantContext` (`libs/shared/database`):

```sql
select set_config('app.organization_id', 'org_xxx', true), set_config('app.account_id', 'usr_xxx', true);
```

- `app.organization_id`: rows of that organization; set once the use case has authorized the action (the person's membership, or an explicit flow such as an access request to an organization whose id the person was given).
- `app.account_id`: the account's own memberships and access requests, and the organizations it belongs to.
- `app.account_email`: invitations sent to the signed-in person's email address (and their organizations' names).
- `app.token_hash`: the one invitation whose link token the caller holds (and its organization's name).
- `app.project_id`: one project read by id, before the use case computes the person's rights on it (projects are then not found unless the person holds `project.view`).

Project members reference roles of the organizations domain through a foreign key declared in migration 0009 only: integrity across domains, without one domain's code reading the other's tables.
- Without a context, nothing is visible and nothing can be written.

### Applications

Above organizations, every application-owned row carries its application (`application_id`, #324). One instance serves one application when self-hosted, several in Pilo's cloud; each sees only its own rows:

- Every application-owned table has a policy `<table>_application`: `application_id = current_application_id()`, restrictive next to the table's other policies, so it narrows them and never widens them. The exceptions are read only and open the rows a caller presents, whatever their application, to learn which application the request acts for:
  - `api_keys_presented`: the API key whose secret a caller presents (`app.token_hash`);
  - `billing_provider_configurations_presented`: the payment configurations a provider's webhook names by key in its address (`app.billing_configuration_key`, #464). A key is unique within its application only. The configuration whose webhook secret verifies the provider's signature is the one meant, and the event is stored and processed for its application. A call no configuration of that key signs is refused (`400 WEBHOOK_SIGNATURE_INVALID`) and stored nowhere.
  - `organization_logos_presented`: the uploaded logo whose random public id an image address names (`app.organization_logo_id`, ADR-026). The public route answers on every host, sends the image with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` and `Cross-Origin-Resource-Policy: cross-origin`, and only PNG, JPEG and WebP, recognized by their bytes, are ever stored (never SVG).
  - `account_avatars_presented`: the uploaded photo whose random public id an image address names (`app.account_avatar_id`, ADR-027), served like a logo. A photo's metadata, a phone's GPS position included, is removed before it is stored, and the photo is deleted with its account.
- `current_application_id()` is the `app.application_id` setting, and **null when it is not set**: work outside any application reads nothing and writes nothing (a row's `application_id` defaults to it and is not null). It never falls back to the default application.
- The pool sets the setting on every connection it hands out, from the application of the current request or job (`runInApplication`, `libs/shared/database`), and empties it outside any: a connection never keeps its previous user's application.
- A runtime request acts for its API key's application; the console's routes for the default application until admins name one (#326); a job for the application it was enqueued for; a worker's periodic sweep for each application in turn (`forEachApplication`).
- Keys an application names (catalog keys, codes, collections, roles…) are unique within it, and references between its rows stay within it (composite foreign keys).

Applications other than the default one are created, and the people who administer them managed, only through the operator API (`/v1/operator/…`, ADR-022 § 5), which does not exist unless the instance is configured with an operator key (docs/DEPLOY.md → Operator API); every call is audited. The operator acts on the application each route names: its statements run in one transaction for that application (`app.application_id`), under the same policies as every other request, never around them.

Groups of applications (ADR-022 § 9, #442) are instance-level, like the applications and the admins: `application_groups`, `application_group_applications` and `application_group_memberships` carry no `application_id` and no row level security policy, and are reached only by the operator API and by the read that gives a person their role. For an application in a group, a person's role is their role in the group, read at each request; a role held in the application itself is not read. A person of one group reaches the applications of another group only with a role in that group: otherwise the application does not exist for them (`404`), exactly like an unknown one.

Deleting an application (`DELETE /v1/operator/applications/{applicationId}`, #384) follows the same rule: `purgeApplicationRows` (`libs/shared/database`) deletes the rows of every table carrying `application_id` as the instance's own database role, with no privileged role, no `SECURITY DEFINER` function and no policy changed. It reads each table's policies from the catalog: a table that shows the whole application (its application policy alone, or a policy an explicit cross-tenant operation opens) is emptied at once; a table that shows one organization, account or project at a time is emptied under each of those the application's rows name (`app.organization_id`, `app.account_id`, `app.project_id`), listed first until none is new; a table seen through another one only must be emptied by a cascading foreign key. A table of any other shape is refused before anything is deleted, and the foreign keys between the tables give the order. Every policy narrows to `app.application_id`, so it can reach no other application's row. A row those policies show to nobody is not reached: if it still references a deleted row the transaction fails whole (`409 APPLICATION_DELETION_BLOCKED`). A project pin is shown to its account only, and an account no other row names is not listed: pins are deleted with their project (`on delete cascade`, #408), as the rows of a table seen through another one are.

Superusers and roles with `BYPASSRLS` ignore every policy: the API's database user must have neither (docs/DEPLOY.md → Database). Integration tests check the policies with such a restricted role.

Never disable RLS to simplify repository implementation.

## Cross-tenant operations

Any operation crossing tenant boundaries must be explicit and privileged.

Such reads set `crossTenant` in the tenant context (`app.cross_tenant`); only tables whose policy allows it are reached (today: subscriptions, purchases and catalog allocations, for admin operations such as revision migrations; billing checkouts, for the worker to find the organization of a provider's session and for the admin's Sales list of checkouts; organizations and their memberships, for the admin's list of customers; billing subscriptions and their scheduled actions, for the past due subscriptions of the admin's Sales list; the billing revenue journal, billing subscriptions and checkouts, for the admin analytics; catalog subscriptions, purchases and products, and the billing revenue journal, for the commercial state of the admin's list of customers; organization memberships and project members, counted per role for the admin's role list; the activity of an organization, for the admin's customer detail, ADR-021; every table whose policy allows it, within one application, when the operator deletes that application, #384).

Future admin/support capabilities must use dedicated use cases and auditing.

## Secrets

Never store secrets in:

- Git;
- logs;
- Docker images;
- committed config files.

Never log:

- passwords;
- access tokens;
- refresh tokens;
- private keys;
- service credentials.

## Instance credentials

Each instance has two kinds of credentials (ADR-013, ADR-015), and a third only where an operator serves several applications from it (ADR-022):

- **console sessions** of the instance's **admins** protect the admin API (ADR-015 § 4, `libs/domains/admins`). On an operated instance (below) the people who sign in are the operator's, without a password, and the points marked *self-hosted only* do not exist:
  - admins are local accounts, separate from the application's users: email, password, role. Passwords are stored as a scrypt hash only (`N = 2^15`, `r = 8`, `p = 1`, the parameters kept with each hash), from 12 to 256 characters;
  - each role holds a fixed set of admin scopes: `owner` every admin scope and every runtime scope to delegate to a new API key; `admin` the same but managing admins (`admin.admins.manage`); `read-only` the read scopes only, and nothing to delegate. A role change applies to the admin's open sessions at their next request;
  - **managing admins** (`/v1/admin/admins`, owners only; *self-hosted only*, but for the list): adding one with an initial password given out of band, changing a role, removing one (their sessions end with them). The instance always keeps an owner: the last one is neither demoted nor removed, under an advisory lock whatever the concurrency. Changing one's own password (`PUT /v1/admin/session/password`) requires the current one, is limited per admin (10 per 15 minutes) and ends the admin's other sessions;
  - **first run** (*self-hosted only*): while no admin exists, each API replica issues a one-time setup token at start and writes it to its logs (warn level), as a link to the console's first-run page with the token after its `#`: browsers never send a fragment, and the console takes it out of the address bar once read. `POST /v1/admin/setup` with one of them creates the owner, under an advisory lock: the first success spends every token, and none is issued or accepted once an admin exists. Whoever reaches the console first cannot claim the instance without the logs;
  - **sign-in** (`POST /v1/admin/session`, *self-hosted only*): an unknown email and a wrong password give the same answer after the same work; attempts are limited per address (30 per 15 minutes, the TCP peer's) and per email (10 per 15 minutes). Sign-in and setup accept JSON only, which a cross-site form cannot send;
  - the **session** is a 256-bit random token in the `__Host-platform-console` cookie (`HttpOnly`, `Secure`, `SameSite=Strict`, path `/`, no domain), stored as its SHA-256 digest only. It ends after 12 hours without a request, after 7 days in any case, and at sign-out;
  - **CSRF:** every request with the cookie whose method is not `GET`, `HEAD` or `OPTIONS` sends the session's CSRF token in `x-csrf-token`: an HMAC of the session token, returned at sign-in and by `GET /v1/admin/session`, compared in constant time;
  - **a role belongs to a membership, not to a person** (#326, #387): the session's answers name who is signed in and no role. An admin request acts for the application it names (`x-pilo-application`, the default one otherwise), with the scopes of the person's role there; an application they do not administer does not exist for them (`404`). `GET /v1/admin/me` lists their applications with their role in each. For an application in a group (ADR-022 § 9) that role is the person's role in the group, read at each request like any other: a change applies at their next request, and taking them out of the group ends every session of theirs;
  - **an operated instance has nothing instance-level** (ADR-022 § 8, #387). With an operator key, the people who sign in manage an application, never the instance. The routes about the instance as a whole do not exist there, and answer `404 NOT_ON_OPERATED_INSTANCE` whatever is presented, before any credential is read: the first run (`GET`, `POST /v1/admin/setup`; no setup token is issued at start), the password (`POST /v1/admin/session`, `PUT /v1/admin/session/password`), managing admins (`POST /v1/admin/admins`, `PATCH`, `DELETE /v1/admin/admins/{id}`: the operator API decides who administers an application) and what whoever runs the instance decides (`PUT /v1/admin/webhooks/settings`). A route says so with `@InstanceLevel()` beside its audience, the instance guard enforces it, and the route declarations test lists these routes: a new one is a deliberate change. The console's cloud mode shows none of it either (`docs/CONSOLE_PLATFORM.md`);
  - with `CONSOLE_HOST` set, the console, its session routes and the admin API answer only on that host (`404` elsewhere);
  - the console's files are answered with `Content-Security-Policy: connect-src 'self'`: its page calls its own origin and no other. In **cloud mode** (`CONSOLE_PLATFORM_URL`, ADR-022 § 3) that directive also names the platform's origin, and only it. The developers' credentials then go from the console's forms to the platform and nowhere else: the instance never receives a developer's password. The platform answers a one-time token that the console exchanges at once for the instance's session (`POST /v1/admin/session/exchange`) and keeps in no storage, address or log. What the platform must enforce on its side (CORS for the console's origin only, JSON and `Origin` on every `POST`, its cookie's attributes) is part of the contract: `docs/CONSOLE_PLATFORM.md`;
- **no admin access token** (ADR-015 § 5, #562): the admin API accepts no JWT, whoever signed it. Earlier releases trusted delegated tokens of an issuer shipped with the release (ADR-013 §§ 2–6); that issuer never existed, and the trust was removed before the source was published. A bearer credential on the admin API is an admin API key or `ADMIN_SECRET`, nothing else;
- **admin API keys** (`pak_…`, ADR-024, #449) open the admin API for one application, for tools, scripts and CI (the MCP server, the CLI), on a self-hosted instance and an operated one alike:
  - an owner or admin creates one **from a console session** only (`POST /v1/admin/admin-keys`; listing and revoking are session-only too): the guard reads no bearer credential on these routes, so no key or `ADMIN_SECRET` ever makes, lists or revokes one;
  - 200 random bits after `pak_`, returned once (`Cache-Control: no-store`), stored as its SHA-256 digest only, compared again in constant time after the lookup; its first 12 characters are kept as its visible prefix; it may expire; revoked and expired keys are kept for the audit and refused;
  - **scoped and bounded by its creator's role**: it holds the admin scopes it was created with (by default, the read scopes of the creator's role), each one held by the creator's role there; at **each request** it may use only its scopes that the creator's role in the application then allows, read like a console session's (a group's role included, ADR-022 § 9). A demotion narrows it at the next request; a creator with no role left there makes it answer `401`, like an unknown key;
  - **one application**: the one it was created in. A request naming another application (`x-pilo-application`) answers `401`, like an unknown key; row level security bounds what it reads to its application;
  - **a deny-list in the guard**, whatever the key holds: no route about the instance as a whole (`@InstanceLevel`), no session-only route, nothing requiring `admin.admins.*` (managing admins), `admin.admin-keys.*` (the admin keys) or `admin.api-keys.manage` (creating and revoking runtime keys), as the route's scope or an additional one: `403 ADMIN_KEY_NOT_ALLOWED`, recorded as `admin.access_denied`. It holds no delegation scope (`admin.api-keys.grant.*`). The route declarations test lists these routes;
  - it never opens the runtime API, the operator API or the console's session routes (`401`), and a runtime key (`sk_`) never opens the admin API;
  - an unknown, revoked, expired or foreign key counts in the calling address's authentication failures, like a runtime key;
- **API keys**, created through the admin API, protect the runtime API;
- the **operator key** (`OPERATOR_API_KEY`, optional) protects the operator API (`/v1/operator/…`, ADR-022 § 5), its own audience:
  - a secret of the environment of at least 32 characters, never stored by the instance, compared in constant time (SHA-256 digests of both sides) and refused if it equals `ADMIN_SECRET`;
  - **without it the operator routes do not exist** (`404`, like an unknown path): a self-hosted instance exposes no operator surface;
  - it opens the operator API only: an admin route or a runtime route answers it `401`, and neither a console session, an admin API key, the admin secret nor a runtime API key opens the operator API (`401`). It is sent as a bearer credential by the operator's backend, never by a browser: no cookie is read on these routes;
  - it holds no scope and names no application or person: whoever holds it creates applications, gives anyone a role in any of them and opens a console sign-in for the people it manages. It is as sensitive as an owner's session on every application of the instance; rotating it is a configuration change and a restart;
  - it also manages groups of applications (ADR-022 § 9): a role given in a group opens every application of the group, present and future, so a group's owner role is as sensitive as the owner role of each of its applications. Taking a person out of a group ends their role in all of them, their console sessions and their unspent sign-in tokens in one transaction;
  - the one-time sign-in token it obtains for a person (`POST /v1/operator/principals/{externalId}/sessions`) is 256 random bits, returned once with `Cache-Control: no-store`, stored as its SHA-256 digest only, valid one minute and spent by the console's exchange. Only people the operator manages (`external_id`) get one: never an admin of the instance itself, whatever their id or email.
  - the admin API keys it makes for a person (ADR-030) are the person's: created by them, bounded by their role at each request, under the same deny-list, listed and revocable in the console. The operator makes, lists and revokes only those it made, spends each `grantId` once per application, and never acts with a key. The secret is returned once with `Cache-Control: no-store` and never recorded.

Transitional: the **admin secret** (`ADMIN_SECRET`), when configured, is still accepted with every admin scope until its removal (ADR-015 § 5).

API keys:

- are high-entropy random secrets with a visible prefix (`sk_`);
- are returned once at creation and stored only as a SHA-256 hash (a slow hash is unnecessary for random keys);
- are compared through their hash, never in clear;
- hold **scopes** (ADR-013 § 8): each runtime route requires one, and a key without it is refused (`403`); a key holds only the scopes it lists, never "every scope";
- may hold `organizations.read` (#389): the organizations of the key's application, their members with their roles and their pending invitations, and the organizations of an account, read without a person's session, for a backend that works alone. It only reads: no route that changes anything accepts it, and it opens none of the person's routes (`users.act`). What it reaches is bounded by row level security on `application_id`, not by the route: another application's organization or account answers `404` exactly like an unknown one. It returns members' email addresses and names, so the key stays on a server; Pilo has no publishable key, and a key meant for a browser must never exist with this scope;
- may expire (`expiresAt`); expired keys are refused like revoked ones;
- are delegations: an admin creates a key only with the runtime scopes their credential may explicitly delegate (`admin.api-keys.grant.<scope>`, given by the role for a console session), enforced in the use case;
- can be revoked; revoked keys are kept for audit and always rejected;
- are never logged.

Network location is never sufficient trust: every request carries a credential, over TLS.

This is the current state. The target is ADR-013, before the first paying customer:
- `ADMIN_SECRET` is removed; while it is configured, it remains a static root token for the whole admin API, held by the deployer;

Sessions at rest (ADR-013 § 9): Better Auth's session tokens are stored only as `sha256:<hex>` of the token, through a wrapper of its database adapter (`hashed-session-tokens.ts`). The opaque token is returned once to the caller and never stored; a value read from the database and presented as a token is hashed again and matches nothing. Revocation on password reset and sign-out are unchanged. Pilo's first deployed release already hashes sessions; the migration that introduced it only hashes the sessions of development databases in place. A release that ignores the hashing is **never an approved rollback target**: it would look sessions up by the value it reads, so it would accept a stored hash as a session token.

Security audit log (ADR-013 § 10): `security_audit_events`, append only (a trigger refuses updates and deletions).
- Every admin operation that passed authentication is recorded, success or failure: event, route and resource, status, request id, the credential (`admin_session` with the admin account as subject and the session as token id; `admin_token` with issuer, subject, client, acting service, audience and `jti`; `admin_key` with the key's prefix as actor, its id as token id and its creator as subject; or the transitional `admin_secret`), the scope that authorized it, and the application it acted for (`request_application_id`; none for the operator API and the sign-ins, which concern the instance).
- The console's sessions: the first run (`admin.setup_completed`, refused attempts included), sign-ins (`admin.signed_in`, `admin.sign_in_failed` with the email tried), sign-outs (`admin.signed_out`) and password changes (`admin.password_changed`); the admins: `admin.created`, `admin.role_changed`, `admin.removed`, with the admin concerned and the role.
- An authenticated admin credential refused for lacking the route's scope is recorded too (`admin.access_denied`, with the missing scope), before the route runs.
- A route that acts in a second area requires that area's scope beside its own (`AdminAlsoRequires`): importing a payment provider's products creates catalog entries, so it needs `admin.catalog.write` beside `admin.billing.configure`. A credential must hold every one of them; the refusal records the first it lacks. The route declarations spec lists these routes.
- Creating a key records the delegation (requested, delegable and granted scopes, expiry); revoking it, the key. The same for an admin API key (`admin_key.created`, `admin_key.revoked`, with its prefix).
- An application's owners and admins read its events (`GET /v1/admin/audit-log`, `admin.audit.read`, ADR-024 § 8), paginated, filtered by actor, event, action and time range. Only events that acted for that application: never another application's, nor the instance's (operator operations, sign-ins with an email). They carry admin ids, key prefixes, paths and operation details, and never a secret.
- Every operation of the operator API that passed authentication is recorded, success or failure, with the credential `operator` (the key names nobody: no subject): `operator.application_created`, `operator.application_deleted`, `operator.principal_role_set`, `operator.principal_removed`, `operator.principal_updated`, `operator.principal_deleted`, `operator.session_opened`, `operator.application_moved`, `operator.group_set`, `operator.group_deleted`, `operator.group_principal_role_set`, `operator.group_principal_removed`, and `operator.operation` for a listing or a reading, with the application, the person's external id and admin id, and the role; a deletion with the application's slug and the number of rows removed from each table, of jobs and of people, never a row's content; a change of a person's display copy (#411) with the names of the fields changed, never an email or a name; the removal of a person as a whole with the number of applications, sessions and sign-in tokens removed, or the ids of the applications whose only owner they are when it is refused; for groups, the group's external id (never its name), the person's external id and admin id and the role, the sessions and sign-in tokens a removal ended, and for a move the previous group and the number of roles removed, people removed and owners kept. Never the one-time token.
- Authentication failures are counted wherever they are refused (the guard, or the identity domain: wrong password or code, invalid session or reset token), apart for the calling service (per caller address) and the person (per visitor address); more than 20 within 10 minutes are recorded once per window.
- No token, secret, credential value or request body is ever stored.
- **Best-effort, not transactional**, and bounded everywhere so that a failing audit never weighs on the rest of Pilo: at most 8 writes admitted at once (beyond, dropped); the audit's own pool of one connection, whose wait is bounded (3 s); a write that gets a connection after its caller gave up writes nothing; lock and statement timeouts in the database; at most 16 authentication failures being counted at once. An event lost in such a failure is logged, and the answer never waits on a blocked audit nor changes because of it. A mutation is therefore not guaranteed to have its trace.

Already in place: every route declares its audience, an undeclared route is refused to everyone (default deny), and a permanent **negative security test suite** covers authentication, function-level and object-level authorization (`docs/TESTING.md` → Negative security suite).

The API documentation is public by design: the boundary is the credentials and the authorization checks, never the obscurity of a route.

## Secrets configured at runtime

Secrets configured through the admin API (for example email provider credentials) are encrypted at rest with a key injected by whoever runs the instance, never returned by the API after creation, and never logged. Payment provider credentials are the exception in the target model: Pilo will hold only an opaque reference to them (ADR-011, below).

- Encryption: AES-256-GCM (`libs/shared/encryption`), a random IV per secret, stored as `enc:v1:…`.
- Key: `ENCRYPTION_KEY`, 32 random bytes in base64, one per instance, injected at deployment and never stored in the database.
- Losing the key makes stored secrets unreadable: they must be configured again. Key rotation (re-encryption with a new key) is not supported yet; the `v1` version prefix leaves room for it.
- Provider errors are reduced to a code (e.g. `EAUTH`, `ECONNECTION`) before leaving the adapter, so credentials never reach logs or responses.

## Webhooks

Webhook consumers must:

- verify provider signatures;
- reject invalid timestamps/signatures;
- be idempotent;
- tolerate duplicate delivery;
- log correlation IDs without logging sensitive payloads unnecessarily.

### Outbound events (ADR-018)

Pilo sends signed events to HTTPS endpoints an admin registers (`/v1/admin/webhooks`, area `webhooks`). It never reads from them and never waits on them.

- **Signing secret**: Standard Webhooks format (`whsec_` and 32 random bytes), one per endpoint. It is returned only at creation and at rotation, and encrypted with `ENCRYPTION_KEY` like the secrets above, since signing needs it. Rotating replaces it at once.
- **SSRF guard at registration**: the URL must use HTTPS and carry no credentials. Private, loopback, link-local (cloud metadata), unique-local, multicast and reserved addresses are refused, including IPv4 written as one number or in hexadecimal, and IPv4 inside IPv6 (mapped, NAT64). So are `localhost`, `*.localhost`, `*.local`, `*.internal` and single-label names (`WEBHOOK_URL_REFUSED`).
- **Private addresses** are allowed only when the admin turns on `allowPrivateAddresses` (`PUT /v1/admin/webhooks/settings`), for local testing; plain HTTP is then accepted too. It is off by default. On an operated instance nobody can turn it on (the route does not exist there, ADR-022 § 8) and a stored value is ignored (→ Outbound connections): it would let a developer's endpoints reach the operator's own network.
- **At each delivery** the worker resolves the name again and connects to the address it checked: a name resolving to a private address, even one among public ones, or rebinding to one, is refused (`ADDRESS_REFUSED`). Plain HTTP is refused there too unless private addresses are allowed. Redirects are not followed (a 3xx is a failed attempt), and an attempt gives up after 10 seconds.
- **Signature**: `webhook-id` (the event's id), `webhook-timestamp` and `webhook-signature` (`v1,` and the base64 HMAC-SHA256 of `id.timestamp.body`, keyed with the secret's decoded bytes). The secret is decrypted in the worker for one attempt only, and appears in neither job payloads nor logs.
- **Resynchronizing**: an application's backend that missed events reads the current state with `organizations.read` (above, API keys), never from the events' order.
- **Payloads** carry ids and the few fields needed to route an event, never personal data beyond ids and never a secret. The members' events (`member.joined`, `member.role_changed`, `member.removed`) and `organization.deleted` hold the ids of the organization, the membership, its account, its role and the account that acted: no email address, no name. An endpoint receives only the types an admin ticked for it (no wildcard), so a new type reaches no existing endpoint by itself.
- **Delivery log**: time, HTTP status or error class, duration. Response bodies are never read or kept. Events, deliveries and attempts are deleted after 30 days.
- Every change goes to the security audit log through the admin audit interceptor.

### Outbound connections

Some settings of an application hold a host or a URL the server connects to. On an operated instance (ADR-022 § 8), applications of developers who do not know each other share one API and one worker, on the operator's private network: such a setting must never reach that network (its database, its internal services, the cloud metadata address). One policy decides, in one place (`libs/shared/outbound`, `OutboundGate`), and every such connection goes through it (#393).

**What is refused.** Loopback (`127.0.0.0/8`, `::1`), private (`10/8`, `172.16/12`, `192.168/16`), carrier-grade NAT (`100.64/10`), link-local with the metadata address (`169.254/16`, `fe80::/10`), unique-local and site-local IPv6 (`fc00::/7`, `fec0::/10`), multicast, unspecified, reserved, benchmarking and documentation ranges, and IPv4 inside IPv6 (mapped, compatible, NAT64, 6to4, Teredo). A host is read as the URL parser reads it, so `2130706433`, `0x7f.1`, `0177.0.0.1`, `[::1]` and a trailing dot are the address they mean; `localhost`, `*.localhost`, `*.local`, `*.internal` and single-label names are refused as written; credentials in a URL are refused. A name is refused when **any** address it resolves to is one of these.

**When.** Twice:

- **when the setting is saved**: a clear error for the admin, which names the rule and never the address a name resolved to. A name that does not resolve yet is accepted;
- **when the connection is made**, which is the check that counts: the name is resolved again and the socket connects to the addresses that were just checked, never to the name a second time. A name that changed since it was saved, or that answers differently from one lookup to the next (DNS rebinding), is refused. A setting stored before this rule, or before a self-hosted instance became operated, is refused there too: stored data is not rewritten.

**Per mode.** The API and the worker read the instance's mode once, with their configuration (`instanceMode`, `docs/DEPLOY.md` → Environment contract), and hand the resulting policy to the gate. The worker cannot disagree with the API (#401): the API records the mode in the database at each start, and a worker whose configuration says otherwise, or that finds nothing recorded, does not run; a worker already running stops within 30 seconds of a change. An operated instance whose worker was not told so therefore has a stopped worker, never one with the self-hosted policy:

- **operated instance** (`public-only`): the addresses above are always refused, for every destination below. No setting allows them, and a stored `allowPrivateAddresses` reads as `false`;
- **self-hosted instance** (`operator-choice`): whoever sets the destinations is the one who runs the network. Webhooks follow the instance's `allowPrivateAddresses` (off by default, → Outbound events). The SMTP server and OAuth providers are not restricted, as before: a local relay (`localhost`, a container name, any port) and a local identity provider keep working, and nothing is resolved or checked for them.

**Guarded destinations.**

| Destination | Set by | Connected from | At save (operated) | At connection (operated) | Redirects |
| --- | --- | --- | --- | --- | --- |
| Webhook endpoint URL (`/v1/admin/webhooks/endpoints`) | an application's admin | worker, each delivery | `422 WEBHOOK_URL_REFUSED` | resolved through the gate's `lookup` on the delivery's own socket; attempt logged `ADDRESS_REFUSED` | never followed (a 3xx is a failed attempt) |
| SMTP server, host and port (`PUT /v1/admin/email/settings`) | an application's admin | worker (each email), API (`POST /v1/admin/email/test`) | `422 EMAIL_DESTINATION_REFUSED` | resolved and checked, then the SMTP client is given the checked **address**, with the server's name kept as the TLS server name (SNI and certificate identity); certificate verification is never relaxed. `422 EMAIL_DESTINATION_REFUSED` on the test route; in the worker the attempt fails and the job retries on its usual schedule | none in SMTP |
| OIDC discovery document (`discoveryUrl`) and self-hosted GitLab (`issuer`) (`PUT /v1/admin/identity/oauth-providers/{provider}`) | an application's admin | API, when sign-in providers are (re)built | `422 OAUTH_PROVIDER_URL_REFUSED` | fetched with the gate's fetch; a refused provider is unusable, sign-in with it fails | never followed |
| Token, user info and JWKS endpoints of an OIDC provider | the provider's discovery document | API, during a sign-in (`/v1/auth/oauth/{provider}/…`) | not stored | fetched with the gate's fetch, each on a connection of its own | never followed |

Better Auth makes the OAuth calls itself, with the global `fetch`, and takes no other. The API therefore runs every provider build and every OAuth sign-in inside `OutboundGate.run`, which makes the gate's fetch the global one for that work only (an `AsyncLocalStorage` scope); anything else in the process keeps the platform's fetch. The gate's fetch is built on `node:http(s)` with the gate's `lookup`, never reuses a pooled connection, follows no redirect, and bounds the wait (10 s) and the answer (1 MB).

**SMTP ports.** On an operated instance the port must be a mail submission port: `25`, `465`, `587` or `2525`. Another port (`5432`, `6379`…) is refused at save and at connection, so that the email settings are not a way to open connections to whatever listens on a public host. A self-hosted instance accepts any port (Mailpit's `1025`). What a public host runs on a submission port is outside this policy.

**Not application data** (fixed destinations, not guarded): Stripe's API (the SDK's host), the built-in OAuth providers (Google, GitHub, Microsoft, Apple, GitLab.com, LinkedIn, Discord, Slack: their hosts are in the library), and the admin trust policy's JWKS (`apps/api/admin-trust-policy.json`, shipped with the release; redirects refused). Addresses an application only **stores** for a browser or an email (redirect URIs, link templates, avatar URLs) are never fetched by the server.

A network policy that blocks the instance's private ranges from the API and the worker remains a second guard (`docs/DEPLOY.md` → Network exposure).

## Billing

Billing is a capability of each instance: the SaaS's own provider account, never one of Pilo's (ADR-009). The provider's API secret and webhook signing secret are checked with the provider before they are accepted, never returned and never logged. They are encrypted in Pilo's database with `ENCRYPTION_KEY` like the secrets above, decrypted only to build the provider's adapter for one call, and appear in neither the operator's deployment tooling, environments, logs, job payloads nor release metadata (ADR-016). A restricted Stripe key, holding only the permissions Pilo uses, is recommended over the account's secret key. Publishing the catalog to the provider and `provider_tax` use three more rights, only for the instances that use them: write on Products and on Prices, and read on the Tax settings (`docs/BILLING.md` § 7); a right the key lacks is named when it is first needed (`PROVIDER_CREDENTIALS_INSUFFICIENT`, `details.permissions`), never guessed from Stripe's message. Provider errors leave the adapter as a code only (`PROVIDER_UNAVAILABLE` with the provider's error kind), never with the provider's message.

What Pilo creates at the provider (webhook endpoint, portal configuration, coupons, and the products and prices it publishes, ADR-023) is marked as its own in the object's metadata, and Pilo only ever changes an object carrying that mark: a product or a price the SaaS made by hand is never renamed, withdrawn or replaced in place, and an object found under an id Pilo derives without the mark is refused (`PROVIDER_OBJECT_CONFLICT`), never adopted.

The provider adapters run in Pilo's processes (ADR-016): the Stripe SDK is in the `platform` image, with a pinned API version, and only `api` and `worker` reach Stripe.

`POST /v1/billing/webhooks/{provider}/{key}` is a public route: it is authenticated by the provider's signature on the raw request body, with the secret of the configuration the key names (active or not), never by an API key. A forged or tampered event is refused with 400 and stored nowhere; a replayed one is stored once. The inbox keeps no provider payload (personal data stays at the provider).

Billing provider payloads are external input.

Validate all relevant fields.

Do not use provider state blindly as authorization state without mapping it into Pilo's own subscription/entitlement model.

## Input validation

Validate all external boundaries:

- HTTP;
- webhooks;
- jobs;
- environment configuration;
- third-party payloads.

Validation does not replace domain invariants.

## File exports

CSV exports (the Sales lists, #217) hold text that customers chose: organization and product names, emails, promotion codes. A spreadsheet runs a cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return as a formula, so `toCsv` (`@pilo/http`) prefixes such a cell with an apostrophe. Every CSV goes through `toCsv`. An export never holds a payment URL, a secret or a provider credential, and it is capped (10 000 rows, `422` beyond) rather than cut short silently.

## Error handling

Do not expose:

- stack traces;
- SQL details;
- secrets;
- internal service credentials;
- unnecessary provider details.

Use stable error codes.

## Logging

Logs are structured and correlation-friendly: `requestId`, action, error code and non-secret identifiers stay.

Secrets never leave the process (#70, ADR-011 § 13), through two barriers:

1. **Not producing them** (`libs/shared/redaction` → `safeError`). An error is reduced to its name, a message only for classes the caller explicitly trusts (Pilo's `HttpError` in the error filter, billing's domain errors for webhooks and jobs; nothing by default, not even generic framework HTTP exceptions), technical codes only (SQLSTATE, Node `E…`/`ERR_…`; another code only on a trusted class), PostgreSQL object names (constraint, table) only on a database error, stack frames on request, and the same for its causes. Never SQL, parameters, `detail`, a provider's answer, a request or a credential: a database driver's error carries all of them in its message and properties. Every place that logs or stores an error uses it.
2. **Defence in depth at the last point of output** (`redact`, `RedactingLogger` in `libs/shared/logging`): every line the API and the worker write, whoever wrote it (Pilo, Nest's own exception handling, Better Auth routed to it), is redacted before it is written. Values under sensitive keys are masked in any case and at any depth (`authorization`, `cookie`, `x-session-token`, `password`, `secret`, `credentials`, `client_secret`, `token`, checkout and portal URLs…, exact names only: `tokenId` or `requestId` stay); errors become safe errors; bearer credentials and query dumps are masked in free text; stacks keep their frames only. It never excuses letting a raw error through: an arbitrary value written into free text is not recognizable.

Covered outputs:
- the API's and the worker's logs (`RedactingLogger`), including the error envelope filter, the audit and authentication-failure logs, the email bridges;
- a failed start, an unhandled rejection or exception (`runProcess`: logged as a safe error, the process still fails);
- an idle database connection lost, pg-boss background errors (listened, logged safely; explicit calls still reject, a worker that cannot start still fails, readiness still reports the database);
- what pg-boss stores of a failed job (`JobFailedError`, a safe message, no cause; retries unchanged);
- a webhook's `lastError`, reduced before it is stored;
- Better Auth's own log lines (its text is never written: a fixed message, the level, reduced errors, the count of other arguments);
- the migration job's JSON lines.

One secret is logged on purpose: the first-run setup token (ADR-015 § 4), once per API start while the instance has no admin. It creates the owner once, then no token works.

Email jobs (`notifications.deliver-email`), which pg-boss stores in `pgboss.job`, hold no secret in clear (#88). The recipient, the locale and the variables are sealed with `ENCRYPTION_KEY` (AES-256-GCM) when the email is queued and opened by the worker only. This covers verification codes, reset and invitation links, and contact messages. Only the email's type stays readable, for operations. A job waits at most a day and is deleted an hour after it is delivered or fails, in line with the short life of the secrets it carries.

Emails the application writes itself (`POST /v1/emails`, scope `emails.send`) wait in a queue of their own (`notifications.deliver-application-email`), under the same rules: recipient and content sealed, a day at most. Only the application's backend sends them, never a visitor or an admin key; the sender is always the address of the email settings; one address receives at most 30 an hour, one key sends at most 500 an hour and the instance at most 1,000, so a leaked key never makes the instance a spam relay that burns the domain of its sign-in codes. The HTML is sent as it is: the application escapes what people typed.

## Database

Production DB access should be restricted with:

- TLS;
- private networking/firewalls where supported;
- least-privilege credentials (the API and worker user is neither superuser nor `BYPASSRLS`);
- separate environment credentials.

## Dependency security

CI should support:

- dependency vulnerability scanning;
- container scanning;
- secret scanning.

Critical vulnerabilities may block production deployment.

## Security-sensitive changes

Require extra review for:

- authentication;
- authorization;
- RLS;
- billing;
- migrations affecting ownership;
- secret handling;
- service authentication;
- webhook verification.
