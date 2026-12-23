# ADR-028 — Account security: passkeys, required two-factor, session assurance and session management

## Status

Proposed with Issue #492. Extends the two-factor of #432 (docs/SECURITY.md → Two-factor authentication) and ADR-018 (outbound events). It changes no default behaviour of an existing application: what an application does not turn on stays as it is today.

## Context

An application uses Pilo as its identity provider. Acme, the first one, hosts its customers' code: a stolen account there is a compromised production. Before its public launch, Acme asks Pilo for stronger accounts. Its request has six parts; this ADR covers the first step it asked for, two-factor and sessions. Re-authentication before sensitive actions, the early-access source, admin access and account protection follow in their own decisions or issues.

What exists:

- **Two-factor (#432)**: a TOTP code or one of ten recovery codes, Pilo's own code on `node:crypto`. Recovery codes are stored as keyed HMACs, the TOTP secret encrypted with `ENCRYPTION_KEY`. One gate, Better Auth's `session.create.before` hook, refuses any session to an account with two-factor on unless it ends a second step: every sign-in path answers `403 TWO_FACTOR_REQUIRED` with a pending token.
- **No requirement**: two-factor is the person's choice. No organization, role or application can require it.
- **The session says nothing about how it was opened.** `auth_sessions` holds the token digest, the account, the expiry, an address and a user agent (both often empty: the sign-in calls do not pass them to Better Auth). `GET /v1/auth/session` answers `{ session: { id, expiresAt }, account }`, and `account.twoFactor` tells whether the account has two-factor, not whether this session used it.
- **Sessions**: 30 days, extended at most once a day by use (`SESSION_EXPIRES_IN_SECONDS`, `SESSION_UPDATE_AGE_SECONDS`, constants). A person ends only the current session (`POST /v1/auth/sign-out`). Changing the password, the email address, two-factor or a sign-in method ends the person's other sessions. A password reset ends all of them. An admin ends all of an account's sessions (`DELETE /v1/admin/accounts/{id}/sessions`). Regenerating recovery codes and an admin turning two-factor off end none.
- **No event about accounts or sessions**: outbound events are about subscriptions, purchases, checkouts, members and organizations (ADR-018).

## Decision

### 1. Passkeys as a second factor

- A person registers passkeys (WebAuthn credentials) beside or instead of an authenticator application:
  - `POST /v1/me/passkeys/registration-options` gives the creation options;
  - `POST /v1/me/passkeys` verifies the browser's answer and stores the passkey with a name;
  - `GET /v1/me/passkeys` lists them (name, created, last used, device type, backed up);
  - `PATCH` and `DELETE /v1/me/passkeys/{passkeyId}` rename and remove one.
  
  Registering or removing a passkey needs a session opened with two-factor (§ 3) when the account already has a factor, and the current password otherwise. These are the rules of `enable` and `disable` today.
- **The second step accepts a passkey.** `POST /v1/auth/two-factor/passkey-options` takes the pending token of `TWO_FACTOR_REQUIRED` and gives the request options. `POST /v1/auth/two-factor` accepts `passkey` (the browser's assertion) beside `code` and `recoveryCode`. `details` of `TWO_FACTOR_REQUIRED` lists the account's methods (`totp`, `passkey`, `recovery_code`), so the application shows the right one first.
- **Two-factor is on** when the account has a TOTP enrolment or at least one passkey. Recovery codes are generated with the first factor and are worth one sign-in each, whatever the factors. Removing the last factor turns two-factor off, which needs the password and a second factor, as `disable` does.
- **The relying party is the application's.** The browser ties a passkey to a domain, and Pilo serves no page: the ceremony runs in the application's page, and its backend relays the options and the answers. Each application sets its relying party in its identity settings (`passkeys: { rpId, rpName, origins }`). Without it, the passkey routes answer `409 PASSKEYS_NOT_CONFIGURED`, and nothing else changes. Pilo checks the origin and the relying party id signed by the authenticator. It requires user verification (PIN or biometrics), so a passkey alone is already two factors. It accepts no attestation: no device list to maintain, and nothing to block.
- **Challenges** are single-use and stored as digests, like pending tokens: 5 minutes, the account, the purpose (registration or second step) and the pending token they belong to. A failed assertion counts against the account's two-factor attempts (5 per 15 minutes, `TOO_MANY_ATTEMPTS`) and the pending token's tries, like a wrong code.
- **Storage**: `auth_passkeys`, owned by the application under forced row level security, like the other identity tables. A row holds the credential id, the public key (COSE), the signature counter, transports, device type, the backed-up flag, a name, `created_at` and `last_used_at`. A counter going backwards refuses the assertion, unless both values are zero, as synced passkeys report.
- **Library**: `@simplewebauthn/server`. A WebAuthn verification parses CBOR, COSE keys and authenticator data and checks several signature algorithms, which is unlike TOTP: too much to write and keep right by hand. It is maintained, has no native code, and is what Better Auth's passkey plugin uses. The plugin itself is set aside for the reasons TOTP set it aside: it keeps the challenge in a browser cookie and opens sessions outside Pilo's gate.
- **Signing in with a passkey alone**, without a password, is not part of this decision. A later one may add it on the same storage.

### 2. Two-factor required by role

- **The application decides whether two-factor can be required.** In the identity settings, `twoFactorRequirement` holds:
  - `roles`: organization roles whose members must have two-factor. Empty by default, so nothing changes for an existing application. Acme sets `["owner", "admin"]`.
  - `gracePeriodDays`: 14 by default.
  
  An organization may add roles to the list (`twoFactorRequiredRoles` on the organization, managed with `organization.manage`). It may not remove one the application requires.
- **When it applies.** A member's requirement starts the first time Pilo sees the member hold a required role, in an organization of an application whose requirement is on. Pilo stores it on the account as `twoFactorRequiredSince` (the earliest one, cleared once the account has two-factor).
  - During the grace period, nothing is refused. `GET /v1/auth/session` and `GET /v1/me` answer `twoFactorEnrolment: { required: true, deadline }`, so the application guides the person to enrol at their next sign-in.
  - After the deadline, the organization routes of the organizations that require it answer `403 TWO_FACTOR_ENROLMENT_REQUIRED` for that member, with the deadline in `details`. The account routes (`/v1/me/*`, including enrolment) and the other organizations stay open: a person is never locked out of fixing it.
- **A session opened without two-factor** (§ 3) in an organization that requires it, by an account that now has two-factor, answers `403 TWO_FACTOR_SESSION_REQUIRED`. This happens to a session opened before enrolment, or before this release. The application asks the person to sign in again, and the second step is asked there. The re-authentication of a later decision will replace signing in again.
- **Enforcement is in one place**: the organizations domain, where every domain resolves a person's membership and permissions. A new organization route meets it without opting in.
- **The admin** lists who is required and who is late (`GET /v1/admin/accounts?twoFactor=missing|late`), and grants one extra grace period to an account (`POST /v1/admin/accounts/{id}/two-factor-grace`), audited like any admin operation.

### 3. Session assurance: how a session was opened

- Each new session records:
  - `authenticatedAt`: when the person proved who they are;
  - `methods`: how, in RFC 8176 values where one fits — `pwd` (password), `otp` (TOTP or emailed code), `hwk` (passkey), `fed` (a provider: Google, GitHub, Microsoft…), `rec` (a recovery code, Pilo's value);
  - `twoFactorAt`: when the second step was passed, null without one.
- `GET /v1/auth/session` answers them on `session`, with `mfa` (`twoFactorAt` is not null) and `amr` (the methods, plus `mfa` when there were two). The SDKs give them as fields of `Session`. An application that wants a recent second step compares `twoFactorAt` with its own limit. A later decision gives it a route to ask for one.
- Completing two-factor setup (TOTP `enable` or a first passkey) proves a factor within the session that does it. That session gets `twoFactorAt` and keeps working, and the other sessions end, as today.
- **Sessions opened before this release** have no record: `authenticatedAt` is their creation, `methods` is empty and `mfa` is false. They are not ended. An application that requires `mfa` sends their holders through a sign-in.
- Stored on `auth_sessions` as three nullable columns, filled by Pilo's gate, the one place every session is born.

### 4. Managing one's sessions

- `GET /v1/me/sessions` lists the person's active sessions: id, `current`, `createdAt`, `lastActiveAt`, `expiresAt`, `mfa`, the approximate address and the device.
  - The address is cut to its /24 (IPv4) or /48 (IPv6) when shown, and the full one is never returned.
  - The device is the user agent the application passes, read as browser and system. The application passes the visitor's user agent in `X-Client-User-Agent`, beside `X-Client-IP`, on the calls that open a session. Pilo then stores both: today they are mostly empty.
- `DELETE /v1/me/sessions/{sessionId}` ends one session. The current one is ended with `POST /v1/auth/sign-out`, as today.
- `POST /v1/me/sessions/revoke-others` ends every other session.
- **What ends sessions**, with the reason the event carries (§ 6):
  - signing out: `sign_out`;
  - the person ending one or the others: `revoked`;
  - changing the password, the email address, two-factor, a passkey or a sign-in method: the other sessions, `credentials_changed`. This now includes regenerating recovery codes;
  - a password reset: all sessions, `password_reset`;
  - an admin ending the sessions, suspending the account or turning its two-factor off: all sessions, `admin`. The admin's two-factor reset ends sessions from now on, since it removes a factor;
  - deleting the account: all sessions, `account_deleted`;
  - expiry: no event (the application knows the expiry from the session).
  
  The current session survives the person's own changes. Ending it would sign out the person who just proved the password and the factor.

### 5. Session lifetimes

- In the identity settings, `sessions`:
  - `idleDays`: a session not used for this long ends. 30 by default, today's value.
  - `maxDays`: a session ends this long after it opened, used or not. Null by default: no absolute limit, as today.
  - `extendAfterHours`: how often use extends a session. 24 by default, as today.
- Pilo checks both limits wherever it resolves a session token, before Better Auth's own expiry. A session past either limit is unknown (`401 SESSION_INVALID`), like an expired one. A setting applies to the open sessions at their next request: lowering `maxDays` ends the older ones. The console says so before it saves.
- Both are bounded (`idleDays` 1 to 365, `maxDays` 1 to 365 and at least `idleDays`).

### 6. Outbound events about sessions

- A new event, `session.revoked`, is sent to the application's endpoints that subscribe to it (ADR-018: thin, signed, written in the transaction that ends the session, delivered by the worker). Its data: `accountId`, `sessionIds` (the ended ones, at most 100 per event, several events beyond), `reason` (§ 4) and `occurredAt`.
- An application that keeps its own sessions, cookies or tokens on top of Pilo's ends them on this event. The event names Pilo's session ids, so the application stores the id it gets at sign-in.
- It is about an account, not an organization: it goes to the application's endpoints only, never to an organization's.

### 7. Contract and migration

- Every change is an addition to the runtime contract: new routes, new fields on `Session` and the account, new error codes, new settings with today's values as defaults. One SDK minor carries it (0.12 for Go and TypeScript).
- The new codes:
  - `PASSKEYS_NOT_CONFIGURED` (409);
  - `PASSKEY_INVALID` (400: verification failed);
  - `PASSKEY_NOT_FOUND` (404);
  - `TWO_FACTOR_ENROLMENT_REQUIRED` (403);
  - `TWO_FACTOR_SESSION_REQUIRED` (403);
  - `SESSION_NOT_FOUND` (404).
- The migrations add `auth_passkeys`, the passkey challenges, three columns on `auth_sessions`, `two_factor_required_since` on the account, and the settings. All are additive and nullable, so the previous release keeps working on the new schema. A previous-release replica opens sessions without the new columns: they read as "unknown", never as two-factor.
- The console gets the settings (requirement, lifetimes, relying party), the passkeys and sessions of an account, and the late accounts. Its session coordinates that part.

## Order of delivery

1. Session assurance (§ 3) and session management (§ 4, § 5, § 6). Every later step reads what they record.
2. Passkeys (§ 1).
3. Required two-factor (§ 2): it needs both, since a requirement is fair once passkeys exist.

Each step is released on its own, with its migration, its tests (each with a positive case beside the refusals), its API and SDK documentation, and a note for applications.

## Options considered

- **Better Auth's two-factor, passkey and multi-session plugins.** Set aside for the reasons of #432: browser cookies Pilo does not set, sessions opened outside the gate, and secrets and counters beside Pilo's own.
- **Passkeys as the only first factor** (passwordless). It is wanted later, but a second factor protects the existing password accounts now.
- **Requiring two-factor for every role by default.** It would lock existing members out at the end of a grace period nobody announced. The application turns it on, for the roles it chooses.
- **Ending every session, the current one included, on each change.** It signs out the person making the change, and gains nothing over ending the others.
- **A full device fingerprint** for the session list. The user agent and a cut address are enough to recognize a session, and keep less personal data.
- **Pushing revocations by long polling or a stream.** Signed events already exist (ADR-018) and are retried. Polling `GET /v1/auth/session` remains possible.

## Consequences

- An application can require two-factor for the roles it names. Its members get a grace period and are never locked out of their own account.
- A session says how and when it was opened, so an application can refuse a sensitive action to a session without a recent second step.
- A person sees and ends their sessions. The application hears of every ended session except an expiry, and keeps its own sessions in step.
- One dependency is added for WebAuthn, confined to the identity domain's infrastructure.
- Existing applications see no change until they turn something on, and existing sessions are never ended by the upgrade.
