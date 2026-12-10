import { CODE_LENGTH, OAUTH_ERRORS, SLUG_MAX_LENGTH, SLUG_PATTERN } from './cloud.constants';
import type { OAuthError, OAuthSignInState, VerifyState, Wait } from './cloud.types';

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
