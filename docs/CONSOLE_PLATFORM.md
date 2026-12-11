# Pilo — The console's platform contract

The console has a cloud mode (ADR-022 § 3). An operator who hosts applications for developers runs a **platform** next to the instance: it owns the developers' accounts and decides which application belongs to whom. In cloud mode the console shows the sign-up, sign-in and "new application" screens itself, and calls the platform's HTTP API for them.

This document is that API, as the console expects it. Any operator may implement it for a cloud of their own; nothing in it is specific to one platform. The console is tested against a stub of it (`apps/console/src/testing/backends.ts`).

## Turning it on

`CONSOLE_PLATFORM_URL` (`docs/DEPLOY.md` → Environment contract) is the base address of the platform's API: HTTPS, without a trailing slash, such as `https://platform.example.com/v1`. Every route below is appended to it. It is set together with `OPERATOR_API_KEY`, the key the platform reaches the instance with, or not at all: the two make an instance *operated* (ADR-022 § 8), and the API refuses to start with one alone. The console reads it from `GET /v1/admin/console` (`{ "platformUrl": "…" }`, `null` when unset), and the instance then lets the console's page call that origin (`Content-Security-Policy: connect-src 'self' <origin>`), and no other.

Without the setting the console is a self-hosted instance's: its admins sign in with their email and password, and none of the screens below exists.

## What cloud mode does not have

In cloud mode a developer manages an application, never the instance (ADR-022 § 8). The console therefore shows nothing that is about the instance as a whole, and the instance refuses the matching routes (`404 NOT_ON_OPERATED_INSTANCE`):

- **no first run** and no setup page;
- **no password of the instance:** no admin sign-in form (`/sign-in` is the developer's, with their platform account), and no "change my password" page. A developer's password is the platform's;
- **no admin management:** the Admins page lists who has access to the open application, and with which role, and offers nothing to add, change or remove. For an application in a group (ADR-022 § 9) that list is the group's people with their role in the group, and `GET /v1/admin/me` gives the same role in `applications[].role`: the console reads it as for any application. Who has access is the platform's to decide, through the operator API; the console's contract below gives it no route for that;
- **no health of the instance:** the overview shows the application's own setup and sales, never the state of the API or the database;
- **no setting of the instance:** letting webhooks reach private addresses is not offered;
- **no "instance" in its words:** the messages that name the instance name the application, in every language the console has.

The addresses of these pages (`/setup`, `/admins/new`, `/admins/<id>`, `/account/password`) show the not-found page to a signed-in developer, and the sign-in to a visitor.

## Who holds what

- **The platform owns the developer's identity** (ADR-022 § 4): email, password, verification. The console sends a password to the platform's `POST /sign-up` and `POST /sign-in` and nowhere else; the instance never sees it.
- **The platform keeps its own session**, in a cookie the console cannot read. The console calls every route with `fetch(url, { credentials: 'include' })`.
- **The instance keeps a principal for the developer**, created by the platform through the operator API (ADR-022 § 5) once they own or share an application. Before that, the instance does not know them.
- **The console's own session stays the instance's.** To open it, the console asks the platform for a one-time token (`POST /console-session`) and exchanges it at once with the instance (`POST /v1/admin/session/exchange`, body `{ "token": "…" }`). The token goes from one answer to the next request: it is never written to storage, an address or a log.

## Routes

JSON in, JSON out. `account` is `{ "id": string, "email": string, "firstName": string, "pendingEmail": string | null }`: `pendingEmail` is a new address waiting for its code (below), `null` otherwise.

| Route | Body | Success | Errors |
| --- | --- | --- | --- |
| `POST /sign-up` | `{ email, password, firstName }` | `202 { email, retryAfter }` | `403 blocked`, `409 email_taken`, `422 invalid`, `429 too_many_requests` |
| `POST /sign-up/code` | `{ email }` | `202 { retryAfter }` | `422 invalid`, `429 too_many_requests` |
| `POST /sign-up/verify` | `{ email, code }` | `200 { account }`, session opened | `422 invalid_code`, `422 invalid`, `429 too_many_requests` |
| `POST /sign-in` | `{ email, password }` | `200 { account }`, session opened | `401 invalid_credentials`, `403 blocked`, `403 two_factor_required`, `422 invalid`, `429 too_many_requests` |
| `GET /sign-in/two-factor` | – | `200 { expiresAt }` while a sign-in waits for its second factor | `401 two_factor_expired` |
| `POST /sign-in/two-factor` | `{ code }` or `{ recoveryCode }` | `200 { account, recoveryCodesRemaining }`, session opened | `401 two_factor_expired`, `403 blocked`, `422 invalid_code` (`remainingAttempts`), `422 invalid`, `429 too_many_requests` |
| `GET /session` | – | `200 { account }` | `401 unauthenticated` |
| `POST /sign-out` | – | `204` | – |
| `POST /account/two-factor/setup` | `{ password }` | `200 { secret, otpauthUrl, qrSvg }` | `401 unauthenticated`, `409 password_not_set`, `409 two_factor_enabled`, `422 invalid_password`, `422 invalid`, `429 too_many_requests` |
| `POST /account/two-factor/enable` | `{ code }` | `200 { recoveryCodes }`, ten, shown once; the developer's other sessions ended | `401 unauthenticated`, `409 two_factor_setup_not_started`, `409 two_factor_enabled`, `422 invalid_code` (`remainingAttempts`), `422 invalid`, `429 too_many_requests` |
| `POST /account/two-factor/recovery-codes` | `{ password }` | `200 { recoveryCodes }`, the old ones no longer work | `401 unauthenticated`, `409 password_not_set`, `409 two_factor_disabled`, `422 invalid`, `422 invalid_password`, `429 too_many_requests` |
| `POST /account/two-factor/disable` | `{ password, code }` or `{ password, recoveryCode }` | `204`, the developer's other sessions ended | `401 unauthenticated`, `409 password_not_set`, `409 two_factor_disabled`, `422 invalid_password`, `422 invalid_code` (`remainingAttempts`), `422 invalid`, `429 too_many_requests` |
| `GET /account/identities` | – | `200 { identities: [{ provider, email, linkedAt }], hasPassword }` | `401 unauthenticated` |
| `POST /account/identities/{provider}` | `{ password?, returnTo }` | `200 { url }`, the provider's authorization | `401 unauthenticated`, `404 not_found`, `409 already_linked`, `422 password_required`, `422 invalid_password`, `422 invalid`, `429 too_many_requests` |
| `POST /account/identities/{provider}/unlink` | `{ password? }` | `204`, the developer's other sessions ended | `401 unauthenticated`, `404 not_linked`, `409 last_sign_in_method`, `422 password_required`, `422 invalid_password`, `429 too_many_requests` |
| `GET /oauth/providers` | – | `200 { providers: ["github" \| "google"] }` | – (any failure: no provider) |
| `POST /oauth/{provider}/start` | `{}` | `200 { url }`, the provider's authorization | `404 not_found`, `429 too_many_requests` |
| `POST /password-reset` | `{ email }` | `202 { email, retryAfter }`, whether an account has the address or not | `422 invalid`, `429 too_many_requests` |
| `POST /password-reset/inspect` | `{ token }` | `200 { email, expiresAt }` | `422 invalid_token`, `429 too_many_requests` |
| `POST /password-reset/complete` | `{ token, newPassword }` | `200 { account }`, the platform's session opened, the developer's others closed | `403 two_factor_required` (the password is changed), `422 invalid_token`, `422 invalid`, `429 too_many_requests` |
| `GET /applications` | – | `200 { data: [{ id, slug, name, role }] }` | `401 unauthenticated` |
| `POST /applications` | `{ slug, name }` | `201 { id, slug, name }`, the caller owns it | `401 unauthenticated`, `409 slug_taken`, `422 invalid` |
| `POST /console-session` | – | `201 { token }` | `401 unauthenticated`, `409 no_application` |
| `POST /applications/{slug}/deletion` | `{ confirmation }` | `204`, the application and all its data deleted | `401 unauthenticated`, `403 not_owner`, `404 not_found`, `409 deletion_blocked`, `422 invalid`, `429 too_many_requests` |
| `PATCH /account` | `{ firstName }` | `200 { account }`, the name passed on to the instance | `401 unauthenticated`, `422 invalid` |
| `POST /account/password` | `{ currentPassword, newPassword }` | `204`, the developer's other sessions ended | `401 unauthenticated`, `409 password_not_set`, `422 invalid_password`, `422 invalid`, `429 too_many_requests` |
| `POST /account/email` | `{ email, password }` | `202 { email, retryAfter }`, a code sent to the new address | `401 unauthenticated`, `409 email_taken`, `409 password_not_set`, `422 invalid_password`, `422 invalid`, `429 too_many_requests` |
| `POST /account/email/code` | – | `202 { retryAfter }` | `401 unauthenticated`, `409 email_taken`, `422 invalid`, `429 too_many_requests` |
| `POST /account/email/verify` | `{ code }` | `200 { account }`, the address changed | `401 unauthenticated`, `409 email_taken`, `422 invalid_code`, `422 invalid`, `429 too_many_requests` |
| `DELETE /account/email` | – | `204`, the pending address forgotten | `401 unauthenticated` |
| `POST /account/deletion` | `{ password, confirmation }` | `204`, the account deleted and its session closed | `401 unauthenticated`, `409 sole_owner`, `409 owns_organizations`, `409 active_subscriptions`, `409 password_not_set`, `422 invalid_password`, `422 invalid`, `429 too_many_requests` |

- **`POST /sign-up`** creates an account waiting for its email code and sends the code (6 digits). `retryAfter` is the number of seconds before another code may be asked; the console counts it down on its "send a new code" button.
- **`POST /sign-up/code`** sends a new code to an address whose sign-up waits for one, and answers the next wait.
- **`POST /sign-up/verify`** confirms the address and opens the platform's session.
- **`GET /session`** tells the console whether the browser already holds a platform session: it is the first call of a visitor the instance does not know.
- **`POST /applications`** creates the application on the instance, owned by the caller. The slug follows the instance's rule: lowercase letters, digits and dashes, 1 to 63 characters, no dash first or last; the console checks that much before calling. The instance also refuses the words the console uses for its own pages (`new`, `sign-in`, `settings`, `workspaces`, `invitations`…): the platform answers `422 invalid` for them.
- **`POST /console-session`** answers a one-time token for this instance, for the developer the session belongs to. The platform obtains it from the instance's operator API (ADR-022 § 5). `409 no_application` means the developer is signed in to the platform and owns no application yet, so the instance does not know them: the console takes it as "create an application", not as a failure.
- **The developer's account** (`/account/*`, #402) is the platform's alone, like the credentials:
  - **`PATCH /account`** changes the first name, and the platform passes it on to the instance (the name the console shows for the signed-in person).
  - **An account without a password** (it signs in with GitHub or Google only) answers `409 password_not_set` to the routes that ask for one (`/account/password`, `/account/email`, `/account/deletion`): it sets one first through the platform's "forgot password".
  - **`POST /account/password`** asks the current password with the new one. It ends the developer's other platform sessions; the one that asked stays open.
  - **`POST /account/email`** asks the current password with the new address, sends a 6-digit code there and answers the wait before another (`POST /account/email/code`). `POST /account/email/verify` without a code answers `422 invalid`. If another account takes the address meanwhile, `/account/email/code` and `/account/email/verify` answer `409 email_taken` and the pending change is dropped. Until **`POST /account/email/verify`** takes the right code, the current address stays the one to sign in with, and `account.pendingEmail` names the new one. Once it is taken, the old address is told of the change, and the platform updates the developer's email on the instance through the operator API.
  - **`DELETE /account/email`** cancels a pending change. It has no body, so a `DELETE` suits it.
  - **`POST /account/deletion`** asks the password and `confirmation`, the account's email typed again, compared without case or surrounding spaces. It is a `POST` with a JSON body, not a `DELETE` with one: some proxies drop a `DELETE`'s body, and every request that changes something carries JSON. It deletes nothing the developer owns: while they are the only owner of an application, it answers `409 sole_owner` with `{ "applications": [{ "slug", "name" }] }`, and those go first. It also refuses, without a list, while the account owns organizations on the platform (`409 owns_organizations`) or has active subscriptions there (`409 active_subscriptions`). The checks run in this order: the confirmation, sole ownership, then the password, so a wrong password with an application the developer alone owns answers `sole_owner`; nothing irreversible starts before every check passed. Once it succeeds, the platform removes the developer from every application on the instance through the operator API.
- **`POST /applications/{slug}/deletion`** (pilo-cloud#12) deletes an application its caller owns: `confirmation` is its slug typed again, compared without case or surrounding spaces. The checks run in this order: the session, the body's shape, membership (`404 not_found`, the same answer whether the application does not exist or the developer is not a member, even with a wrong confirmation), the role (`403 not_owner`), then the confirmation's value (`422 invalid`). The instance may refuse (`409 deletion_blocked`); an application the instance no longer has (deleted meanwhile) still answers `204`. `429 too_many_requests` carries `Retry-After`. The application, all its data and its members' access go in one transaction; whoever had only this application leaves the instance; no webhook is sent.
- **Sign-in methods** (pilo#427): `GET /account/identities` lists the providers linked to the account and whether it has a password. A provider's `email` is its own, may differ from the account's, and is `null` until a provider linked before it was known signs in again. A provider the platform turned off stays listed, to be unlinked. Signing in with a provider whose verified address is the account's links it without this page, so the list may hold a provider the developer never linked by hand.
  - **`POST /account/identities/{provider}`** asks the password when `hasPassword` is true (`422 password_required` without it), and `returnTo`, the console's page to come back to: one leading `/`, the application's slug first (`/acme/account/security`), no `//`, `\`, scheme, control character, `?` or `#`, at most 512 characters, and more than `/` alone (`422 invalid` otherwise, checked before the session: `422`, not `401`, without one). The platform keeps it in the attempt's short cookie, never in the provider's address, and returns to it with `?linked=<provider>` or `?link_error=<code>`: `identity_taken` (that GitHub or Google account is another developer's), `already_linked`, `email_unverified`, `cancelled` or `failed`. Without the cookie it returns to `/sign-in/callback?error=failed`; back without the platform's session (expired meanwhile), it answers `?link_error=failed`, even after a cancel, and the console says to sign in again. A provider turned off answers `404 not_found` ("This way to sign in is not available."), worded as for the sign-in.
  - **`POST /account/identities/{provider}/unlink`** asks the password the same way. It ends the developer's other sessions, keeps this one, and refuses to remove the last way to sign in (`409 last_sign_in_method`). A malformed provider answers `404 not_linked`.
  - The developer is emailed each provider linked or unlinked. An account without a password sets one through the forgotten password's link, after which `hasPassword` is true.
- **Two-factor** (pilo#434, pilo-cloud#22): the account's `twoFactor` says whether a second factor protects its sign-in: an authenticator app's 6-digit code (TOTP), or one of ten recovery codes (`XXXXX-XXXXX`, each used once).
  - **A protected sign-in** (`POST /sign-in`, a provider's callback, `POST /password-reset/complete`) opens no session: the platform keeps the attempt's token in its own cookie (`__Secure-pilo-2fa`, `Path=/cloud/v1/sign-in`, five minutes at most) and never shows it to the browser. The calls answer `403 two_factor_required` with `{ code, message, expiresAt }`; a provider's callback returns to `/sign-in/two-factor` instead. After a reset, that `403` means the password is changed and the second factor is asked: not a failure. An older console reads the unknown code as unavailable, and opens no session.
  - **`POST /sign-in/two-factor`** takes exactly one of `code` (six digits) or `recoveryCode` (`422 invalid` otherwise). The attempt is checked before the body: without one, `401 two_factor_expired` whatever the body. `invalid_code` carries `remainingAttempts` when the instance gives it (always today; its absence must not break a client): the attempt stays, unless it is `0`, the last try having ended it, and `GET /sign-in/two-factor` then answers `401`. A limit (`429`) ends it too. A refused sign-in leaves an older attempt in place; only a new `two_factor_required` replaces it, and only a sign-in that worked clears it. `expiresAt` is indicative: the instance decides, and `401 two_factor_expired` may come before it. `recoveryCodesRemaining` is `null` after an app code.
  - **Turning it on**: `setup` with the password answers the secret as a key, an `otpauth://` link and `qrSvg`, a standalone SVG document without script or outside reference, which the console shows as an image (`data:` URL), never as markup. `enable` with the app's first code answers the recovery codes, shown once. An account without a password cannot turn it on, make new codes or turn it off (`409 password_not_set`) and sets one through the forgotten password's link first. On `enable` and `disable`, a `code` that is not six digits or a `recoveryCode` not shaped `XXXXX-XXXXX` (the dash optional) answers `422 invalid` without asking the instance; the four account routes answer `422 invalid` for a password over 128 characters. The console words `invalid_code` itself on these screens, never with the platform's message.
  - Turning it on or off ends the developer's other sessions and keeps this one; the core emails the developer each time. New recovery codes send no email.
- **Signing in with GitHub or Google** (pilo-cloud#16) needs no session. `GET /oauth/providers` names the providers the platform turned on; the console shows only their buttons, and none when the list is empty or the call fails. `POST /oauth/{provider}/start` answers the address the console sends the browser to. The provider returns to the platform, which opens its session and redirects to `<console>/sign-in/callback`, or `<console>/sign-in/callback?error=<code>` with `cancelled`, `email_unverified`, `email_taken`, `blocked` or `failed`. The console accepts only these codes; any other word reads as `failed`. An account that already has the provider's address, verified on both sides, gets the provider linked and is signed in: `email_taken` comes back only when that link is refused, in practice for an account whose address was never confirmed. `GET /oauth/providers` lists only the providers turned on; `POST /oauth/{provider}/start` answers `404 not_found` for any other.
- **A forgotten password** (`/password-reset*`, pilo-cloud#14) needs no session. `POST /password-reset` answers the same `202` whether an account has the address or not, so the console never says an address is unknown, only that a link left if an account exists. The emailed link is `<console>/sign-in/reset#<token>`: the token after the `#` goes in no request and no log. `POST /password-reset/inspect` says whether a token is still good before the form shows; `422 invalid_token` covers an unknown, expired or used link. `POST /password-reset/complete` sets the new password (the sign-up's rules, `422 invalid` otherwise), opens the platform's session and closes the developer's others. Until the instance knows the link's address, `POST /password-reset` answers `502 unavailable`. An account without a password sets one the same way.
- **`GET /applications`** lists the developer's applications for the platform's own needs. The console's screens read the applications from the instance once its session is open (`GET /v1/admin/me`), so that the roles shown are the ones the instance enforces.

### Errors

An error's body is `{ "code": string, "message": string }`. The console reads `code` only and words every error itself, in its own languages: `message` is never shown.

| Code | Status | Shown as |
| --- | --- | --- |
| `email_taken` | 409 | under the email field: an account already uses this address; on `/account/email/code` and `/verify`, the pending change was dropped |
| `invalid` | 422 | some of what was sent is malformed, missing or refused |
| `invalid_code` | 422 | under the code field: wrong or expired |
| `invalid_credentials` | 401 | email or password is incorrect (never which) |
| `blocked` | 403 | this account is blocked |
| `too_many_requests` | 429 | too many attempts, with the wait counted down when the answer gives one |
| `unauthenticated` | 401 | the session has ended |
| `slug_taken` | 409 | under the slug field: already taken |
| `no_application` | 409 | not an error: the console opens "create an application" |
| `invalid_password` | 422 | under the password field: the current password is wrong |
| `sole_owner` | 409 | in the deletion dialog: delete or transfer these applications first, with the list the answer names |
| `owns_organizations` | 409 | in the deletion dialog: the account still owns organizations, to delete or transfer first |
| `active_subscriptions` | 409 | in the deletion dialog: the account still has active subscriptions, to cancel first |
| `password_not_set` | 409 | the account has no password yet: the Security page offers to email a link to set one (`POST /password-reset`) |
| `invalid_token` | 422 | on the reset page: the link is no longer valid, with a link to ask for a new one |
| `password_required` | 422 | in the sign-in methods' dialog: the password is asked |
| `already_linked` | 409 | the provider is already linked: reload |
| `not_linked` | 404 | the provider is no longer linked: reload |
| `two_factor_required` | 403 | not shown: the console goes to `/sign-in/two-factor` |
| `two_factor_expired` | 401 | back to `/sign-in`: the sign-in expired, sign in again |
| `two_factor_enabled` | 409 | two-factor is already on: reload |
| `two_factor_disabled` | 409 | two-factor is not on: reload |
| `two_factor_setup_not_started` | 409 | the setup expired: start again |
| `last_sign_in_method` | 409 | in the unlink dialog: the only way to sign in; set a password or link another provider first |
| `not_found` | 404 | in the application's deletion dialog: it no longer exists, reload |
| `not_owner` | 403 | in the application's deletion dialog: only its owner deletes it |
| `deletion_blocked` | 409 | in the application's deletion dialog: it cannot be deleted right now |

- `429` may carry a `Retry-After` header, in seconds. The console then locks the action and counts the seconds down; without it, it only says to wait.
- A `401` or a `429` without a code the table names (a proxy answering before the platform) is read as `unauthenticated` or `too_many_requests`.
- **Anything else is shown as "unavailable"**: no answer (network, CORS refusal), a `5xx`, a code this table does not name (`forbidden` included), or a success whose body is not what the table says.

## What the console does with it

1. **A visitor without a session on the instance**: `GET /session`. With a platform session: `POST /console-session`, the token exchanged with the instance, and the console opens on one of the developer's applications. Without one: the sign-in page. With one and `409 no_application`: "create an application".
2. **`/sign-in`**: `POST /sign-in`, then the same token exchange.
3. **`/sign-up`**, then **`/sign-up/verify`**: `POST /sign-up`, `POST /sign-up/verify` (and `POST /sign-up/code` for a new code), then the same token exchange, which leads a new developer to "create an application".
4. **`/new`**: `POST /applications`, `POST /console-session`, the token exchanged, and the console opens `/<slug>/`. Signed-in developers reach it from the application menu.
5. **GitHub and Google**: on `/sign-in` and `/sign-up`, one « Continue with … » button per provider `GET /oauth/providers` names, above the form and an « or ». A button calls `POST /oauth/{provider}/start` and sends the browser to its `url`. **`/sign-in/callback`**: without `error`, the console's first load exchanges the platform's session as for any visit (step 1), then opens an application, or `/new` on `no_application`. With `error`, it goes back to `/sign-in` with the address cleaned, and says why there: `cancelled` plainly, not as an error; `email_taken` as "an account exists with this address, but it was never confirmed: sign in with your password, or finish verifying your email". A `404 not_found` from the start says this way to sign in is not available. Back without a session and without `error`, it says the sign-in did not go through.
6. **`/sign-in/forgot`**, from the sign-in page's "Forgot password?": `POST /password-reset`, then "if an account exists, a link was sent", with a countdown before another. **`/sign-in/reset#<token>`**, the emailed link, opens signed in or not: the console reads the token, takes it out of the address, calls `POST /password-reset/inspect`, then shows the new password's form or "this link is no longer valid". After `POST /password-reset/complete`, the console is loaded again and opens the developer's applications as after a sign-in (`POST /console-session`, or `/new` on `no_application`).
7. **`/account`** (Profile: first name, deletion) and **`/account/security`** (sign-in methods, email, password), in the settings' "Your account" group and from the avatar menu: `GET /session` for the account, then the `/account/*` route of each part. In the account deletion's `sole_owner` list, each application can be deleted as in step 8. Security's « Sign-in methods » lists one row per provider, from both `GET /account/identities` and `GET /oauth/providers`: linked with its address (or the date it was linked) and « Unlink », or « Link »; a provider turned off but linked can only be unlinked. A last row is the password: « Set », or « Email me a link » (`POST /password-reset` with the account's address). Linking and unlinking ask the password in a dialog when the account has one; unlinking always confirms. Back from a provider, the console reads `?linked=` or `?link_error=` once, takes them out of the address, accepts only the contract's codes (any other is `failed`), and says a provider is linked only once the reloaded `GET /account/identities` shows it. A deleted account signs out as below. When `GET /session` answers `401` while the instance's session is open, the page says the session ended and offers to sign in again.
8. **`/settings/general`**, the open application's settings: its name, slug and id, then, for its owner, `POST /applications/{slug}/deletion`. After a `204` on the open application, the console reads `GET /applications` and opens another one, or `/new` when none is left; another application only leaves the lists.
9. **`/sign-in/two-factor`**, after a `403 two_factor_required` from `/sign-in`, after a reset (loaded again), or from a provider's callback: `GET /sign-in/two-factor` first, and back to `/sign-in` saying the sign-in expired when it answers `401`. The app's code, or « Use a recovery code ». A wrong code says the attempts left; with none left (`remainingAttempts: 0`) or after a `429`, back to `/sign-in`, saying too many wrong codes ended it. After a recovery code with three or fewer left, the page says how many and to make new ones before going on. Then the same token exchange as after a sign-in, or `/new` on `no_application`. Signed in to the instance already, the page is a sign-in page like the others: the console opens an application. Security's « Two-factor authentication » card turns it on (password, then the QR code, the key and the `otpauth://` link, then the first code, then the ten recovery codes to copy or download as a text file made in the browser), makes new recovery codes (password), or turns it off (password and a code or a recovery code). An account without a password is told to set one first.
10. **Sign-out**: the instance's session first (`DELETE /v1/admin/session`), then `POST /sign-out`, then the sign-in page.

Nobody signs in to an operated instance with a password of its own: `POST /v1/admin/session` does not exist there, and the console has no page for it.

## The platform's duties

The console calls the platform from another origin, with the developer's cookie. The platform is the one that makes that safe:

- **CORS for the console's origin only.** `Access-Control-Allow-Origin` is exactly the console's origin (scheme, host and port), never `*` and never an echo of whatever `Origin` asks; with `Access-Control-Allow-Credentials: true`. Preflight requests (`OPTIONS`) allow `GET`, `POST`, `PATCH`, `DELETE` and the `content-type` header.
- **`Retry-After` exposed.** A script only reads the response headers CORS exposes: `Access-Control-Expose-Headers: Retry-After`, or the console cannot count a wait down.
- **Every request that changes something is checked.** The console sends `content-type: application/json` on every `POST`, `PATCH` and `DELETE`, the ones without a body included (`/sign-out`, `/console-session`, `DELETE /account/email`), and the browser sends its `Origin`. Such a request with another content type, or from another origin, is refused (`403 forbidden`): a cross-site form can send neither.
- **The session cookie** is `HttpOnly; Secure; SameSite=Lax`. The platform and the console must therefore be same-site (two hosts of one registrable domain): browsers do not send a `SameSite=Lax` cookie on a cross-site `fetch`.
- **Sign-in never says which of the email or the password is wrong**, and limits attempts (`429`).
- **The one-time token** comes from the instance's operator API, is asked only for the developer the session belongs to, and is answered once: the platform neither stores nor logs it.
- **No secret of the instance reaches the browser**: the operator key stays on the platform's server side.

The instance's own protections are unchanged (`docs/SECURITY.md`): its session cookie stays `SameSite=Strict` on the console's origin, and a one-time token is valid one minute, once.
