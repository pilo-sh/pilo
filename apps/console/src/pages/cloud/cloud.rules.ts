import { PLATFORM_OAUTH_PROVIDERS } from '@/platform/platform.constants';
import {
  CODE_LENGTH,
  LINK_ERRORS,
  OAUTH_ERRORS,
  RETURN_TO_FORBIDDEN,
  RETURN_TO_MAX_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  TWO_FACTOR_ENDS,
} from './cloud.constants';
import type {
  LinkError,
  LinkReturn,
  OAuthError,
  OAuthSignInState,
  TwoFactorEnd,
  TwoFactorSignInState,
  VerifyState,
  Wait,
} from './cloud.types';

// The slug a name suggests: its letters without accents and digits, lower case, anything else a
// dash, none first or last. Empty when the name has no letter or digit.
export function slugFrom(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/, '');
}

export function isSlug(value: string): boolean {
  return SLUG_PATTERN.test(value);
}

// What a person types or pastes as a code, kept to its digits.
export function codeFrom(value: string): string {
  return value.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

export function waitOf(seconds: number): Wait {
  return seconds < 60
    ? { unit: 'seconds', count: seconds }
    : { unit: 'minutes', count: Math.ceil(seconds / 60) };
}

// The sign-up a history entry carries, if it is one.
export function verifyStateOf(state: unknown): VerifyState | undefined {
  if (state === null || typeof state !== 'object') return undefined;
  const { email, retryAfter } = state as Partial<VerifyState>;
  if (typeof email !== 'string' || email === '') return undefined;
  return { email, retryAfter: typeof retryAfter === 'number' && retryAfter > 0 ? retryAfter : 0 };
}

// The token of a password reset link, after its `#`: empty when the address has none.
export function tokenFromHash(hash: string): string {
  const raw = hash.replace(/^#/, '').trim();
  try {
    return decodeURIComponent(raw);
  } catch {
    return '';
  }
}

// The error a provider's sign-in came back with: only the platform's words, anything else
// `failed`; none without `error`.
export function oauthErrorFrom(search: string): OAuthError | undefined {
  const code = new URLSearchParams(search).get('error');
  if (code === null) return undefined;
  return (OAUTH_ERRORS as readonly string[]).includes(code) ? (code as OAuthError) : 'failed';
}

// The failed provider sign-in the sign-in page shows, carried in the history entry.
export function oauthStateOf(state: unknown): OAuthError | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const code = (state as Partial<OAuthSignInState>).oauthError;
  return typeof code === 'string' && (OAUTH_ERRORS as readonly string[]).includes(code)
    ? code
    : undefined;
}

// What a provider's link came back with (`?linked=` or `?link_error=`): only the contract's words,
// any other error `failed`, an unknown provider nothing.
export function linkReturnFrom(search: string): LinkReturn {
  const params = new URLSearchParams(search);
  const error = params.get('link_error');
  if (error !== null) {
    return {
      error: (LINK_ERRORS as readonly string[]).includes(error) ? (error as LinkError) : 'failed',
    };
  }
  const linked = PLATFORM_OAUTH_PROVIDERS.find((one) => one === params.get('linked'));
  return linked ? { linked } : {};
}

// The page a link returns to, as the platform accepts it: undefined when it would refuse it.
export function returnToOf(path: string): string | undefined {
  return path.startsWith('/') &&
    path.length > 1 &&
    path.length <= RETURN_TO_MAX_LENGTH &&
    !RETURN_TO_FORBIDDEN.test(path)
    ? path
    : undefined;
}

// How a second factor ended without a session, from the sign-in's history state: only the
// console's own words.
export function twoFactorStateOf(state: unknown): TwoFactorEnd | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const end = (state as Partial<TwoFactorSignInState>).twoFactor;
  return typeof end === 'string' && (TWO_FACTOR_ENDS as readonly string[]).includes(end)
    ? end
    : undefined;
}
