import { RECENT_AUTHENTICATION_MAX_AGE_SECONDS } from './identity.constants.js';
import type { SessionAssurance } from './identity.types.js';

// Whether the person proved who they are recently enough (#32), by any method. A session opened
// before Pilo recorded its sign-in counts from its creation.
export function isRecentAuthentication(assurance: SessionAssurance, now: Date): boolean {
  const ageMs = now.getTime() - assurance.authenticatedAt.getTime();
  return ageMs <= RECENT_AUTHENTICATION_MAX_AGE_SECONDS * 1000;
}
