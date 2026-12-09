import type { PLATFORM_FAILURE_REASONS } from './platform.constants';

// The platform's API as the console reads it in cloud mode (docs/CONSOLE_PLATFORM.md).

// A developer's account on the platform. The instance never holds their credentials.
export interface PlatformAccount {
  id: string;
  email: string;
  firstName: string;
}

// An application of the developer, and their role in it.
export interface PlatformApplication {
  id: string;
  slug: string;
  name: string;
  role: string;
}

// An application the developer just created: they own it.
export interface PlatformCreatedApplication {
  id: string;
  slug: string;
  name: string;
}

export interface PlatformSignUpInput {
  email: string;
  password: string;
  firstName: string;
}

export interface PlatformSignInInput {
  email: string;
  password: string;
}

export interface PlatformApplicationInput {
  slug: string;
  name: string;
}

// A sign-up waiting for its email code; a new code may be asked after retryAfter seconds.
export interface PlatformSignUpStarted {
  email: string;
  retryAfter: number;
}

// Why a call to the platform failed: a closed set. Anything the contract does not name (the
// network, a 5xx, an unknown code) is `unavailable`.
export type PlatformFailureReason = (typeof PLATFORM_FAILURE_REASONS)[number];

export interface PlatformFailure {
  reason: PlatformFailureReason;
  // Seconds to wait before trying again (429 with Retry-After).
  retryAfter?: number;
}

export type PlatformMethod = 'GET' | 'POST';
