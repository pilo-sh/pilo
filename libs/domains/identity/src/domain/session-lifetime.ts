import {
  DAY_MS,
  HOUR_MS,
  SESSION_EXTEND_AFTER_MAX_HOURS,
  SESSION_LIFETIME_MAX_DAYS,
} from './identity.constants.js';
import { IdentityInvalidError } from './errors.js';
import type { SessionLifetimes, SessionTimes } from './identity.types.js';

function isWholeBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

// Bounds of the lifetimes an admin sets (ADR-028 § 5).
export function assertSessionLifetimes(lifetimes: SessionLifetimes): void {
  const { idleDays, maxDays, extendAfterHours } = lifetimes;
  if (!isWholeBetween(idleDays, 1, SESSION_LIFETIME_MAX_DAYS)) {
    throw new IdentityInvalidError(
      `sessions.idleDays must be a whole number from 1 to ${SESSION_LIFETIME_MAX_DAYS}`,
    );
  }
  if (maxDays !== null && !isWholeBetween(maxDays, idleDays, SESSION_LIFETIME_MAX_DAYS)) {
    throw new IdentityInvalidError(
      `sessions.maxDays must be null or a whole number from idleDays to ${SESSION_LIFETIME_MAX_DAYS}`,
    );
  }
  // A session used within its idle time is always extended before it ends.
  const longest = Math.min(SESSION_EXTEND_AFTER_MAX_HOURS, idleDays * 24 - 1);
  if (!isWholeBetween(extendAfterHours, 1, longest)) {
    throw new IdentityInvalidError(
      `sessions.extendAfterHours must be a whole number from 1 to ${longest}`,
    );
  }
}

// When a session ends if it is not used again: its idle time after its last use, or its
// absolute limit, whichever comes first.
export function sessionEndsAt(session: SessionTimes, lifetimes: SessionLifetimes): Date {
  const idleEnd = session.lastActiveAt.getTime() + lifetimes.idleDays * DAY_MS;
  const maxEnd =
    lifetimes.maxDays === null
      ? Number.POSITIVE_INFINITY
      : session.createdAt.getTime() + lifetimes.maxDays * DAY_MS;
  return new Date(Math.min(idleEnd, maxEnd));
}

// A session past either limit is over, whatever end was stored when it was last used: lowering a
// limit applies to the open sessions at their next request.
export function sessionIsOver(session: SessionTimes, lifetimes: SessionLifetimes, now: Date) {
  return sessionEndsAt(session, lifetimes).getTime() <= now.getTime();
}

// Use pushes the end further once `extendAfterHours` have passed since the last time it did.
export function sessionNeedsExtension(
  session: SessionTimes,
  lifetimes: SessionLifetimes,
  now: Date,
): boolean {
  return now.getTime() - session.lastActiveAt.getTime() >= lifetimes.extendAfterHours * HOUR_MS;
}
