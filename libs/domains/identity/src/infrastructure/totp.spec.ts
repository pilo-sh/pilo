import { describe, expect, it } from 'vitest';
import { RECOVERY_CODE_PATTERN } from '../domain/identity.constants.js';
import { NodeTwoFactorCodes } from './node-two-factor-codes.js';
import { base32Decode, base32Encode, totpCode, totpMatchingStep, totpStep } from './totp.js';

// RFC 6238, appendix B: the SHA-1 vectors, whose secret is the ASCII string below. The RFC gives
// 8-digit codes; the 6-digit code of the same step is its last six digits.
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');
const RFC_VECTORS: [seconds: number, eightDigits: string][] = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];
const at = (seconds: number) => new Date(seconds * 1000);

describe('TOTP (RFC 6238)', () => {
  it('computes the RFC test vectors, in 8 and in 6 digits', () => {
    for (const [seconds, expected] of RFC_VECTORS) {
      const step = totpStep(at(seconds));
      expect([seconds, totpCode(RFC_SECRET, step, 8)]).toEqual([seconds, expected]);
      expect([seconds, totpCode(RFC_SECRET, step)]).toEqual([seconds, expected.slice(2)]);
    }
  });

  it('counts 30-second steps from the epoch', () => {
    expect(totpStep(at(0))).toBe(0);
    expect(totpStep(at(29))).toBe(0);
    expect(totpStep(at(30))).toBe(1);
    expect(totpStep(at(59))).toBe(1);
    expect(totpStep(at(1111111109))).toBe(37037036);
  });

  it('accepts the previous, the current and the next step, and names the one that matched', () => {
    const now = at(1111111109);
    const current = totpStep(now);
    for (const drift of [-1, 0, 1]) {
      const code = totpCode(RFC_SECRET, current + drift);
      expect(totpMatchingStep(RFC_SECRET, code, now)).toBe(current + drift);
    }
  });

  it('refuses a code two steps away, a wrong code and anything that is not six digits', () => {
    const now = at(1111111109);
    const current = totpStep(now);
    expect(totpMatchingStep(RFC_SECRET, totpCode(RFC_SECRET, current - 2), now)).toBeNull();
    expect(totpMatchingStep(RFC_SECRET, totpCode(RFC_SECRET, current + 2), now)).toBeNull();
    const right = totpCode(RFC_SECRET, current);
    const wrong = right === '000000' ? '000001' : '000000';
    expect(totpMatchingStep(RFC_SECRET, wrong, now)).toBeNull();
    expect(totpMatchingStep(RFC_SECRET, '', now)).toBeNull();
    expect(totpMatchingStep(RFC_SECRET, right.slice(0, 5), now)).toBeNull();
    expect(totpMatchingStep(RFC_SECRET, `${right}0`, now)).toBeNull();
    expect(totpMatchingStep(RFC_SECRET, totpCode(RFC_SECRET, current, 8), now)).toBeNull();
  });

  it('stops accepting a code once its window has passed', () => {
    const issued = at(1111111109);
    const code = totpCode(RFC_SECRET, totpStep(issued));
    expect(totpMatchingStep(RFC_SECRET, code, at(1111111109 + 30))).toBe(totpStep(issued));
    expect(totpMatchingStep(RFC_SECRET, code, at(1111111109 + 60))).toBeNull();
  });

  it('encodes and decodes base32 as authenticator applications do (RFC 4648)', () => {
    // RFC 4648 § 10 vectors, without padding.
    const vectors: [string, string][] = [
      ['', ''],
      ['f', 'MY'],
      ['fo', 'MZXQ'],
      ['foo', 'MZXW6'],
      ['foob', 'MZXW6YQ'],
      ['fooba', 'MZXW6YTB'],
      ['foobar', 'MZXW6YTBOI'],
    ];
    for (const [plain, encoded] of vectors) {
      expect(base32Encode(Buffer.from(plain))).toBe(encoded);
      expect(base32Decode(encoded).toString()).toBe(plain);
    }
    expect(base32Encode(RFC_SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode('gezdgnbvgy3tqojqgezdgnbvgy3tqojq')).toEqual(RFC_SECRET);
    expect(base32Decode('MZXW6===').toString()).toBe('foo');
    expect(() => base32Decode('not base32!')).toThrow();
  });
});

describe('NodeTwoFactorCodes', () => {
  const codes = new NodeTwoFactorCodes('a-test-authentication-secret');

  it('draws a 160-bit secret in base32, a new one each time', () => {
    const secret = codes.newSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(codes.newSecret()).not.toBe(secret);
  });

  it('checks codes against the base32 secret an application was given', () => {
    const secret = base32Encode(RFC_SECRET);
    expect(codes.stepOf(secret, '081804', at(1111111109))).toBe(37037036);
    expect(codes.stepOf(secret, '081804', at(1111111109 + 90))).toBeNull();
  });

  it('builds the otpauth URL an authenticator application reads', () => {
    const url = codes.otpauthUrl({
      secret: 'JBSWY3DPEHPK3PXP',
      issuer: 'Acme: Cloud & Co',
      account: 'ada+test@example.com',
    });
    expect(url).toBe(
      'otpauth://totp/Acme%20%20Cloud%20%26%20Co:ada%2Btest%40example.com' +
        '?secret=JBSWY3DPEHPK3PXP&issuer=Acme%20%20Cloud%20%26%20Co&algorithm=SHA1&digits=6&period=30',
    );
    const parsed = new URL(url);
    expect(parsed.protocol).toBe('otpauth:');
    expect(parsed.searchParams.get('issuer')).toBe('Acme  Cloud & Co');
    expect(decodeURIComponent(parsed.pathname)).toBe('/Acme  Cloud & Co:ada+test@example.com');
  });

  it('draws ten distinct recovery codes of unambiguous characters', () => {
    const recoveryCodes = codes.newRecoveryCodes();
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const code of recoveryCodes) {
      expect(code).toMatch(/^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
      expect(code).toMatch(RECOVERY_CODE_PATTERN);
    }
    expect(codes.newRecoveryCodes()).not.toEqual(recoveryCodes);
  });

  it('hashes a recovery code with the key and the account, whatever the case and the hyphen', () => {
    const hash = codes.recoveryCodeHash('usr_1', 'K7M2Q-9XWPA');
    expect(hash).toMatch(/^hmac-sha256:[0-9a-f]{64}$/);
    expect(hash).not.toContain('K7M2Q');
    expect(codes.recoveryCodeHash('usr_1', 'k7m2q9xwpa')).toBe(hash);
    expect(codes.recoveryCodeHash('usr_1', ' K7M2Q 9XWPA ')).toBe(hash);
    expect(codes.recoveryCodeHash('usr_2', 'K7M2Q-9XWPA')).not.toBe(hash);
    expect(codes.recoveryCodeHash('usr_1', 'K7M2Q-9XWPB')).not.toBe(hash);
    expect(new NodeTwoFactorCodes('another-key').recoveryCodeHash('usr_1', 'K7M2Q-9XWPA')).not.toBe(
      hash,
    );
  });

  it('finds a hash among stored ones only when it is there', () => {
    const stored = ['K7M2Q-9XWPA', 'AAAAA-BBBBB'].map((code) =>
      codes.recoveryCodeHash('usr_1', code),
    );
    expect(codes.holds(stored, codes.recoveryCodeHash('usr_1', 'aaaaa-bbbbb'))).toBe(true);
    expect(codes.holds(stored, codes.recoveryCodeHash('usr_1', 'CCCCC-DDDDD'))).toBe(false);
    expect(codes.holds(stored, 'short')).toBe(false);
    expect(codes.holds([], stored[0]!)).toBe(false);
  });

  it('draws a 256-bit pending token and stores its digest only', () => {
    const { token, hash } = codes.newPendingToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(codes.pendingTokenHash(token)).toBe(hash);
    expect(codes.newPendingToken().token).not.toBe(token);
  });
});
