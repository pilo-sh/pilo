# Pilo authentication: reference

## Contents

- Two-factor setup
- Linking sign-in providers
- Routes behind the SDK methods
- Error codes by step

## Two-factor setup

```ts
const as = { sessionToken, clientIp: ip };

// 1. A secret for the authenticator application: draw otpauthUrl as a QR code yourself (it holds
//    the secret; never send it to a third-party QR service) and show secret for manual entry.
const { secret, otpauthUrl } = await pilo.account.startTwoFactorSetup({ currentPassword }, as);

// 2. A first code turns it on: show the ten recovery codes now, they are never shown again.
const { recoveryCodes } = await pilo.account.enableTwoFactor({ code }, as);

// New recovery codes (the previous ones stop working).
await pilo.account.regenerateRecoveryCodes({ currentPassword }, as);

// Off: the password and a code or a recovery code.
await pilo.account.disableTwoFactor({ currentPassword, code }, as);
```

```go
as := []pilo.RequestOption{pilo.WithSessionToken(token), pilo.WithClientIP(ip)}
setup, err := client.Account.StartTwoFactorSetup(ctx,
	pilo.AccountStartTwoFactorSetupParams{CurrentPassword: pilo.Ptr(current)}, as...)
codes, err := client.Account.EnableTwoFactor(ctx, pilo.AccountEnableTwoFactorParams{Code: code}, as...)
err = client.Account.DisableTwoFactor(ctx,
	pilo.AccountDisableTwoFactorParams{CurrentPassword: pilo.Ptr(current), Code: pilo.Ptr(code)}, as...)
```

Codes: `TWO_FACTOR_ALREADY_ENABLED`, `TWO_FACTOR_NOT_ENABLED`, `TWO_FACTOR_SETUP_NOT_STARTED`, `INVALID_CURRENT_PASSWORD`, `CURRENT_PASSWORD_REQUIRED`, `REAUTHENTICATION_REQUIRED`. An account without a password sends no `currentPassword`: its session must be less than 10 minutes old (`session.recent`), or it gets `REAUTHENTICATION_REQUIRED` (`details.maxAgeSeconds`) and signs in again. A person who lost every factor is helped by an admin in the console, not through the runtime API.

## Linking sign-in providers

```ts
const as = { sessionToken, clientIp: ip };
const methods = await pilo.account.listSignInMethods({ sessionToken });
const { url, state } = await pilo.account.startProviderLink(
  'google',
  methods.password ? { currentPassword } : {},
  as,
);
// Bind state to the browser, redirect to url; on the callback, after checking the state:
await pilo.account.completeProviderLink('google', { state, code, error }, as);
await pilo.account.unlinkProvider('google', methods.password ? { currentPassword } : {}, as);
```

Codes: `PROVIDER_IDENTITY_IN_USE`, `LAST_SIGN_IN_METHOD`, `CURRENT_PASSWORD_REQUIRED`, `SIGN_IN_METHOD_ALREADY_LINKED`, `SIGN_IN_METHOD_NOT_LINKED`, `OAUTH_STATE_INVALID`.

## Routes behind the SDK methods

| Method                       | Route                                     | Visitor address |
| ---------------------------- | ----------------------------------------- | --------------- |
| `auth.signUp`                | `POST /v1/auth/sign-up`                   | required        |
| `auth.verifySignUp`          | `POST /v1/auth/sign-up/verify`            | required        |
| `auth.signIn`                | `POST /v1/auth/sign-in`                   | required        |
| `auth.completeTwoFactor`     | `POST /v1/auth/two-factor`                | required        |
| `auth.getSession`            | `GET /v1/auth/session`                    | no              |
| `auth.signOut`               | `POST /v1/auth/sign-out`                  | no              |
| `auth.requestPasswordReset`  | `POST /v1/auth/password-reset`            | required        |
| `auth.completePasswordReset` | `POST /v1/auth/password-reset/complete`   | required        |
| `auth.startOAuth`            | `POST /v1/auth/oauth/{provider}/start`    | required        |
| `auth.completeOAuth`         | `POST /v1/auth/oauth/{provider}/callback` | required        |
| `account.get`                | `GET /v1/me`                              | no              |

The session token travels in `x-session-token`, the visitor's address in `x-client-ip`, your correlation id in `x-request-id` (`requestId` option, `pilo.WithRequestID`).

## Error codes by step

- Every call: `UNAUTHENTICATED` (bad API key), `INSUFFICIENT_SCOPE` (the key lacks `auth.flows` or `users.act`), `INVALID_REQUEST` (`details.fields`), `RATE_LIMITED`, `CLIENT_IP_REQUIRED`.
- Acting for a person: `SESSION_REQUIRED`, `SESSION_INVALID`.
- Sign-up: `ACCOUNT_ALREADY_EXISTS`, `INVALID_CODE`, `CODE_EXPIRED`, `TOO_MANY_ATTEMPTS`.
- Sign-in: `INVALID_CREDENTIALS`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_SUSPENDED`, `TWO_FACTOR_REQUIRED`, `TOO_MANY_ATTEMPTS`.
- Second step: `INVALID_CODE`, `TWO_FACTOR_TOKEN_INVALID`, `TOO_MANY_ATTEMPTS`.
- Reset: `RESET_TOKEN_INVALID`, `PASSWORD_RESET_NOT_CONFIGURED`.
- Account: `INVALID_CURRENT_PASSWORD`, `PASSWORD_NOT_SET`, `ACCOUNT_OWNS_ORGANIZATIONS`, `ACCOUNT_HAS_ACTIVE_SUBSCRIPTIONS`.
