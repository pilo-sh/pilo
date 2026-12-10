import {
  PLATFORM_FAILURE_REASONS,
  PLATFORM_RETRY_AFTER_HEADER,
  PLATFORM_ROUTES,
  PLATFORM_STATUS_REASONS,
  PLATFORM_OAUTH_PROVIDERS,
} from './platform.constants';
import type {
  PlatformSecondFactor,
  PlatformTwoFactorSetup,
  PlatformTwoFactorSignIn,
  PlatformIdentity,
  PlatformLinkInput,
  PlatformSignInMethods,
  PlatformOAuthProvider,
  PlatformPasswordResetInput,
  PlatformPasswordResetLink,
  PlatformAccount,
  PlatformApplication,
  PlatformApplicationInput,
  PlatformCreatedApplication,
  PlatformDeletionInput,
  PlatformEmailChangeInput,
  PlatformFailure,
  PlatformFailureReason,
  PlatformMethod,
  PlatformOwnedApplication,
  PlatformPasswordInput,
  PlatformSignInInput,
  PlatformSignUpInput,
  PlatformSignUpStarted,
} from './platform.types';

// The platform's API, called by the console in cloud mode (ADR-022 § 3, docs/CONSOLE_PLATFORM.md).
// It lives at another origin and keeps its own session cookie: every call carries credentials, and
// the console holds nothing of that session. A password goes from the form to the platform and
// nowhere else; the one-time token the platform answers goes straight to the instance's exchange.

export class PlatformError extends Error implements PlatformFailure {
  readonly reason: PlatformFailureReason;
  readonly retryAfter?: number;
  readonly applications?: PlatformOwnedApplication[];
  readonly remainingAttempts?: number;

  constructor(failure: PlatformFailure) {
    super(failure.reason);
    this.reason = failure.reason;
    if (failure.retryAfter !== undefined) this.retryAfter = failure.retryAfter;
    if (failure.applications !== undefined) this.applications = failure.applications;
    if (failure.remainingAttempts !== undefined) this.remainingAttempts = failure.remainingAttempts;
  }
}

// Why a call failed, whatever was thrown: only a PlatformError names a reason.
export function failureReason(error: unknown): PlatformFailureReason {
  return error instanceof PlatformError ? error.reason : 'unavailable';
}

function isReason(value: unknown): value is PlatformFailureReason {
  return (PLATFORM_FAILURE_REASONS as readonly unknown[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// The applications a sole_owner refusal names, those that make sense as such.
function ownedOf(body: unknown): PlatformOwnedApplication[] {
  const list = isRecord(body) ? body['applications'] : undefined;
  if (!Array.isArray(list)) return [];
  return list.flatMap((one: unknown) =>
    isRecord(one) && typeof one['slug'] === 'string' && typeof one['name'] === 'string'
      ? [{ slug: one['slug'], name: one['name'] }]
      : [],
  );
}

function failureOf(response: Response, body: unknown): PlatformFailure {
  const code = isRecord(body) ? body['code'] : undefined;
  const byStatus = PLATFORM_STATUS_REASONS[response.status];
  // `unavailable` is the console's own word: a platform answering it means nothing more.
  const reason = isReason(code) ? code : isReason(byStatus) ? byStatus : 'unavailable';
  if (reason === 'sole_owner') return { reason, applications: ownedOf(body) };
  const left = isRecord(body) ? body['remainingAttempts'] : undefined;
  if (reason === 'invalid_code' && typeof left === 'number' && left >= 0) {
    return { reason, remainingAttempts: left };
  }
  const seconds = Number(response.headers.get(PLATFORM_RETRY_AFTER_HEADER));
  return reason === 'too_many_requests' && Number.isFinite(seconds) && seconds > 0
    ? { reason, retryAfter: Math.ceil(seconds) }
    : { reason };
}

async function call(
  base: string,
  method: PlatformMethod,
  path: string,
  body?: unknown,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      credentials: 'include',
      headers: {
        accept: 'application/json',
        // Every call that changes something is JSON, even without a body: a cross-site form
        // cannot send that type.
        ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new PlatformError({ reason: 'unavailable' });
  }
  let data: unknown;
  try {
    const text = await response.text();
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) throw new PlatformError(failureOf(response, data));
  return data;
}

// An answer that is not what the contract says is a platform out of order, not a value to trust.
function unexpected(): PlatformError {
  return new PlatformError({ reason: 'unavailable' });
}

function accountOf(data: unknown): PlatformAccount {
  const account = isRecord(data) ? data['account'] : undefined;
  if (
    !isRecord(account) ||
    typeof account['id'] !== 'string' ||
    typeof account['email'] !== 'string' ||
    typeof account['firstName'] !== 'string'
  ) {
    throw unexpected();
  }
  const pending = account['pendingEmail'];
  return {
    id: account['id'],
    email: account['email'],
    firstName: account['firstName'],
    pendingEmail: typeof pending === 'string' && pending !== '' ? pending : null,
    twoFactor: account['twoFactor'] === true,
  };
}

function retryAfterOf(data: unknown): number {
  const seconds = isRecord(data) ? data['retryAfter'] : undefined;
  return typeof seconds === 'number' && seconds > 0 ? Math.ceil(seconds) : 0;
}

function applicationOf(data: unknown): PlatformCreatedApplication {
  if (
    !isRecord(data) ||
    typeof data['id'] !== 'string' ||
    typeof data['slug'] !== 'string' ||
    typeof data['name'] !== 'string'
  ) {
    throw unexpected();
  }
  return { id: data['id'], slug: data['slug'], name: data['name'] };
}

export async function signUp(
  base: string,
  input: PlatformSignUpInput,
): Promise<PlatformSignUpStarted> {
  const data = await call(base, 'POST', PLATFORM_ROUTES.signUp, input);
  const email = isRecord(data) ? data['email'] : undefined;
  return { email: typeof email === 'string' ? email : input.email, retryAfter: retryAfterOf(data) };
}

// Sends a new code to an address whose sign-up waits for one. Answers the seconds before the next.
export async function sendSignUpCode(base: string, email: string): Promise<number> {
  return retryAfterOf(await call(base, 'POST', PLATFORM_ROUTES.signUpCode, { email }));
}

export async function verifySignUp(
  base: string,
  input: { email: string; code: string },
): Promise<PlatformAccount> {
  return accountOf(await call(base, 'POST', PLATFORM_ROUTES.signUpVerify, input));
}

export async function signIn(base: string, input: PlatformSignInInput): Promise<PlatformAccount> {
  return accountOf(await call(base, 'POST', PLATFORM_ROUTES.signIn, input));
}

// The developer the platform's session belongs to, or null without one.
export async function currentAccount(base: string): Promise<PlatformAccount | null> {
  try {
    return accountOf(await call(base, 'GET', PLATFORM_ROUTES.session));
  } catch (error) {
    if (failureReason(error) === 'unauthenticated') return null;
    throw error;
  }
}

export async function signOut(base: string): Promise<void> {
  await call(base, 'POST', PLATFORM_ROUTES.signOut);
}

export async function listApplications(base: string): Promise<PlatformApplication[]> {
  const data = await call(base, 'GET', PLATFORM_ROUTES.applications);
  const list = isRecord(data) ? data['data'] : undefined;
  if (!Array.isArray(list)) throw unexpected();
  return list.map((one: unknown): PlatformApplication => {
    const role = isRecord(one) ? one['role'] : undefined;
    if (typeof role !== 'string') throw unexpected();
    const { id, slug, name } = applicationOf(one);
    return { id, slug, name, role };
  });
}

export async function createApplication(
  base: string,
  input: PlatformApplicationInput,
): Promise<PlatformCreatedApplication> {
  return applicationOf(await call(base, 'POST', PLATFORM_ROUTES.applications, input));
}

// A one-time token for this instance, for the developer the platform's session belongs to: the
// caller hands it to the instance's exchange at once and keeps it nowhere.
export async function openConsoleSession(base: string): Promise<string> {
  const data = await call(base, 'POST', PLATFORM_ROUTES.consoleSession);
  const token = isRecord(data) ? data['token'] : undefined;
  if (typeof token !== 'string' || token === '') throw unexpected();
  return token;
}

// The developer's own account (docs/CONSOLE_PLATFORM.md → The developer's account). Each change
// answers the account as it now is, but a password's, which ends the developer's other sessions.

export async function updateAccount(
  base: string,
  input: { firstName: string },
): Promise<PlatformAccount> {
  return accountOf(await call(base, 'PATCH', PLATFORM_ROUTES.account, input));
}

export async function changePassword(base: string, input: PlatformPasswordInput): Promise<void> {
  await call(base, 'POST', PLATFORM_ROUTES.accountPassword, input);
}

// Sends a code to the new address, which waits as the account's pendingEmail. Answers the seconds
// before another code may be asked.
export async function startEmailChange(
  base: string,
  input: PlatformEmailChangeInput,
): Promise<number> {
  return retryAfterOf(await call(base, 'POST', PLATFORM_ROUTES.accountEmail, input));
}

export async function sendEmailChangeCode(base: string): Promise<number> {
  return retryAfterOf(await call(base, 'POST', PLATFORM_ROUTES.accountEmailCode));
}

export async function verifyEmailChange(base: string, code: string): Promise<PlatformAccount> {
  return accountOf(await call(base, 'POST', PLATFORM_ROUTES.accountEmailVerify, { code }));
}

export async function cancelEmailChange(base: string): Promise<void> {
  await call(base, 'DELETE', PLATFORM_ROUTES.accountEmail);
}

// Refused (sole_owner) while the developer is the only owner of an application.
export async function deleteAccount(base: string, input: PlatformDeletionInput): Promise<void> {
  await call(base, 'POST', PLATFORM_ROUTES.accountDeletion, input);
}

// An application the developer owns, deleted with all its data (docs/CONSOLE_PLATFORM.md →
// Applications): `confirmation` is its slug typed again.
export async function deleteApplication(
  base: string,
  slug: string,
  confirmation: string,
): Promise<void> {
  const path = PLATFORM_ROUTES.applicationDeletion.replace(':slug', encodeURIComponent(slug));
  await call(base, 'POST', path, { confirmation });
}

// A forgotten password (docs/CONSOLE_PLATFORM.md → Forgotten password), without a session. The
// platform answers the same whether an account has the address or not. Answers the seconds before
// another link may be asked.
export async function requestPasswordReset(base: string, email: string): Promise<number> {
  return retryAfterOf(await call(base, 'POST', PLATFORM_ROUTES.passwordReset, { email }));
}

// Whether the link's token is still good, before the form shows.
export async function inspectPasswordReset(
  base: string,
  token: string,
): Promise<PlatformPasswordResetLink> {
  const data = await call(base, 'POST', PLATFORM_ROUTES.passwordResetInspect, { token });
  if (
    !isRecord(data) ||
    typeof data['email'] !== 'string' ||
    typeof data['expiresAt'] !== 'string'
  ) {
    throw unexpected();
  }
  return { email: data['email'], expiresAt: data['expiresAt'] };
}

// Sets the new password: the platform opens its session and closes the developer's others.
export async function completePasswordReset(
  base: string,
  input: PlatformPasswordResetInput,
): Promise<PlatformAccount> {
  return accountOf(await call(base, 'POST', PLATFORM_ROUTES.passwordResetComplete, input));
}

// The providers the platform signs in with: none when it answers anything else, so the sign-in
// shows only the buttons that work.
export async function listOAuthProviders(base: string): Promise<PlatformOAuthProvider[]> {
  const data = await call(base, 'GET', PLATFORM_ROUTES.oauthProviders);
  const list = isRecord(data) ? data['providers'] : undefined;
  if (!Array.isArray(list)) return [];
  return PLATFORM_OAUTH_PROVIDERS.filter((provider) => list.includes(provider));
}

// Where to send the browser to sign in with a provider: it comes back to the platform, which
// opens its session and returns to the console's /sign-in/callback.
export async function startOAuth(base: string, provider: PlatformOAuthProvider): Promise<string> {
  const path = PLATFORM_ROUTES.oauthStart.replace(':provider', provider);
  const data = await call(base, 'POST', path, {});
  const url = isRecord(data) ? data['url'] : undefined;
  if (typeof url !== 'string' || !url.startsWith('https://')) throw unexpected();
  return url;
}

function providerOf(value: unknown): PlatformIdentity['provider'] | undefined {
  return PLATFORM_OAUTH_PROVIDERS.find((one) => one === value);
}

// The developer's sign-in methods (docs/CONSOLE_PLATFORM.md → Sign-in methods). A provider this
// console does not know is left out.
export async function listSignInMethods(base: string): Promise<PlatformSignInMethods> {
  const data = await call(base, 'GET', PLATFORM_ROUTES.identities);
  const list = isRecord(data) ? data['identities'] : undefined;
  if (!isRecord(data) || !Array.isArray(list) || typeof data['hasPassword'] !== 'boolean') {
    throw unexpected();
  }
  const identities = list.flatMap((one: unknown): PlatformIdentity[] => {
    const provider = isRecord(one) ? providerOf(one['provider']) : undefined;
    if (!isRecord(one) || !provider || typeof one['linkedAt'] !== 'string') return [];
    const email = one['email'];
    return [
      { provider, email: typeof email === 'string' ? email : null, linkedAt: one['linkedAt'] },
    ];
  });
  return { identities, hasPassword: data['hasPassword'] };
}

// Where to send the browser to link a provider: it comes back to `returnTo`, `?linked=` or
// `?link_error=` added by the platform.
export async function linkIdentity(
  base: string,
  provider: PlatformIdentity['provider'],
  input: PlatformLinkInput,
): Promise<string> {
  const path = PLATFORM_ROUTES.identityLink.replace(':provider', provider);
  const data = await call(base, 'POST', path, input);
  const url = isRecord(data) ? data['url'] : undefined;
  if (typeof url !== 'string' || !url.startsWith('https://')) throw unexpected();
  return url;
}

// Unlinks a provider: the developer's other sessions end, this one stays.
export async function unlinkIdentity(
  base: string,
  provider: PlatformIdentity['provider'],
  input: { password?: string },
): Promise<void> {
  await call(base, 'POST', PLATFORM_ROUTES.identityUnlink.replace(':provider', provider), input);
}

// Two-factor (docs/CONSOLE_PLATFORM.md → Two-factor). The platform keeps a sign-in waiting for
// its second factor in its own cookie; the browser never sees its token.

// Until when a sign-in waits for its second factor: two_factor_expired when none does.
export async function pendingTwoFactor(base: string): Promise<string> {
  const data = await call(base, 'GET', PLATFORM_ROUTES.twoFactorSignIn);
  const expiresAt = isRecord(data) ? data['expiresAt'] : undefined;
  if (typeof expiresAt !== 'string') throw unexpected();
  return expiresAt;
}

// Finishes the sign-in with the second factor: the platform opens its session.
export async function signInWithSecondFactor(
  base: string,
  factor: PlatformSecondFactor,
): Promise<PlatformTwoFactorSignIn> {
  const data = await call(base, 'POST', PLATFORM_ROUTES.twoFactorSignIn, factor);
  const left = isRecord(data) ? data['recoveryCodesRemaining'] : undefined;
  return {
    account: accountOf(data),
    recoveryCodesRemaining: typeof left === 'number' ? left : null,
  };
}

function recoveryCodesOf(data: unknown): string[] {
  const codes = isRecord(data) ? data['recoveryCodes'] : undefined;
  if (!Array.isArray(codes) || !codes.every((one) => typeof one === 'string')) throw unexpected();
  return codes;
}

export async function setUpTwoFactor(
  base: string,
  password: string,
): Promise<PlatformTwoFactorSetup> {
  const data = await call(base, 'POST', PLATFORM_ROUTES.twoFactorSetup, { password });
  if (
    !isRecord(data) ||
    typeof data['secret'] !== 'string' ||
    typeof data['otpauthUrl'] !== 'string' ||
    !data['otpauthUrl'].startsWith('otpauth://') ||
    typeof data['qrSvg'] !== 'string'
  ) {
    throw unexpected();
  }
  return { secret: data['secret'], otpauthUrl: data['otpauthUrl'], qrSvg: data['qrSvg'] };
}

// Turns the second factor on with the app's first code: answers the recovery codes, shown once.
export async function enableTwoFactor(base: string, code: string): Promise<string[]> {
  return recoveryCodesOf(await call(base, 'POST', PLATFORM_ROUTES.twoFactorEnable, { code }));
}

// New recovery codes: the old ones stop working.
export async function renewRecoveryCodes(base: string, password: string): Promise<string[]> {
  return recoveryCodesOf(
    await call(base, 'POST', PLATFORM_ROUTES.twoFactorRecoveryCodes, { password }),
  );
}

export async function disableTwoFactor(
  base: string,
  input: { password: string } & PlatformSecondFactor,
): Promise<void> {
  await call(base, 'POST', PLATFORM_ROUTES.twoFactorDisable, input);
}
