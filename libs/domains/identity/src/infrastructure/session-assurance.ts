import { AUTHENTICATION_METHODS } from '../domain/identity.constants.js';
import type { AuthenticationMethod, SessionAssurance } from '../domain/identity.types.js';
import type { StoredSessionAssurance } from './identity.types.js';

function isMethod(value: string): value is AuthenticationMethod {
  return (AUTHENTICATION_METHODS as readonly string[]).includes(value);
}

// How a stored session was opened (ADR-028 § 3). A session of an earlier release has no record:
// authenticated when it was created, no method, no second step.
export function sessionAssurance(
  stored: StoredSessionAssurance,
  createdAt: Date,
): SessionAssurance {
  return {
    authenticatedAt: stored.authenticatedAt ? new Date(stored.authenticatedAt) : createdAt,
    methods: (stored.authenticationMethods ?? '').split(' ').filter(isMethod),
    twoFactorAt: stored.twoFactorAt ? new Date(stored.twoFactorAt) : null,
  };
}
