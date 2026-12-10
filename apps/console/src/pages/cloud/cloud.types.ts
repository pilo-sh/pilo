import type { LINK_ERRORS, OAUTH_ERRORS } from './cloud.constants';
import type { PlatformOAuthProvider } from '@/platform/platform.types';

// What the verification page needs from the sign-up before it: carried in the history entry, never
// in the address. No password is ever part of it.
export interface VerifyState {
  email: string;
  // Seconds before a new code may be asked.
  retryAfter: number;
}

// A wait counted down, as it is worded: « 58 s » under a minute, « 15 min » above.
export interface Wait {
  unit: 'seconds' | 'minutes';
  count: number;
}

export type OAuthError = (typeof OAUTH_ERRORS)[number];

// What the sign-in page is told after a provider's sign-in failed: in the history entry, the
// address already cleaned.
export interface OAuthSignInState {
  oauthError: OAuthError;
}

export type LinkError = (typeof LINK_ERRORS)[number];

// What a provider's link came back with, read from the address once.
export interface LinkReturn {
  linked?: PlatformOAuthProvider;
  error?: LinkError;
}
