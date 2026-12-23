import { describe, expect, it } from 'vitest';
import { firstStepMethod } from './authentication-methods.js';
import { IdentitySettings } from './identity-settings.js';
import { DAY_MS, HOUR_MS } from './identity.constants.js';
import {
  assertSessionLifetimes,
  sessionEndsAt,
  sessionIsOver,
  sessionNeedsExtension,
} from './session-lifetime.js';

const createdAt = new Date('2026-12-01T00:00:00Z');
const at = (ms: number) => new Date(createdAt.getTime() + ms);

describe('session lifetimes (ADR-028 § 5)', () => {
  const lifetimes = { idleDays: 7, maxDays: 10, extendAfterHours: 1 };

  it('ends a session after its idle time, or its absolute limit, whichever comes first', () => {
    expect(sessionEndsAt({ createdAt, lastActiveAt: createdAt }, lifetimes)).toEqual(
      at(7 * DAY_MS),
    );
    expect(sessionEndsAt({ createdAt, lastActiveAt: at(5 * DAY_MS) }, lifetimes)).toEqual(
      at(10 * DAY_MS),
    );
    expect(
      sessionEndsAt({ createdAt, lastActiveAt: at(5 * DAY_MS) }, { ...lifetimes, maxDays: null }),
    ).toEqual(at(12 * DAY_MS));
  });

  it('applies the current lifetimes to an open session', () => {
    const session = { createdAt, lastActiveAt: at(DAY_MS) };
    expect(sessionIsOver(session, lifetimes, at(8 * DAY_MS - 1))).toBe(false);
    expect(sessionIsOver(session, lifetimes, at(8 * DAY_MS))).toBe(true);
    // Lowered since: over at once.
    expect(sessionIsOver(session, { ...lifetimes, idleDays: 2 }, at(3 * DAY_MS))).toBe(true);
    expect(sessionIsOver(session, { ...lifetimes, maxDays: 7 }, at(7 * DAY_MS))).toBe(true);
  });

  it('extends a used session once per extendAfterHours', () => {
    const session = { createdAt, lastActiveAt: createdAt };
    expect(sessionNeedsExtension(session, lifetimes, at(HOUR_MS - 1))).toBe(false);
    expect(sessionNeedsExtension(session, lifetimes, at(HOUR_MS))).toBe(true);
  });

  it('bounds the lifetimes an admin sets', () => {
    expect(() => assertSessionLifetimes(lifetimes)).not.toThrow();
    expect(() =>
      assertSessionLifetimes({ idleDays: 365, maxDays: 365, extendAfterHours: 168 }),
    ).not.toThrow();
    for (const wrong of [
      { idleDays: 0, maxDays: null, extendAfterHours: 1 },
      { idleDays: 366, maxDays: null, extendAfterHours: 1 },
      { idleDays: 1.5, maxDays: null, extendAfterHours: 1 },
      { idleDays: 7, maxDays: 6, extendAfterHours: 1 },
      { idleDays: 7, maxDays: 366, extendAfterHours: 1 },
      { idleDays: 1, maxDays: null, extendAfterHours: 24 },
      { idleDays: 30, maxDays: null, extendAfterHours: 169 },
      { idleDays: 30, maxDays: null, extendAfterHours: 0 },
    ]) {
      expect(() => assertSessionLifetimes(wrong)).toThrow();
    }
  });

  it("keeps today's lifetimes until an admin changes them, and omitted ones", () => {
    const settings = IdentitySettings.initial();
    expect(settings.sessions).toEqual({ idleDays: 30, maxDays: null, extendAfterHours: 24 });
    settings.change({ signUpAccess: 'GRANTED', sessions: lifetimes }, createdAt);
    settings.change({ signUpAccess: 'WAITLIST' }, createdAt);
    expect(settings.sessions).toEqual(lifetimes);
    expect(() =>
      settings.change(
        { signUpAccess: 'GRANTED', sessions: { ...lifetimes, maxDays: 1 } },
        createdAt,
      ),
    ).toThrow();
    expect(settings.sessions).toEqual(lifetimes);
  });
});

describe('first step methods (ADR-028 § 3)', () => {
  it('names the method each first step proves', () => {
    expect(firstStepMethod('password')).toBe('pwd');
    expect(firstStepMethod('password-reset')).toBe('pwd');
    expect(firstStepMethod('sign-up-code')).toBe('otp');
    expect(firstStepMethod('oauth:github')).toBe('fed');
    expect(firstStepMethod('a-later-step')).toBeNull();
    expect(firstStepMethod('toString')).toBeNull();
  });
});
