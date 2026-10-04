import { describe, expect, it } from 'vitest';
import { EarlyAccessProfile } from './early-access-profile.js';
import { EarlyAccessSettings } from './early-access-settings.js';
import { EarlyAccessRequestInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');

describe('EarlyAccessProfile', () => {
  it('accepts upper snake case codes only', () => {
    expect(EarlyAccessProfile.define({ code: 'FREELANCE', now }).code).toBe('FREELANCE');
    expect(EarlyAccessProfile.define({ code: 'SMB_2', now }).code).toBe('SMB_2');
    for (const code of ['freelance', '2SMB', 'A-B', '', 'X'.repeat(51)]) {
      expect(() => EarlyAccessProfile.define({ code, now })).toThrow(
        EarlyAccessRequestInvalidError,
      );
    }
  });
});

describe('EarlyAccessSettings', () => {
  it('exposes no referral URL until a template is configured', () => {
    expect(EarlyAccessSettings.initial().referralUrlFor('k3m9x2pq')).toBeNull();
  });

  it('builds the referral URL from the template', () => {
    const settings = EarlyAccessSettings.initial();
    settings.changeReferralUrlTemplate('https://acme.example/r/{code}', now);
    expect(settings.referralUrlFor('k3m9x2pq')).toBe('https://acme.example/r/k3m9x2pq');
    expect(settings.toState().updatedAt).toEqual(now);
    settings.changeReferralUrlTemplate(null, now);
    expect(settings.referralUrlFor('k3m9x2pq')).toBeNull();
  });

  it.each([
    'https://acme.example/r/',
    'https://acme.example/{code}/{code}',
    'acme.example/r/{code}',
    'ftp://acme.example/{code}',
    `https://acme.example/${'x'.repeat(500)}{code}`,
  ])('rejects the template %s', (template) => {
    expect(() => EarlyAccessSettings.initial().changeReferralUrlTemplate(template, now)).toThrow(
      EarlyAccessRequestInvalidError,
    );
  });
});
