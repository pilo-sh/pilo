---
name: pilo-authentication
description: Integrates Pilo's end-user authentication into an application's backend with the Pilo SDKs (@pilo-sh/sdk for TypeScript, github.com/pilo-sh/pilo-go for Go) - sign-up with an emailed code, sign-in, sessions kept in the application's own cookie, the visitor's address (x-client-ip), password reset, OAuth sign-in, the two-factor second step, account routes and the error codes to branch on. Use when writing or reviewing sign-up, sign-in, sign-out, session, password, OAuth or two-factor code that calls a Pilo instance.
---

# Pilo authentication with the SDKs

Pilo is a SaaS backend (accounts, organizations, billing…) that an application's **backend** calls with a secret API key. These instructions cover the runtime API's authentication through the published SDKs: `@pilo-sh/sdk` 0.6 (TypeScript, Node 20+) and `github.com/pilo-sh/pilo-go` v0.6.0 (Go 1.22+).

## Ground rules (security)

- **Server side only.** The API key (`sk_…`) is a secret: never ship it, or a call to Pilo, to a browser or a mobile app. The browser talks to your backend; your backend talks to Pilo.
- **Configuration from the environment**, never in code: `PILO_API_URL`, `PILO_API_KEY`. The key needs the scopes `auth.flows` (sign-up, sign-in, reset, OAuth) and `users.act` (acting for a signed-in person).
- **Pilo sets no cookie.** Sign-in answers a session token once (`session.token`, `session.expiresAt`); your backend keeps it in **its own** `HttpOnly`, `Secure`, `SameSite` cookie and sends it back as the session token on each call for that person.
- **Pass the visitor's real address** (`clientIp`, header `x-client-ip`) on every rate-limited route: Pilo rate-limits sign-in, sign-up, codes, reset and OAuth per visitor, and trusts the value because the call carries your key. Take it from your own trusted proxy chain, never from a header the visitor can set. Without it these routes answer `400 CLIENT_IP_REQUIRED`; with a wrong one, every visitor shares one limit.
- **Never log** passwords, codes, session tokens, reset tokens, the two-factor `pendingToken` or an error's `details`. Pilo's error messages never contain them; keep it that way in your logs.

## Setup

```ts
import { createPilo } from '@pilo-sh/sdk';

export const pilo = createPilo({
  baseUrl: process.env.PILO_API_URL!,
  apiKey: process.env.PILO_API_KEY!,
});
```

```go
client, err := pilo.NewClient(os.Getenv("PILO_API_URL"), os.Getenv("PILO_API_KEY"))
```

In TypeScript the options are the last argument (`{ sessionToken, clientIp }`) and the types refuse a call without a required one. In Go they are trailing options (`pilo.WithSessionToken(token)`, `pilo.WithClientIP(ip)`), and a call missing `WithClientIP` where it is required fails before any request.

## Sign up with an emailed code

```ts
// 1. Pilo creates the account and emails a 6-digit code.
await pilo.auth.signUp({ email, password, firstName, locale: 'en' }, { clientIp: ip });
// Another code, at most one per minute (429 RATE_LIMITED with retryAfter otherwise):
await pilo.auth.resendSignUpCode({ email }, { clientIp: ip });

// 2. The code verifies the email and signs the person in.
const { session, account } = await pilo.auth.verifySignUp({ email, code }, { clientIp: ip });
setSessionCookie(session.token, session.expiresAt); // your own cookie
```

```go
_, err := client.Auth.SignUp(ctx, pilo.AuthSignUpParams{
	Email: email, Password: password, FirstName: firstName, Locale: "en",
}, pilo.WithClientIP(ip))

signedIn, err := client.Auth.VerifySignUp(ctx,
	pilo.AuthVerifySignUpParams{Email: email, Code: code}, pilo.WithClientIP(ip))
// signedIn.Session.Token, signedIn.Session.ExpiresAt
```

Errors to handle: `ACCOUNT_ALREADY_EXISTS` (409), `INVALID_CODE` (with `details.remainingAttempts`), `CODE_EXPIRED` (ask for a new code), `TOO_MANY_ATTEMPTS` (3 wrong codes lock the address 15 minutes, `retryAfter`).

`auth.checkEmail` ("email first") tells whether an account exists and how it signs in, before showing a password field.

## Sign in, the session, sign out

```ts
const { session } = await pilo.auth.signIn({ email, password }, { clientIp: ip });

// On each request of the person: who is this token, with which access.
const current = await pilo.auth.getSession({ sessionToken });

await pilo.auth.signOut({ sessionToken });
```

```go
signedIn, err := client.Auth.SignIn(ctx,
	pilo.AuthSignInParams{Email: email, Password: password}, pilo.WithClientIP(ip))
current, err := client.Auth.GetSession(ctx, pilo.WithSessionToken(token))
err = client.Auth.SignOut(ctx, pilo.WithSessionToken(token))
```

| Code                        | Meaning                                               | What to do                             |
| --------------------------- | ----------------------------------------------------- | -------------------------------------- |
| `INVALID_CREDENTIALS` (401) | wrong email or password; `details.remainingAttempts`  | same message for both, never say which |
| `TOO_MANY_ATTEMPTS` (429)   | 5 wrong passwords lock the address 60 s               | wait `retryAfter`                      |
| `EMAIL_NOT_VERIFIED` (403)  | sign-up not verified                                  | resend the code, verify it             |
| `ACCOUNT_SUSPENDED` (403)   | suspended by an admin                                 | tell the person, do not retry          |
| `TWO_FACTOR_REQUIRED` (403) | second step needed, no session opened                 | see below                              |
| `SESSION_INVALID` (401)     | token unknown, revoked or expired (`auth.getSession`) | clear your cookie, sign in again       |
| `RATE_LIMITED` (429)        | too many calls from this visitor                      | wait `retryAfter`                      |

## Two-factor: the second step

An account with two-factor on is refused by `auth.signIn`, `auth.completeOAuth` and `auth.completePasswordReset` with `403 TWO_FACTOR_REQUIRED`; `details.pendingToken` (valid until `details.expiresAt`, 5 minutes) completes it. Handle it wherever a sign-in can happen.

```ts
import { isPiloError } from '@pilo-sh/sdk';

try {
  const { session } = await pilo.auth.signIn({ email, password }, { clientIp: ip });
  setSessionCookie(session.token, session.expiresAt);
} catch (error) {
  if (!isPiloError(error, 'TWO_FACTOR_REQUIRED')) throw error;
  const { pendingToken } = error.details as { pendingToken: string; expiresAt: string };
  // Keep pendingToken server-side (short-lived HttpOnly cookie or server session); ask for a code.
}

// Then, with a code of the authenticator application or a recovery code:
const signedIn = await pilo.auth.completeTwoFactor({ pendingToken, code }, { clientIp: ip });
```

```go
var apiErr *pilo.Error
if errors.As(err, &apiErr) && apiErr.Code == pilo.CodeTwoFactorRequired {
	pendingToken, _ := apiErr.Details["pendingToken"].(string)
	completed, err := client.Auth.CompleteTwoFactor(ctx,
		pilo.AuthCompleteTwoFactorParams{PendingToken: pendingToken, Code: pilo.Ptr(code)},
		pilo.WithClientIP(ip))
	// completed.Session.Token
}
```

`INVALID_CODE` carries `details.remainingAttempts`; after 5 wrong codes, or `TWO_FACTOR_TOKEN_INVALID`, the person signs in again. Turning two-factor on and off is in [reference.md](reference.md).

## Password reset

```ts
// 1. Same answer whether the account exists or not; Pilo emails the link of the instance's template.
await pilo.auth.requestPasswordReset({ email }, { clientIp: ip });
// 2. On your reset page, the token comes from the link: check it before asking for a password.
await pilo.auth.inspectPasswordReset({ token }, { clientIp: ip }); // RESET_TOKEN_INVALID if used/expired
// 3. Every session of the account ends; this device is signed in (or TWO_FACTOR_REQUIRED).
const { session } = await pilo.auth.completePasswordReset({ token, newPassword }, { clientIp: ip });
```

```go
_, err := client.Auth.RequestPasswordReset(ctx,
	pilo.AuthRequestPasswordResetParams{Email: email}, pilo.WithClientIP(ip))
signedIn, err := client.Auth.CompletePasswordReset(ctx,
	pilo.AuthCompletePasswordResetParams{Token: token, NewPassword: newPassword}, pilo.WithClientIP(ip))
```

Send the reset token in the request body as the SDK does; never put it in a URL you log. `PASSWORD_RESET_NOT_CONFIGURED` (422): the instance has no reset link template yet (an admin sets it in the console).

## OAuth sign-in

Providers are configured by an admin. Your backend starts the sign-in and finishes it; **bind the returned `state` to the browser** (a short-lived cookie) and check it on your callback before calling Pilo.

```ts
const { items: providers } = await pilo.auth.listOAuthProviders(); // buttons to show

const { url, state } = await pilo.auth.startOAuth('github', { locale: 'en' }, { clientIp: ip });
setStateCookie(state); // then redirect the browser to url

// Callback page: compare query.state with the cookie first, then:
const { session } = await pilo.auth.completeOAuth(
  'github',
  { state: query.state, code: query.code, error: query.error },
  { clientIp: ip },
);
```

```go
started, err := client.Auth.StartOAuth(ctx, "github",
	pilo.AuthStartOAuthParams{Locale: pilo.Ptr("en")}, pilo.WithClientIP(ip))
signedIn, err := client.Auth.CompleteOAuth(ctx, "github",
	pilo.AuthCompleteOAuthParams{State: state, Code: pilo.Ptr(code)}, pilo.WithClientIP(ip))
```

Codes: `OAUTH_STATE_INVALID` (unknown, used or expired: start again), `OAUTH_DENIED` (cancelled at the provider), `EMAIL_ALREADY_USED` (the address belongs to an account that signs in with its email), `OAUTH_EMAIL_REQUIRED`, `OAUTH_PROVIDER_NOT_CONFIGURED`, `OAUTH_FAILED` (502), and `TWO_FACTOR_REQUIRED`.

## The signed-in person's account

Every account call takes the session token; the ones that prove a password or a code also take `clientIp`:

```ts
const as = { sessionToken, clientIp: ip };
await pilo.account.get({ sessionToken });
await pilo.account.changePassword({ currentPassword, newPassword }, as); // other sessions end
await pilo.account.startEmailChange({ email: newEmail, currentPassword }, as);
await pilo.account.verifyEmailChange({ code }, as);
await pilo.account.delete({ currentPassword }, as); // ACCOUNT_OWNS_ORGANIZATIONS lists blockers
```

An account created by a provider has no password (`PASSWORD_NOT_SET`, 409) until it sets one through the password reset. Linking providers, two-factor setup and the complete code list: [reference.md](reference.md).

## Errors in general

Branch on `error.code` (TypeScript `PiloError`, Go `*pilo.Error`), never on the message. Every error carries `requestId`: log it, it is safe and is what Pilo's operators need. `PiloConnectionError` / `*pilo.TransportError` mean no answer: retry only what is safe to repeat. Unknown codes may appear in a newer Pilo: keep a default branch.
