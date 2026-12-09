import {
  PLATFORM_FAILURE_REASONS,
  PLATFORM_RETRY_AFTER_HEADER,
  PLATFORM_ROUTES,
  PLATFORM_STATUS_REASONS,
} from './platform.constants';
import type {
  PlatformAccount,
  PlatformApplication,
  PlatformApplicationInput,
  PlatformCreatedApplication,
  PlatformFailure,
  PlatformFailureReason,
  PlatformMethod,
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

  constructor(failure: PlatformFailure) {
    super(failure.reason);
    this.reason = failure.reason;
    if (failure.retryAfter !== undefined) this.retryAfter = failure.retryAfter;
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

function failureOf(response: Response, body: unknown): PlatformFailure {
  const code = isRecord(body) ? body['code'] : undefined;
  const byStatus = PLATFORM_STATUS_REASONS[response.status];
  // `unavailable` is the console's own word: a platform answering it means nothing more.
  const reason = isReason(code) ? code : isReason(byStatus) ? byStatus : 'unavailable';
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
        // Every POST is JSON, even without a body: a cross-site form cannot send that type.
        ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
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
  return { id: account['id'], email: account['email'], firstName: account['firstName'] };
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
