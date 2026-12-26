import { describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from './early-access-request.js';
import { EarlyAccessRequestInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');
const later = new Date('2026-10-02T10:00:00Z');

function submit(overrides: Partial<Parameters<typeof EarlyAccessRequest.submit>[0]> = {}) {
  return EarlyAccessRequest.submit({
    id: 'ear_01',
    email: '  Ada@Example.COM ',
    locale: 'fr',
    referralCode: 'abcd2345',
    now,
    ...overrides,
  });
}

describe('EarlyAccessRequest.submit', () => {
  it('normalizes the address and starts without project description', () => {
    expect(submit({ profile: 'STARTUP', referredByCode: 'zzzz9999' }).toState()).toEqual({
      id: 'ear_01',
      email: 'ada@example.com',
      profile: 'STARTUP',
      locale: 'fr',
      referralCode: 'abcd2345',
      referredByCode: 'zzzz9999',
      idea: null,
      blocker: null,
      invitedAt: null,
      declinedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  });

  it.each([
    ['email', { email: 'not-an-email' }],
    ['locale', { locale: 'french' }],
    ['referral code', { referralCode: 'ABCD' }],
    ['referred-by code', { referredByCode: 'il10il10' }],
  ])('rejects an invalid %s', (_label, overrides) => {
    expect(() => submit(overrides)).toThrow(EarlyAccessRequestInvalidError);
  });
});

describe('EarlyAccessRequest.resubmit', () => {
  it('keeps the referral code and attribution, updates profile and locale', () => {
    const request = submit({ profile: 'CURIOUS', referredByCode: 'zzzz9999' });
    request.resubmit({ profile: 'AGENCY', locale: 'en', now: later });
    expect(request.toState()).toMatchObject({
      referralCode: 'abcd2345',
      referredByCode: 'zzzz9999',
      profile: 'AGENCY',
      locale: 'en',
      createdAt: now,
      updatedAt: later,
    });
  });

  it('keeps the previous profile when none is given', () => {
    const request = submit({ profile: 'SMB' });
    request.resubmit({ locale: 'fr', now: later });
    expect(request.toState().profile).toBe('SMB');
  });
});

describe('EarlyAccessRequest.describeProject', () => {
  it('records the idea and blocker independently', () => {
    const request = submit();
    request.describeProject({ idea: '  A CRM for bakers ', now: later });
    request.describeProject({ blocker: 'No developer', now: later });
    expect(request.toState()).toMatchObject({
      idea: 'A CRM for bakers',
      blocker: 'No developer',
      updatedAt: later,
    });
  });

  it('requires an idea or a blocker', () => {
    expect(() => submit().describeProject({ now: later })).toThrow(EarlyAccessRequestInvalidError);
  });

  it('rejects blank or oversized descriptions', () => {
    expect(() => submit().describeProject({ idea: '   ', now: later })).toThrow();
    expect(() => submit().describeProject({ blocker: 'x'.repeat(2001), now: later })).toThrow();
  });
});
