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
    settings.changeReferralUrlTemplate('https://example.com/r/{code}', now);
    expect(settings.referralUrlFor('k3m9x2pq')).toBe('https://example.com/r/k3m9x2pq');
    expect(settings.toState().updatedAt).toEqual(now);
    settings.changeReferralUrlTemplate(null, now);
    expect(settings.referralUrlFor('k3m9x2pq')).toBeNull();
  });

  it('keeps a sign-up URL apart from the referral template (#221)', () => {
    const settings = EarlyAccessSettings.initial();
    expect(settings.signUpUrl).toBeNull();
    settings.changeReferralUrlTemplate('https://example.com/r/{code}', now);
    settings.changeSignUpUrl('https://example.com/sign-up', now);
    settings.changeReferralUrlTemplate(null, now);
    expect(settings.signUpUrl).toBe('https://example.com/sign-up');
    settings.changeSignUpUrl(null, now);
    expect(settings.signUpUrl).toBeNull();
  });

  it.each(['example.com/sign-up', 'ftp://example.com/', `https://example.com/${'x'.repeat(500)}`])(
    'rejects the sign-up URL %s',
    (url) => {
      expect(() => EarlyAccessSettings.initial().changeSignUpUrl(url, now)).toThrow(
        EarlyAccessRequestInvalidError,
      );
    },
  );

  it.each([
    'https://example.com/r/',
    'https://example.com/{code}/{code}',
    'example.com/r/{code}',
    'ftp://example.com/{code}',
    `https://example.com/${'x'.repeat(500)}{code}`,
  ])('rejects the template %s', (template) => {
    expect(() => EarlyAccessSettings.initial().changeReferralUrlTemplate(template, now)).toThrow(
      EarlyAccessRequestInvalidError,
    );
  });
});
