import { describe, expect, it } from 'vitest';
import { Account, normalizeEmail } from './account.js';
import { AttemptCounter } from './attempt-counter.js';
import { ATTEMPT_POLICIES } from './identity.constants.js';
import { IdentityInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');
const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);

function account() {
  return Account.restore({
    id: 'usr_01',
    email: 'ada@example.com',
    emailVerified: true,
    pendingEmail: null,
    firstName: 'Ada',
    avatarUrl: null,
    locale: 'fr',
    access: 'WAITLIST',
    emailVerifiedAt: now,
    lastSignedInAt: null,
    suspendedAt: null,
    twoFactor: false,
    createdAt: now,
    updatedAt: now,
  });
}

describe('AttemptCounter', () => {
  it('locks after 5 wrong passwords for 60 seconds, reporting remaining attempts', () => {
    const counter = AttemptCounter.start('sign-in', 'ada@example.com');
    const outcomes = Array.from({ length: 5 }, () =>
      counter.recordFailure(ATTEMPT_POLICIES.signIn, now),
    );
    expect(outcomes.slice(0, 4).map((outcome) => outcome)).toEqual([
      { locked: false, remainingAttempts: 4 },
      { locked: false, remainingAttempts: 3 },
      { locked: false, remainingAttempts: 2 },
      { locked: false, remainingAttempts: 1 },
    ]);
    expect(outcomes[4]).toEqual({ locked: true, retryAfterSeconds: 60 });
    expect(counter.lockedFor(later(10))).toBe(50);
    expect(counter.lockedFor(later(60))).toBeNull();
  });

  it('starts over once the lock is over, and after a success', () => {
    const counter = AttemptCounter.start('sign-up-code', 'ada@example.com');
    for (let index = 0; index < 3; index += 1) {
      counter.recordFailure(ATTEMPT_POLICIES.signUpCode, now);
    }
    expect(counter.lockedFor(later(899))).toBe(1);
    expect(counter.recordFailure(ATTEMPT_POLICIES.signUpCode, later(900))).toEqual({
      locked: false,
      remainingAttempts: 2,
    });
    counter.reset();
    expect(counter.toState()).toMatchObject({ failures: 0, lockedUntil: null });
  });
});

describe('Account', () => {
  it('changes the profile and validates it', () => {
    const changed = account();
    changed.changeProfile(
      { firstName: '  Grace ', avatarUrl: 'https://cdn.example.com/a.png', locale: 'en' },
      later(1),
    );
    expect(changed.toState()).toMatchObject({
      firstName: 'Grace',
      avatarUrl: 'https://cdn.example.com/a.png',
      locale: 'en',
      updatedAt: later(1),
    });
    expect(() =>
      account().changeProfile({ avatarUrl: 'http://insecure.example.com' }, now),
    ).toThrow(IdentityInvalidError);
    expect(() => account().changeProfile({ firstName: ' ' }, now)).toThrow(IdentityInvalidError);
    expect(() => account().changeProfile({ locale: 'french' }, now)).toThrow(IdentityInvalidError);
  });

  it('normalizes emails', () => {
    expect(normalizeEmail(' Ada@Example.COM ')).toBe('ada@example.com');
    expect(() => normalizeEmail('nope')).toThrow(IdentityInvalidError);
  });
});

describe('Account email change (#404)', () => {
  it('holds one pending address, normalized, until it is cancelled', () => {
    const ada = account();
    ada.startEmailChange(' Ada@New.Example.com ', later(10));
    expect(ada.toState()).toMatchObject({
      email: 'ada@example.com',
      pendingEmail: 'ada@new.example.com',
      updatedAt: later(10),
    });
    ada.startEmailChange('ada@other.example.com', later(20));
    expect(ada.pendingEmail).toBe('ada@other.example.com');
    ada.cancelEmailChange(later(30));
    ada.cancelEmailChange(later(40));
    expect(ada.toState()).toMatchObject({ pendingEmail: null, updatedAt: later(30) });
  });

  it('refuses the account’s own address and an invalid one', () => {
    const ada = account();
    expect(() => ada.startEmailChange('ADA@example.com', now)).toThrow(IdentityInvalidError);
    expect(() => ada.startEmailChange('not-an-address', now)).toThrow(IdentityInvalidError);
    expect(ada.pendingEmail).toBeNull();
  });
});
